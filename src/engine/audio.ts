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

/** A short dry "tok", like tapping a level on a bench. */
export function tok() {
  try {
    const c = context(), t = c.currentTime;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.09);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g).connect(c.destination);
    osc.start(t); osc.stop(t + 0.13);
  } catch { /* ignore */ }
}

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
      g.gain.value = 0.9;
      src.buffer = buf;
      src.connect(g).connect(c.destination);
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
    synth.cancel();
    synth.speak(u);
  } catch { tok(); }
}
