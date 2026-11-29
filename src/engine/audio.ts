import { VOICE_KINDS, clipCount, pickVariant, type VoiceKind, type VoiceLang } from './voices';
// Near-silent tone. Chrome exempts audible tabs from timer throttling; gain 0.0001 counts as audible
// (Fase 0: 0.00005 is the floor) while being inaudible in practice.
let ctx: AudioContext | null = null;

function context() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Call from a click handler so later audio is allowed without a gesture. */
export function unlockAudio() { try { context(); preloadVoice(); } catch { /* ignore */ } }

export function startQuietTone(gain = 0.0001) {
  const c = context();
  const g = c.createGain();
  g.gain.value = gain;
  g.connect(c.destination);
  const osc = c.createOscillator();
  osc.frequency.value = 440;
  osc.connect(g);
  osc.start();
  return () => { try { osc.stop(); osc.disconnect(); g.disconnect(); } catch { /* ignore */ } };
}

// ---- reminder sounds ----
// Everything audible goes through one master gain (the volume slider). The keep-alive tone does not.
let master: GainNode | null = null;
let volume = 0.8;
function out() {
  const c = context();
  if (!master) { master = c.createGain(); master.connect(c.destination); }
  master.gain.value = volume;
  return master;
}
export function setVolume(v: number) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = volume; }

/** One decaying sine partial: the building block of the chimes. */
function partial(dest: AudioNode, t: number, freq: number, gain: number, decay: number, attack = 0.004) {
  const c = context(), o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(dest);
  o.start(t); o.stop(t + decay + 0.05);
}

export type Chime = 'ketuk' | 'lonceng' | 'marimba' | 'kaca';
export const CHIMES: { id: Chime; name: string }[] = [
  { id: 'ketuk', name: 'Ketukan' }, { id: 'lonceng', name: 'Lonceng' }, { id: 'marimba', name: 'Marimba' }, { id: 'kaca', name: 'Gelas' },
];

// Only one reminder sound plays at a time. Each sound gets its own bus; starting a new one fades the old bus out,
// so rapid clicks on presets/personas never stack up.
let bus: GainNode | null = null;
let playToken = 0;
function newBus() {
  const c = context(), now = c.currentTime;
  if (bus) {
    const old = bus;
    old.gain.setTargetAtTime(0, now, 0.015);
    setTimeout(() => { try { old.disconnect(); } catch { /* gone */ } }, 200);
  }
  bus = c.createGain();
  bus.connect(out());
  return bus;
}
export function stopSounds() { playToken++; if (bus) { const b = bus; bus = null; b.gain.setTargetAtTime(0, context().currentTime, 0.015); setTimeout(() => { try { b.disconnect(); } catch { /* gone */ } }, 200); } }

/** Short, quiet, acoustic-sounding cues built from a few sine partials (no samples, no beeps). */
export function chime(id: Chime) {
  try {
    playToken++;
    const dst = newBus();
    const t = context().currentTime + 0.01;
    switch (id) {
      case 'ketuk': // knuckle on a wooden bench: low body + short knock
        partial(dst, t, 196, 0.5, 0.18, 0.002); partial(dst, t, 523, 0.25, 0.06, 0.001); partial(dst, t, 1307, 0.08, 0.025, 0.001);
        break;
      case 'lonceng': // small brass bell: inharmonic partials, long soft tail
        for (const [r, g, d] of [[1, 0.32, 2.4], [2.0, 0.12, 1.6], [2.76, 0.1, 1.1], [5.4, 0.04, 0.5]] as const) partial(dst, t, 784 * r, g, d, 0.006);
        break;
      case 'marimba': // two wooden bars, a falling third
        for (const [dt, f] of [[0, 659.3], [0.16, 523.3]] as const) { partial(dst, t + dt, f, 0.4, 0.7, 0.003); partial(dst, t + dt, f * 3.93, 0.08, 0.12, 0.002); }
        break;
      case 'kaca': // fingertip on a glass
        partial(dst, t, 1568, 0.18, 1.2, 0.002); partial(dst, t, 1568 * 2.71, 0.05, 0.5, 0.002);
        break;
    }
  } catch { /* ignore */ }
}

/** Kept for the speech fallback. */
export const tok = () => chime('ketuk');

// Pre-recorded clips (public/voice/<lang>/<persona>/<kind>-<n>.mp3). Browser speech synthesis is not reliable:
// Chrome on Linux has no voices unless started with --enable-speech-dispatcher, and many systems lack Indonesian.
const clips = new Map<string, Promise<AudioBuffer | null>>();

function loadClip(url: string) {
  let p = clips.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => context().decodeAudioData(b))
      .catch(() => { clips.delete(url); return null; });
    clips.set(url, p);
  }
  return p;
}
const clipUrl = (lang: VoiceLang, persona: string, kind: VoiceKind, n: number) => `/voice/${lang}/${persona}/${kind}-${n}.mp3`;

let voiceSel: { lang: VoiceLang; persona: string } = { lang: 'id', persona: 'zan' };
/** Select the persona and fetch + decode its clips up front, so a reminder in a hidden tab plays without a network trip. */
export function setVoice(lang: VoiceLang, persona: string) {
  voiceSel = { lang, persona };
  for (const k of VOICE_KINDS) for (let n = 1; n <= clipCount(lang, persona, k); n++) loadClip(clipUrl(lang, persona, k, n));
}
export const preloadVoice = () => setVoice(voiceSel.lang, voiceSel.persona);

/** Plays a random variant of the reminder in the selected persona's voice; the chime if that line was never recorded. */
export async function playVoice(kind: VoiceKind, fallback: Chime, sel = voiceSel) {
  const token = ++playToken;
  const n = pickVariant(sel.lang, sel.persona, kind);
  const buf = n ? await loadClip(clipUrl(sel.lang, sel.persona, kind, n)) : null;
  if (token !== playToken) return; // a newer sound was requested while this clip was loading
  if (!buf) { chime(fallback); return; }
  const src = context().createBufferSource();
  src.buffer = buf;
  src.connect(newBus());
  src.start();
}
