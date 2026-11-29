import { useEffect, useRef, useState } from 'react';
import { CHIMES, chime, playVoice, unlockAudio } from '../engine/audio';
import { PERSONAS, coverage, type VoiceLang } from '../engine/voices';
import { engine } from '../engine/engine';
import { navigate } from '../router';
import type { Settings as S } from '../engine/types';
import { useEngine } from './useEngine';

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useEngine();
  const [confirm, setConfirm] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) { setConfirm(false); return; }
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  const set = (p: Partial<S>) => engine.setSettings(p);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Setelan">
      <button className="absolute inset-0 bg-[#1C1B1955]" aria-label="Tutup setelan" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className="relative h-full w-full max-w-md overflow-y-auto border-l-2 border-ink bg-bg px-6 py-6 outline-none">
        <div className="flex items-center justify-between">
          <h2 className="word text-5xl">Setelan</h2>
          <button className="btn" onClick={onClose}>Tutup</button>
        </div>

        <Field label="Kepekaan" hint="Seberapa jauh dari posisi kalibrasi sebelum dianggap bungkuk.">
          <Seg value={s.settings.sensitivity} onChange={(v) => set({ sensitivity: v })} options={[[0.75, 'Longgar'], [1, 'Sedang'], [1.35, 'Ketat']]} />
        </Field>
        <Field label="Ingatkan bungkuk setelah" hint="Bungkuk sebentar itu wajar.">
          <Seg value={s.settings.slouchDelaySec} onChange={(v) => set({ slouchDelaySec: v })} options={[[15, '15 d'], [30, '30 d'], [60, '1 m'], [120, '2 m']]} />
        </Field>
        <Field label="Kedip dianggap jarang di bawah" hint="Normalnya sekitar 15 sampai 20 kali per menit; saat menatap layar bisa turun jauh.">
          <Seg value={s.settings.lowBlinkPerMin} onChange={(v) => set({ lowBlinkPerMin: v })} options={[[6, '6/m'], [8, '8/m'], [10, '10/m']]} />
        </Field>
        <Toggle label="Pengingat 20-20-20" hint="Setiap 20 menit di depan layar, lihat 6 meter jauhnya selama 20 detik." value={s.settings.twenty} onChange={(v) => set({ twenty: v })} />
        <Field label="Suara pengingat" hint="Suara: pengingatnya diucapkan, jadi kamu tahu isinya tanpa melihat layar. Bunyi: nada pendek saja.">
          <div className="flex flex-wrap items-center gap-3">
            <Seg value={s.settings.sound} onChange={(v) => { unlockAudio(); set({ sound: v }); }} options={[['voice', 'Suara'], ['chime', 'Bunyi'], ['off', 'Mati']]} />
          </div>
          {s.settings.sound === 'voice' && <VoicePicker />}
          {s.settings.sound === 'chime' && (
            <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Jenis bunyi">
              {CHIMES.map((c) => (
                <button key={c.id} role="radio" aria-checked={s.settings.chime === c.id}
                  onClick={() => { unlockAudio(); set({ chime: c.id }); chime(c.id); }}
                  className={`rounded-full border-2 px-3 py-1 text-[15px] ${s.settings.chime === c.id ? 'border-ink bg-ink text-bg' : 'border-rule hover:border-ink'}`}>{c.name}</button>
              ))}
            </div>
          )}
          {s.settings.sound !== 'off' && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[15px]">
              <span className="w-16 text-ink-2">Tes</span>
              {([['slouch', 'Bungkuk'], ['lean', 'Miring'], ['blink', 'Kedip'], ['twenty', '20-20-20']] as const).map(([k, l]) => (
                <button key={k} className="rounded-full border-2 border-rule px-3 py-1 hover:border-ink" onClick={() => { unlockAudio(); engine.testReminder(k); }}>{l}</button>
              ))}
            </div>
          )}
          {s.settings.sound !== 'off' && (
            <label className="mt-4 flex items-center gap-3 text-[15px]">
              <span className="w-16 text-ink-2">Volume</span>
              <input type="range" min={0} max={100} step={5} value={Math.round(s.settings.volume * 100)} className="w-48 accent-[var(--ink)]"
                onChange={(e) => set({ volume: +e.target.value / 100 })}
                onPointerUp={() => { unlockAudio(); chime(s.settings.sound === 'chime' ? s.settings.chime : 'ketuk'); }}
                onKeyUp={() => chime(s.settings.sound === 'chime' ? s.settings.chime : 'ketuk')} />
              <span className="narrow w-10 text-right font-bold">{Math.round(s.settings.volume * 100)}%</span>
            </label>
          )}
        </Field>

        <div className="mt-10 space-y-3 border-t-2 border-ink pt-6">
          <button className="btn w-full justify-center" onClick={() => { onClose(); navigate('/setup?step=zero'); }}>Kalibrasi ulang</button>
          {!confirm ? (
            <button className="btn w-full justify-center" onClick={() => setConfirm(true)}>Hapus semua data</button>
          ) : (
            <div className="border-2 border-red p-4">
              <p>Kalibrasi, setelan, dan semua riwayat di browser ini akan dihapus. Kamera dimatikan.</p>
              <div className="mt-4 flex gap-3">
                <button className="btn" style={{ borderColor: 'var(--red)', color: 'var(--red)' }} onClick={() => { engine.wipe(); onClose(); navigate('/', true); }}>Hapus</button>
                <button className="btn" onClick={() => setConfirm(false)}>Batal</button>
              </div>
            </div>
          )}
        </div>
        <p className="mt-8 text-sm text-ink-2">Tidak ada akun dan tidak ada server. Semua angka di sini disimpan di browser ini saja.</p>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-8">
      <legend className="font-semibold">{label}</legend>
      {hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Seg<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="inline-flex border-2 border-ink" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`px-4 py-2 text-[15px] ${value === v ? 'bg-ink text-bg' : 'hover:bg-bg-2'}`}>{l}</button>
      ))}
    </div>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-8 flex items-start justify-between gap-6">
      <div><p className="font-semibold">{label}</p>{hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}</div>
      <button role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)}
        className={`relative mt-1 h-7 w-12 shrink-0 rounded-full border-2 border-ink ${value ? 'bg-fluid' : 'bg-bg-2'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full border-2 border-[#1C1B19] bg-[#F6F8E4] transition-[left] ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

function VoicePicker() {
  const s = useEngine();
  const lang = s.settings.voiceLang, current = s.settings.persona[lang];
  const pick = (l: VoiceLang, id: string) => {
    unlockAudio();
    engine.setSettings({ voiceLang: l, persona: { ...s.settings.persona, [l]: id } });
    playVoice('slouch', s.settings.chime, { lang: l, persona: id });
  };
  return (
    <div className="mt-4">
      <Seg value={lang} onChange={(l) => pick(l, s.settings.persona[l])} options={[['id', 'Indonesia'], ['en', 'English']]} />
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Persona suara">
        {PERSONAS[lang].map((p) => {
          const cov = coverage(lang, p.id);
          return (
            <button key={p.id} role="radio" aria-checked={current === p.id} onClick={() => pick(lang, p.id)}
              className={`border-2 px-3 py-2 text-left ${current === p.id ? 'border-ink bg-ink text-bg' : 'border-rule hover:border-ink'}`}>
              <span className="block font-semibold">{p.name}</span>
              <span className={`block text-sm ${current === p.id ? 'opacity-80' : 'text-ink-2'}`}>{p.desc}{cov < 5 ? ` · ${cov}/5 terekam` : ''}</span>
            </button>
          );
        })}
      </div>
      {PERSONAS[lang].some((p) => coverage(lang, p.id) < 5) && (
        <p className="mt-2 text-sm text-ink-2">Pengingat yang belum terekam memakai bunyi pilihanmu.</p>
      )}
    </div>
  );
}
