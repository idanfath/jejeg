import { VOICE_CLIPS } from './voiceManifest';

export type VoiceLang = 'id' | 'en';
export type VoiceKind = 'slouch' | 'lean' | 'blink' | 'twenty' | 'paused';

export interface Persona { id: string; name: string; desc: string }

export const PERSONAS: Record<VoiceLang, Persona[]> = {
  id: [
    { id: 'zan', name: 'Zan', desc: 'pria, tenang, dewasa' },
    { id: 'indah', name: 'Indah', desc: 'wanita, lembut, perhatian' },
    { id: 'siti', name: 'Siti', desc: 'wanita, santai' },
    { id: 'rijki', name: 'Rijki', desc: 'pria, ceplas-ceplos' },
  ],
  en: [
    { id: 'jacob', name: 'Jacob', desc: 'pria, calm mentor' },
    { id: 'clara', name: 'Clara', desc: 'wanita, gentle' },
    { id: 'courtney', name: 'Courtney', desc: 'wanita, casual friend' },
    { id: 'vance', name: 'Vance', desc: 'pria, cheeky buddy' },
  ],
};

export const VOICE_KINDS: VoiceKind[] = ['slouch', 'lean', 'blink', 'twenty', 'paused'];

/** Number of recorded variants for this persona and reminder (0 = not recorded: the chime plays instead). */
export const clipCount = (lang: VoiceLang, persona: string, kind: VoiceKind) => VOICE_CLIPS[lang]?.[persona]?.[kind] ?? 0;
export const coverage = (lang: VoiceLang, persona: string) => VOICE_KINDS.filter((k) => clipCount(lang, persona, k) > 0).length;

const last = new Map<string, number>();
/** A random variant, never the same one twice in a row. */
export function pickVariant(lang: VoiceLang, persona: string, kind: VoiceKind): number {
  const n = clipCount(lang, persona, kind);
  if (n <= 1) return n;
  const key = `${lang}/${persona}/${kind}`, prev = last.get(key);
  let v = 1 + Math.floor(Math.random() * n);
  if (v === prev) v = (v % n) + 1;
  last.set(key, v);
  return v;
}
