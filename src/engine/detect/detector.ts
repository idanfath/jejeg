// Client for the detection worker (mode B): runs worker.ts on a clone of the camera track and reports frames,
// the worker's fps and heartbeat, and first-visit download progress. Restarts the worker if it stalls.
import type { Features } from '../types';

export interface Download { loaded: number; total: number; bps: number; since: number }

export interface DetectorEvents {
  frame(t: number, f: Features | null, dims?: [number, number]): void;
  /** The worker's 1 s stats tick. Worker timers aren't throttled in hidden tabs, so this is the app's heartbeat. */
  heartbeat(t: number): void;
  /** First start only (not watchdog restarts): bytes of WASM + models downloaded so far. */
  progress(d: Download): void;
  ready(): void;
  error(message: string): void;
  restarted(reason: string, fps: number): void;
}

const FPS = 10;

export class Detector {
  restarts = 0;
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private workerFps = 0;
  private statsAt = 0;
  private received = 0;
  private startedAt = 0;
  private lastFrameAt = 0;
  private dl: Download | null = null;
  private lastDl = { t: 0, loaded: 0 };

  constructor(private ev: DetectorEvents) {}

  /** Frames the worker processed last second; 0 once its stats are stale. */
  fps() { return Date.now() - this.statsAt > 3000 ? 0 : this.workerFps; }

  start(stream: MediaStream) {
    if (this.worker) return;
    const now = Date.now();
    this.dl = { loaded: 0, total: 0, bps: 0, since: now };
    this.lastDl = { t: now, loaded: 0 };
    this.ev.progress(this.dl);
    this.spawn(stream);
  }

  stop() {
    const w = this.worker;
    if (!w) return;
    w.postMessage({ type: 'stop' });
    setTimeout(() => w.terminate(), 300);
    this.worker = null; this.stream = null; this.dl = null;
  }

  pause() { this.worker?.postMessage({ type: 'pause' }); }
  resume() { this.worker?.postMessage({ type: 'resume' }); }

  /**
   * Call about once a second while frames are expected. The worker sometimes stops delivering results while the
   * camera keeps running (seen on Linux Chrome); whatever the cause, a fresh worker + track clone recovers it.
   * The model stays loaded from cache, so a restart reports no progress and the UI keeps showing 'ready'.
   */
  watchdog() {
    if (!this.worker || !this.stream?.active) return;
    const now = Date.now();
    if (now - this.startedAt < 8000 || now - this.lastFrameAt < 3000) return;
    const reason = now - this.statsAt > 3000 ? 'worker thread unresponsive (model call hung)'
      : this.received === 0 ? 'camera stream to worker stalled (no frames received)'
        : 'frames received but none processed';
    this.restarts++;
    this.ev.restarted(reason, this.workerFps);
    const old = this.worker;
    this.worker = null;
    old.terminate();
    this.spawn(this.stream);
  }

  private spawn(stream: MediaStream) {
    this.stream = stream;
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'frame') { this.lastFrameAt = Date.now(); this.ev.frame(m.t, m.f, m.dims); }
      else if (m.type === 'stats') { this.workerFps = m.fps; this.received = m.received; this.statsAt = Date.now(); this.ev.heartbeat(m.t); }
      else if (m.type === 'progress' && this.dl) this.onProgress(m.loaded, m.total);
      else if (m.type === 'ready') { this.dl = null; this.ev.ready(); }
      else if (m.type === 'error') { this.dl = null; this.ev.error(m.message); }
      else if (m.type === 'pose') console.info('[jejeg] shoulders', m.ok ? 'on' : 'off: ' + m.message);
    };
    w.onerror = (e) => { this.dl = null; this.ev.error(e.message || 'worker error'); };
    const track = stream.getVideoTracks()[0].clone();
    const MSTP = (globalThis as any).MediaStreamTrackProcessor;
    if (MSTP) { const readable = new MSTP({ track }).readable; w.postMessage({ type: 'start', readable, fps: FPS }, [readable]); }
    else w.postMessage({ type: 'start', track, fps: FPS }, [track as unknown as Transferable]);
    this.worker = w;
    this.startedAt = this.lastFrameAt = Date.now();
  }

  private onProgress(loaded: number, total: number) {
    const now = Date.now(), d = this.dl!, dt = (now - this.lastDl.t) / 1000;
    const inst = dt > 0 ? (loaded - this.lastDl.loaded) / dt : 0;
    this.lastDl = { t: now, loaded };
    this.dl = { ...d, loaded, total, bps: d.bps ? d.bps * 0.7 + inst * 0.3 : inst };
    this.ev.progress(this.dl);
  }
}
