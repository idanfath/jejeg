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
function partial(t: number, freq: number, gain: number, decay: number, attack = 0.004) {
  const c = context(), o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out());
  o.start(t); o.stop(t + decay + 0.05);
}

export type Chime = 'ketuk' | 'lonceng' | 'marimba' | 'kaca';
export const CHIMES: { id: Chime; name: string }[] = [
  { id: 'ketuk', name: 'Ketuk' }, { id: 'lonceng', name: 'Lonceng' }, { id: 'marimba', name: 'Marimba' }, { id: 'kaca', name: 'Kaca' },
];

/** Short, quiet, acoustic-sounding cues built from a few sine partials (no samples, no beeps). */
export function chime(id: Chime) {
  try {
    const t = context().currentTime + 0.01;
    switch (id) {
      case 'ketuk': // knuckle on a wooden bench: low body + short knock
        partial(t, 196, 0.5, 0.18, 0.002); partial(t, 523, 0.25, 0.06, 0.001); partial(t, 1307, 0.08, 0.025, 0.001);
        break;
      case 'lonceng': // small brass bell: inharmonic partials, long soft tail
        for (const [r, g, d] of [[1, 0.32, 2.4], [2.0, 0.12, 1.6], [2.76, 0.1, 1.1], [5.4, 0.04, 0.5]] as const) partial(t, 784 * r, g, d, 0.006);
        break;
      case 'marimba': // two wooden bars, a falling third
        for (const [dt, f] of [[0, 659.3], [0.16, 523.3]] as const) { partial(t + dt, f, 0.4, 0.7, 0.003); partial(t + dt, f * 3.93, 0.08, 0.12, 0.002); }
        break;
      case 'kaca': // fingertip on a glass
        partial(t, 1568, 0.18, 1.2, 0.002); partial(t, 1568 * 2.71, 0.05, 0.5, 0.002);
        break;
    }
  } catch { /* ignore */ }
}

/** Kept for the speech fallback. */
export const tok = () => chime('ketuk');

// Pre-recorded Indonesian clips (public/voice). Browser speech synthesis is not reliable: Chrome on Linux has no
// voices at all unless started with --enable-speech-dispatcher, and many systems have no Indonesian voice.
export type VoiceClip = 'slouch' | 'lean' | 'blink' | 'twenty' | 'paused';
const clips = new Map<VoiceClip, Promise<AudioBuffer | null>>();

function loadClip(name: VoiceClip) {
  let p = clips.get(name);
  if (!p) {
    p = fetch(`/voice/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => context().decodeAudioData(b))
      .catch(() => { clips.delete(name); return null; });
    clips.set(name, p);
  }
  return p;
}

/** Fetch + decode every clip up front, so a reminder in a hidden tab plays without a network round trip. */
export function preloadVoice() { for (const n of ['slouch', 'lean', 'blink', 'twenty', 'paused'] as const) loadClip(n); }

/** Plays the clip; falls back to browser speech, then to the tok. */
export async function playVoice(name: VoiceClip, fallbackText: string) {
  try {
    const buf = await loadClip(name);
    if (buf) {
      const c = context(), src = c.createBufferSource(), g = c.createGain();
      g.gain.value = 1;
      src.buffer = buf;
      src.connect(g).connect(out());
      src.start();
      return;
    }
  } catch { /* fall through */ }
  speak(fallbackText);
}

/** Browser speech synthesis; plays the tok when the browser has no voices at all. */
export function speak(text: string) {
  try {
    const synth = window.speechSynthesis;
    if (!synth || synth.getVoices().length === 0) { tok(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'id-ID';
    const v = synth.getVoices().find((x) => x.lang.replace('_', '-').toLowerCase().startsWith('id'));
    if (v) u.voice = v;
    u.volume = volume;
    synth.cancel();
    synth.speak(u);
  } catch { tok(); }
}
