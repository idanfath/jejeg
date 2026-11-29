// Near-silent tone. Chrome exempts audible tabs from timer throttling; gain 0.0001 counts as audible
// (Fase 0: 0.00005 is the floor) while being inaudible in practice.
let ctx: AudioContext | null = null;

function context() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Call from a click handler so later audio is allowed without a gesture. */
export function unlockAudio() { try { context(); } catch { /* ignore */ } }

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

/** Speaks the reminder in Indonesian (falls back to the default voice if no Indonesian one is installed). */
export function speak(text: string) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) { tok(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'id-ID';
    const v = synth.getVoices().find((x) => x.lang.replace('_', '-').toLowerCase().startsWith('id'));
    if (v) u.voice = v;
    u.rate = 1.05;
    synth.cancel();
    synth.speak(u);
  } catch { tok(); }
}
