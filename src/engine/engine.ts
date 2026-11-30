// The detection engine lives outside React, so navigating between pages never interrupts it.
import { chime, playVoice, setVoice, setVolume, startQuietTone } from './audio';
import { BlinkCounter, BlinkRate } from './blink';
import { FallbackMachine, type Transition } from './fallback';
import { drawFavicon } from './favicon';
import type { startMainLoop } from './mainLoop';
import { notify } from './notify';
import { PostureTracker, deviation, makeBaseline } from './posture';
import { ReminderScheduler, type ReminderKind } from './reminders';
import { DayRecorder, type DayStats } from './stats';
import { load, loadBaseline, loadSettings, save, saveBaseline, saveSettings, wipeAll } from './storage';
import { BLINK_MAX_YAW, type Baseline, type Deviation, type Features, type Mode, type PostureState, type Settings } from './types';

export type CameraState = 'off' | 'starting' | 'on' | 'denied' | 'error';

export interface Snapshot {
  camera: CameraState;
  cameraError: string | null;
  model: 'idle' | 'loading' | 'ready' | 'error';
  /** first-visit model download while model === 'loading' (bytes, bytes/s) */
  download: { loaded: number; total: number; bps: number; since: number } | null;
  monitoring: boolean;
  userPaused: boolean;
  mode: Mode;
  state: PostureState;
  face: boolean;
  blinkRate: number | null;
  offFrame: boolean;          // face lost after moving down: assumed bent below the frame
  lastReminder: { kind: ReminderKind | 'paused'; title: string; body: string; t: number } | null;
  baseline: Baseline | null;
  settings: Settings;
  nextBreakMs: number;
  today: DayStats;
  outSince: number | null;
}

export interface ModeLogEntry { t: number; from: Mode; to: Mode; reason: string; fps: number; visibility: string; ua: string }

const WORDS: Record<PostureState, string> = { upright: 'Tegak', slouch: 'Bungkuk', lean: 'Miring', absent: 'Tidak terlihat' };

// [notification title, notification body, spoken line]
const MESSAGES: Record<ReminderKind | 'paused', [string, string, string]> = {
  slouch: ['Punggung turun', 'Kepalamu sudah lebih rendah dari posisi kalibrasi cukup lama. Tegakkan lagi.', 'Punggungmu turun. Tegakkan lagi.'],
  lean: ['Badan miring', 'Kembalikan kepala ke tengah.', 'Badanmu miring. Kembali ke tengah.'],
  blink: ['Kedipanmu jarang', 'Kedip pelan beberapa kali. Mata kering kalau terlalu lama menatap.', 'Kedipanmu jarang. Kedip pelan beberapa kali.'],
  twenty: ['20-20-20', 'Lihat sesuatu sejauh 6 meter selama 20 detik.', 'Istirahat mata. Lihat yang jauh selama dua puluh detik.'],
  paused: ['Jejeg berhenti memantau', 'Browser menahan tab ini. Buka tabnya lagi untuk melanjutkan.', 'Jejeg berhenti memantau.'],
};

class Engine {
  /** Mutable, read by the level's animation frame loop (no React re-render per frame). */
  live = { dev: null as Deviation | null, face: false, box: null as Features['box'] | null, frameAt: 0, blinkTimes: [] as number[] };

  private snap: Snapshot;
  private listeners = new Set<() => void>();
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private worker: Worker | null = null;
  private loop: ReturnType<typeof startMainLoop> | null = null;
  private stopTone: (() => void) | null = null;

  private posture = new PostureTracker();
  private counter = new BlinkCounter();
  private rate = new BlinkRate();
  private fallback = new FallbackMachine();
  private reminders = new ReminderScheduler();
  private rec = new DayRecorder();

  private lastFrameAt = 0;
  private lastTick = 0;
  private workerFps = 0;
  private workerStatsAt = 0;
  private workerReceived = 0;
  private workerStartedAt = 0;
  private lastWorkerFrameAt = 0;
  restarts = 0;
  private frozen = false;
  private tickBlinks = 0;
  private tickValidMs = 0;
  private lastEmit = 0;
  private lastSeen: { t: number; f: Features; slump: number } | null = null;
  private flashUntil = 0;
  private calib: { until: number; samples: Features[]; total: number } | null = null;
  modeLog: ModeLogEntry[] = load<ModeLogEntry[]>('modelog', []);

  constructor() {
    const baseline = loadBaseline();
    const settings = loadSettings();
    setVolume(settings.volume);
    setVoice(settings.voiceLang, settings.persona[settings.voiceLang]);
    this.counter.threshold = baseline?.blinkThr ?? 0.5;
    this.snap = {
      camera: 'off', cameraError: null, model: 'idle', download: null, monitoring: false, userPaused: false, mode: 'B', state: 'absent', face: false,
      blinkRate: null, offFrame: false, lastReminder: null, baseline, settings, nextBreakMs: this.reminders.nextBreakIn(), today: { ...this.rec.day }, outSince: null,
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.tick(Date.now(), true));
      document.addEventListener('freeze', () => { this.frozen = true; this.tick(Date.now(), true); });
      document.addEventListener('resume', () => { this.frozen = false; });
      window.addEventListener('pagehide', () => this.rec.flush());
      setInterval(() => { this.tick(Date.now()); this.watchdog(); }, 1000); // backup heartbeat; the worker's is primary
      drawFavicon('off');
    }
  }

  // ---- store for useSyncExternalStore ----
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => this.snap;
  private set(p: Partial<Snapshot>) { this.snap = { ...this.snap, ...p }; this.lastEmit = Date.now(); this.listeners.forEach((f) => f()); }

  get mediaStream() { return this.stream; }

  // ---- camera + pipeline ----
  private cameraStarting: Promise<boolean> | null = null;
  startCamera(): Promise<boolean> {
    if (this.stream?.active) return Promise.resolve(true);
    this.cameraStarting ??= this.openCamera().finally(() => { this.cameraStarting = null; });
    return this.cameraStarting;
  }

  private async openCamera(): Promise<boolean> {
    this.set({ camera: 'starting', cameraError: null });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
    } catch (e) {
      const err = e as DOMException;
      this.set({ camera: err.name === 'NotAllowedError' ? 'denied' : 'error', cameraError: err.message || err.name });
      return false;
    }
    const track = this.stream.getVideoTracks()[0];
    track.addEventListener('ended', () => { this.teardown(); this.set({ camera: 'error', cameraError: 'Kamera terputus.' }); });
    const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true, srcObject: this.stream });
    v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.appendChild(v);
    v.play().catch(() => {});
    this.video = v;
    this.set({ camera: 'on' });
    this.startWorker();
    return true;
  }

  /** restart: a watchdog restart keeps model 'ready' (the reload is cached), so the UI doesn't flash "loading". */
  private startWorker(restart = false) {
    if (this.worker || !this.stream) return;
    if (!restart) this.set({ model: 'loading', download: { loaded: 0, total: 0, bps: 0, since: Date.now() } });
    let lastDl = { t: Date.now(), loaded: 0 };
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'frame') { this.lastWorkerFrameAt = Date.now(); this.onFrame(m.t, m.f); }
      else if (m.type === 'pose') console.info('[jejeg] shoulders', m.ok ? 'on' : 'off: ' + m.message);
      else if (m.type === 'stats') { this.workerFps = m.fps; this.workerReceived = m.received; this.workerStatsAt = Date.now(); this.tick(m.t); }
      else if (m.type === 'progress' && this.snap.download) {
        const now = Date.now(), d = this.snap.download, dt = (now - lastDl.t) / 1000;
        const inst = dt > 0 ? (m.loaded - lastDl.loaded) / dt : 0;
        lastDl = { t: now, loaded: m.loaded };
        this.set({ download: { ...d, loaded: m.loaded, total: m.total, bps: d.bps ? d.bps * 0.7 + inst * 0.3 : inst } });
      }
      else if (m.type === 'ready') this.set({ model: 'ready', download: null });
      else if (m.type === 'error') this.set({ model: 'error', download: null, cameraError: m.message });
    };
    w.onerror = (e) => this.set({ model: 'error', download: null, cameraError: e.message || 'worker error' });
    const track = this.stream.getVideoTracks()[0].clone();
    const MSTP = (globalThis as any).MediaStreamTrackProcessor;
    if (MSTP) { const readable = new MSTP({ track }).readable; w.postMessage({ type: 'start', readable, fps: 10 }, [readable]); }
    else w.postMessage({ type: 'start', track, fps: 10 }, [track as unknown as Transferable]);
    this.worker = w;
    this.workerStartedAt = this.lastWorkerFrameAt = Date.now();
  }

  /**
   * Watchdog: the worker sometimes stops delivering results while the camera keeps running (seen on Linux Chrome).
   * Whatever the cause, a fresh worker + track clone recovers it. The reason is logged so the cause can be found.
   */
  private watchdog() {
    if (!this.worker || !this.stream?.active || this.snap.model !== 'ready' || this.snap.userPaused) return;
    if (this.fallback.mode !== 'B' || document.visibilityState === 'hidden') return; // hidden tabs: the fallback handles it
    const now = Date.now();
    if (now - this.workerStartedAt < 8000 || now - this.lastWorkerFrameAt < 3000) return;
    const reason = now - this.workerStatsAt > 3000 ? 'worker thread unresponsive (model call hung)'
      : this.workerReceived === 0 ? 'camera stream to worker stalled (no frames received)'
        : 'frames received but none processed';
    this.restarts++;
    this.logMode({ from: 'B', to: 'B', reason: `watchdog restart: ${reason}` }, this.workerFps);
    const old = this.worker;
    this.worker = null;
    old.terminate();
    this.startWorker(true);
  }

  /** Stops the camera completely (the webcam light goes off) and the detection worker. */
  private releaseCamera() {
    this.loop?.stop(); this.loop = null;
    this.stopTone?.(); this.stopTone = null;
    this.worker?.postMessage({ type: 'stop' });
    const w = this.worker; setTimeout(() => w?.terminate(), 300);
    this.worker = null;
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null;
    this.video?.remove(); this.video = null;
    this.fallback = new FallbackMachine();
    this.live.dev = null; this.live.face = false; this.live.box = null;
    this.set({ camera: 'off', model: 'idle', download: null, mode: 'B', state: 'absent', face: false });
  }

  private teardown() { this.releaseCamera(); this.set({ monitoring: false, userPaused: false }); }

  // ---- calibration: "set the zero" ----
  calibrate(ms = 5000, onProgress?: (p: number) => void): Promise<{ baseline: Baseline; warnings: string[] } | { error: 'noface' }> {
    return new Promise((resolve) => {
      const start = Date.now();
      this.calib = { until: start + ms, samples: [], total: 0 };
      const iv = setInterval(() => {
        const now = Date.now();
        onProgress?.(Math.min(1, (now - start) / ms));
        if (now < start + ms) return;
        clearInterval(iv);
        const c = this.calib!;
        this.calib = null;
        const made = c.samples.length >= Math.max(10, c.total * 0.6) ? makeBaseline(c.samples) : null;
        if (!made) return resolve({ error: 'noface' });
        this.applyBaseline(made.baseline);
        resolve(made);
      }, 100);
    });
  }

  private applyBaseline(b: Baseline | null) {
    saveBaseline(b);
    this.counter = new BlinkCounter(b?.blinkThr ?? 0.5);
    this.rate.reset();
    this.posture.reset();
    this.lastSeen = null;
    this.set({ baseline: b });
  }

  // ---- monitoring ----
  async startMonitoring() {
    if (!this.snap.baseline) return false;
    if (!(await this.startCamera())) return false;
    this.set({ monitoring: true, userPaused: false });
    return true;
  }
  /** Pausing turns the camera off entirely; resuming opens it again (the model reload is cached, about a second). */
  async setPaused(p: boolean) {
    if (p) {
      this.releaseCamera();
      this.posture.update(Date.now(), null);
      this.set({ userPaused: true });
    } else {
      this.set({ userPaused: false });
      if (!(await this.startCamera())) this.set({ userPaused: true });
    }
    this.updateChrome();
  }
  /** Leave setup without monitoring: nothing should keep the camera open. */
  releaseIfIdle() { if (!this.snap.monitoring) { this.rec.flush(); this.releaseCamera(); } }
  stopAll() { this.rec.flush(); this.teardown(); this.updateChrome(); }

  setSettings(p: Partial<Settings>) { const s = { ...this.snap.settings, ...p }; saveSettings(s); setVolume(s.volume); setVoice(s.voiceLang, s.persona[s.voiceLang]); this.set({ settings: s }); }
  /** Settings preview: plays the reminder sound only. No notification, no history, no "last reminder". */
  previewSound(kind: ReminderKind) {
    const s = this.snap.settings;
    if (s.sound === 'voice') playVoice(kind, s.chime); else if (s.sound === 'chime') chime(s.chime);
  }
  wipe() {
    this.stopAll(); wipeAll();
    this.rec = new DayRecorder(); this.modeLog = []; this.reminders.reset();
    this.applyBaseline(null);
    this.set({ settings: loadSettings(), today: { ...this.rec.day }, nextBreakMs: this.reminders.nextBreakIn(), lastReminder: null, outSince: null });
  }

  // ---- per frame (~10 Hz in B, ~5 Hz in A) ----
  private onFrame(t: number, f: Features | null) {
    const dtMs = this.lastFrameAt ? Math.min(500, Math.max(0, t - this.lastFrameAt)) : 0;
    this.lastFrameAt = t;
    this.live.face = !!f;
    this.live.box = f?.box ?? null;
    this.live.frameAt = Date.now();
    if (this.calib) { this.calib.total++; if (f) this.calib.samples.push(f); }

    const b = this.snap.baseline;
    if (!b || this.snap.userPaused) { this.live.dev = null; if (this.snap.face !== !!f) this.set({ face: !!f }); return; }

    let state: PostureState;
    if (f && f.yaw > 55) state = this.posture.state; // head turned far away: landmarks unreliable, hold the last state
    else if (f) {
      const dev = deviation(f, b, this.snap.settings.sensitivity);
      // Face cut off at the left/right edge: landmarks are extrapolated and the scale/pitch readings jump.
      // Keep the sideways reading but hold the last slump instead of trusting it.
      const clipped = f.box[0] < 0.01 || f.box[0] + f.box[2] > 0.99;
      if (clipped && this.posture.smooth) dev.slump = this.posture.smooth.slump;
      state = this.posture.update(t, dev);
      this.lastSeen = { t, f, slump: dev.slump };
    } else {
      // Face gone. If it was low in the frame or already dropping, the head most likely went down out of view.
      const ls = this.lastSeen;
      const down = !!ls && (ls.f.box[1] + ls.f.box[3] > 0.9 || ls.slump > 0.6 || (this.posture.smooth?.slump ?? 0) > 0.6);
      state = this.posture.update(t, null, down);
    }
    this.live.dev = this.posture.smooth;

    const readable = !!f && f.yaw < BLINK_MAX_YAW && this.fallback.mode !== 'A+audio';
    if (readable) {
      const blinked = this.counter.update(f!.blink);
      if (blinked) { this.live.blinkTimes.push(t); if (this.live.blinkTimes.length > 60) this.live.blinkTimes.shift(); }
      this.rate.add(t, dtMs, blinked);
      this.tickBlinks += blinked; this.tickValidMs += dtMs;
    } else { this.counter.reset(); this.rate.add(t, 0, 0); }

    if (state !== this.snap.state || !!f !== this.snap.face || Date.now() - this.lastEmit > 500) {
      this.set({ state, face: !!f, offFrame: this.posture.offFrame, outSince: state === 'slouch' || state === 'lean' ? (this.snap.outSince ?? t) : null });
      this.updateChrome();
    }
  }

  // ---- 1 Hz heartbeat: fallback, stats, reminders ----
  private tick(t: number, force = false) {
    if (!force && t - this.lastTick < 900) return;
    const dtSec = this.lastTick ? Math.min(5, (t - this.lastTick) / 1000) : 1;
    this.lastTick = t;
    const s = this.snap;
    if (!s.monitoring || s.userPaused) { this.updateChrome(); return; }

    const hidden = document.visibilityState === 'hidden';
    const fps = Date.now() - this.workerStatsAt > 3000 ? 0 : this.workerFps;
    const tr = this.fallback.step({ t, hidden, workerFps: fps, mainHz: this.loop?.hz() ?? 0, frozen: this.frozen });
    if (tr) this.applyMode(tr, fps);

    if (this.fallback.mode === 'paused' || !s.baseline) { this.updateChrome(); return; }
    if (t - this.lastFrameAt > 2000) this.posture.update(t, null); // frames stopped (not a face loss)
    const state = this.posture.state;
    const blinkRate = this.fallback.mode === 'A+audio' ? null : this.rate.rate(t);

    this.rec.add(new Date(t), state, dtSec, this.tickBlinks, this.tickValidMs / 1000);
    this.tickBlinks = 0; this.tickValidMs = 0;
    for (const k of this.reminders.step(t, state, blinkRate, s.settings)) this.fire(k);

    this.set({ blinkRate, offFrame: this.posture.offFrame, nextBreakMs: this.reminders.nextBreakIn(), today: { ...this.rec.day }, state: this.posture.state });
    this.updateChrome();
  }

  private applyMode(tr: Transition, fps: number) {
    this.logMode(tr, fps);
    if (tr.to === 'B') {
      this.stopTone?.(); this.stopTone = null;
      this.loop?.stop(); this.loop = null;
      this.worker?.postMessage({ type: 'resume' });
    } else if (tr.to === 'B+audio') {
      this.stopTone ??= startQuietTone();
    } else if (tr.to === 'A+audio') {
      this.stopTone ??= startQuietTone();
      this.worker?.postMessage({ type: 'pause' });
      // Loaded on demand: keeps the main-thread copy of MediaPipe out of the initial bundle.
      import('./mainLoop').then(({ startMainLoop }) => {
        if (this.fallback.mode === 'A+audio' && this.video && !this.loop) this.loop = startMainLoop(this.video, (t, f) => this.onFrame(t, f));
      });
    } else if (tr.to === 'paused') {
      this.loop?.stop(); this.loop = null;
      this.stopTone?.(); this.stopTone = null;
      this.worker?.postMessage({ type: 'pause' });
      this.fire('paused');
    }
    this.set({ mode: tr.to });
  }

  private logMode(tr: Transition, fps: number) {
    const entry: ModeLogEntry = { t: Date.now(), ...tr, fps: +fps.toFixed(1), visibility: document.visibilityState, ua: navigator.userAgent };
    this.modeLog = [...this.modeLog.slice(-99), entry];
    save('modelog', this.modeLog);
    console.info('[jejeg]', tr.from, '->', tr.to, tr.reason);
  }

  private fire(kind: ReminderKind | 'paused') {
    const [title, body] = MESSAGES[kind];
    if (this.snap.settings.notify) notify(title, body, 'jejeg-' + kind);
    const snd = this.snap.settings.sound;
    if (snd === 'voice') playVoice(kind, this.snap.settings.chime); else if (snd === 'chime') chime(this.snap.settings.chime);
    if (kind === 'twenty') this.rec.addBreak();
    this.flashUntil = Date.now() + 15_000;
    this.set({ lastReminder: { kind, title, body, t: Date.now() } });
    this.updateChrome();
  }

  /** Tab title + favicon carry the status into the tab strip. */
  private updateChrome() {
    const s = this.snap;
    if (!s.monitoring) { document.title = 'Jejeg'; drawFavicon('off'); return; }
    if (s.userPaused || this.fallback.mode === 'paused') { document.title = 'Jeda · Jejeg'; drawFavicon('paused'); return; }
    const state = this.posture.state;
    // Right after a reminder the tab title says what it was about, so a sound alone is never a mystery.
    const r = s.lastReminder;
    document.title = r && Date.now() < this.flashUntil ? `⚠ ${r.title} · Jejeg` : `${WORDS[state]} · Jejeg`;
    const d = this.posture.smooth;
    drawFavicon(state, d?.lean ?? 0, -(d?.slump ?? 0));
  }
}

export const engine = new Engine();
export { WORDS };
