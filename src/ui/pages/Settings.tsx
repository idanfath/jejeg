import { useEffect, useRef, useState } from 'react';
import { CHIMES, chime, playVoice, unlockAudio } from '../../engine/platform/audio';
import { PERSONAS, coverage, type VoiceLang } from '../../engine/platform/voices';
import { engine } from '../../engine/engine';
import { askNotify, notifyPermission, type NotifyPermission } from '../../engine/platform/notify';
import { notifyNeedsInstall } from '../../engine/platform/device';
import type { MotionSens } from '../../engine/logic/motion';
import { InstallHint } from './Setup';
import { navigate } from '../../router';
import type { Settings as S } from '../../engine/types';
import { useEngine } from '../useEngine';
import { useSync } from '../useSync';
import { sync } from '../../sync/controller';
import type { SyncStatus } from '../../sync/types';

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useEngine();
  const acct = useSync();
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
      <button className="absolute inset-0 cursor-default bg-[#1C1B1955]" aria-label="Tutup setelan" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className="relative h-full w-full max-w-md overflow-y-auto border-ink sm:border-l-2 bg-bg px-6 py-6 outline-none">
        <div className="flex items-center justify-between">
          <h2 className="word text-5xl">Setelan</h2>
          <button className="btn" onClick={onClose}>Tutup</button>
        </div>

        <Field label="Sensitivitas" hint="Seberapa jauh kepala boleh bergeser dari posisi kalibrasi sebelum dianggap bungkuk.">
          <Seg value={s.settings.sensitivity} onChange={(v) => set({ sensitivity: v })} options={[[0.75, 'Longgar'], [1, 'Sedang'], [1.35, 'Ketat']]} />
        </Field>
        <Field label="Waktu tunggu" hint="Pengingat baru muncul kalau kamu bungkuk lebih lama dari ini.">
          <Seg value={s.settings.slouchDelaySec} onChange={(v) => set({ slouchDelaySec: v })} options={[[8, '8 detik'], [15, '15 detik'], [30, '30 detik'], [60, '1 menit'], [120, '2 menit']]} />
        </Field>
        <Toggle label="Pengingat kedip" hint="Matikan kalau kamera ada di samping. Dari sudut miring, kedipan sering tidak terbaca dengan tepat." value={s.settings.blinkReminder} onChange={(v) => set({ blinkReminder: v })} />
        {s.settings.blinkReminder && (
          <Sub label="Ingatkan kalau kedipan di bawah">
            <Seg value={s.settings.lowBlinkPerMin} onChange={(v) => set({ lowBlinkPerMin: v })} options={[[6, '6 / menit'], [8, '8 / menit'], [10, '10 / menit']]} />
            <p className="mt-2 text-sm text-ink-2">Biasanya orang berkedip 15–20 kali per menit. Saat menatap layar, angkanya bisa turun jauh.</p>
          </Sub>
        )}
        <Toggle label="Istirahat mata 20-20-20" hint="Tiap 20 menit di depan layar, lihat benda sejauh 6 meter selama 20 detik." value={s.settings.twenty} onChange={(v) => set({ twenty: v })} />
        {s.motionPerm !== 'unsupported' && <MotionSettings />}

        <Field label="Bunyi pengingat" hint="Dengan suara, isi pengingat langsung terdengar tanpa perlu melihat layar.">
          <Seg value={s.settings.sound} onChange={(v) => { unlockAudio(); set({ sound: v }); }} options={[['voice', 'Suara'], ['chime', 'Nada'], ['off', 'Senyap']]} />

          {s.settings.sound === 'voice' && <VoicePicker />}

          {s.settings.sound === 'chime' && (
            <Sub label="Jenis nada">
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Jenis nada">
                {CHIMES.map((c) => (
                  <Chip key={c.id} on={s.settings.chime === c.id} onClick={() => { unlockAudio(); set({ chime: c.id }); chime(c.id); }}>{c.name}</Chip>
                ))}
              </div>
            </Sub>
          )}

          {s.settings.sound !== 'off' && (
            <Sub label="Volume">
              <div className="flex items-center gap-3">
                <input type="range" min={0} max={100} step={5} value={Math.round(s.settings.volume * 100)} aria-label="Volume" className="w-full accent-[var(--ink)]"
                  onChange={(e) => set({ volume: +e.target.value / 100 })}
                  onPointerUp={() => { unlockAudio(); engine.previewSound('slouch'); }}
                  onKeyUp={() => engine.previewSound('slouch')} />
                <span className="narrow w-12 shrink-0 text-right font-bold">{Math.round(s.settings.volume * 100)}%</span>
              </div>
            </Sub>
          )}
        </Field>

        <NotifyToggle />

        <Field label="Tema" hint="Otomatis mengikuti pengaturan terang atau gelap di sistem.">
          <Seg value={s.settings.theme} onChange={(v) => set({ theme: v })} options={[['auto', 'Otomatis'], ['light', 'Terang'], ['dark', 'Gelap']]} />
        </Field>

        {acct.available && <AccountSettings onClose={onClose} />}

        <div className="mt-10 space-y-3 border-t-2 border-ink pt-6">
          <button className="btn w-full justify-center" onClick={() => { onClose(); navigate('/setup?step=zero'); }}>Kalibrasi ulang</button>
          {!confirm ? (
            <button className="btn w-full justify-center" onClick={() => setConfirm(true)}>Hapus semua data</button>
          ) : (
            <div className="border-2 border-red p-4">
              <p>Kalibrasi, setelan, dan seluruh riwayat di browser ini akan dihapus, lalu kamera dimatikan.{acct.user && ' Kamu juga keluar dari akun. Data di cloud tetap ada.'}</p>
              <div className="mt-4 flex gap-3">
                <button className="btn" style={{ borderColor: 'var(--red)', color: 'var(--red)' }} onClick={() => { engine.wipe(); onClose(); navigate('/', true); }}>Hapus</button>
                <button className="btn" onClick={() => setConfirm(false)}>Batal</button>
              </div>
            </div>
          )}
        </div>
        <p className="mt-8 text-sm text-ink-2">{acct.available
          ? 'Akun tidak wajib. Tanpa masuk, semua setelan dan riwayat hanya tersimpan di browser ini.'
          : 'Jejeg tidak memakai akun maupun server. Semua setelan dan riwayat hanya tersimpan di browser ini.'}</p>
        <p className="mt-2 text-sm text-ink-2">Suara pengingat dibuat dengan <a className="link" href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">ElevenLabs</a>. Deteksi wajah dan bahu memakai <a className="link" href="https://ai.google.dev/edge/mediapipe" target="_blank" rel="noopener noreferrer">MediaPipe</a>.</p>
      </div>
    </div>
  );
}

const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function statusText(st: SyncStatus, auto: boolean) {
  if (st.kind === 'syncing') return 'Menyinkronkan…';
  if (st.kind === 'ok') return `Tersinkron ${hhmm(st.at)}`;
  if (st.kind === 'error') return `Gagal sinkron ${hhmm(st.at)}: ${st.message.slice(0, 80)}`;
  return auto ? 'Belum tersinkron.' : 'Sinkron otomatis mati.';
}

/** Optional account: only rendered when the app was built with Supabase env. */
function AccountSettings({ onClose }: { onClose: () => void }) {
  const s = useEngine();
  const a = useSync();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmCloud, setConfirmCloud] = useState(false);
  const [cloudGone, setCloudGone] = useState(false);
  const auto = s.settings.autoSync;
  const st = a.status;
  const privacy = (
    <p className="mt-3 text-sm text-ink-2">
      Yang dikirim hanya total harian per perangkat: lama tegak, bungkuk, tidak di depan layar, jumlah kedip, dan istirahat. Tanpa video, tanpa pita per menit.{' '}
      <a
        className="link hover:text-ink"
        href="/privacy"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onClose();
          navigate('/privacy');
        }}
      >
        Privasi
      </a>.
    </p>
  );

  if (!a.user) return (
    <Field label="Akun" hint="Tidak wajib. Masuk kalau mau riwayat dari beberapa perangkat digabung.">
      <button className="btn w-full justify-center" disabled={busy} onClick={async () => { setBusy(true); await sync.signInGoogle(); setBusy(false); }}>
        <GoogleIcon />
        Masuk dengan Google
      </button>
      <div className="my-4 flex items-center gap-3 text-sm text-ink-2" aria-hidden="true">
        <span className="h-px flex-1 bg-rule" />
        <span>atau</span>
        <span className="h-px flex-1 bg-rule" />
      </div>
      <form className="flex flex-col gap-2" onSubmit={async (e) => { e.preventDefault(); if (!email.trim()) return; setBusy(true); await sync.signInEmail(email.trim()); setBusy(false); }}>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@kamu.com" aria-label="Email"
          className="w-full border-2 border-ink bg-bg px-3 py-2 text-[15px]" />
        <button className="btn w-full justify-center" type="submit" disabled={busy}>Kirim tautan masuk</button>
      </form>
      {a.linkSentTo && <p className="mt-2 text-sm">Tautan masuk sudah dikirim ke {a.linkSentTo}. Buka dari email itu di browser ini.</p>}
      {st.kind === 'error' && <p className="mt-2 text-sm text-red">Gagal: {st.message.slice(0, 80)}</p>}
      {privacy}
    </Field>
  );

  return (
    <Field label="Akun">
      <p className="text-[15px]">Masuk sebagai <span className="font-semibold">{a.user.email ?? 'akun tanpa email'}</span></p>
      <Toggle label="Sinkron otomatis" hint="Kirim catatan perangkat ini saat sesi selesai, ambil catatan perangkat lain saat aplikasi dibuka."
        value={auto} onChange={(v) => { engine.setSettings({ autoSync: v }); if (v) void sync.syncNow(); }} />
      <p className={`mt-2 text-sm ${st.kind === 'error' ? 'text-red' : 'text-ink-2'}`} aria-live="polite">{statusText(st, auto)}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn" disabled={st.kind === 'syncing' || a.askMerge} onClick={() => void sync.syncNow()}>Sinkronkan sekarang</button>
        <button className="btn" onClick={() => void sync.signOut()}>Keluar</button>
      </div>
      <p className="mt-2 text-sm text-ink-2">Keluar tidak menghapus riwayat di browser ini.</p>
      {!confirmCloud ? (
        <button className="btn mt-4" onClick={() => { setConfirmCloud(true); setCloudGone(false); }}>Hapus data cloud</button>
      ) : (
        <div className="mt-4 border-2 border-red p-4">
          <p>Semua riwayat di akunmu, dari semua perangkat, dihapus dari cloud. Riwayat di browser ini tetap.</p>
          <div className="mt-4 flex gap-3">
            <button className="btn" style={{ borderColor: 'var(--red)', color: 'var(--red)' }} disabled={busy}
              onClick={async () => { setBusy(true); const ok = await sync.deleteCloud(); setBusy(false); setConfirmCloud(false); setCloudGone(ok); }}>Hapus</button>
            <button className="btn" onClick={() => setConfirmCloud(false)}>Batal</button>
          </div>
        </div>
      )}
      {cloudGone && <p className="mt-2 text-sm text-ink-2">Data cloud sudah dihapus.</p>}
      {privacy}
    </Field>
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
    <div className="grid w-full auto-cols-fr grid-flow-col border-2 border-ink" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`px-2 py-2 text-[15px] ${value === v ? 'bg-ink text-bg' : 'hover:bg-bg-2'}`}>{l}</button>
      ))}
    </div>
  );
}

function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="mt-8 flex items-start justify-between gap-6">
      <div><p className="font-semibold">{label}</p>{hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}</div>
      <button role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)} disabled={disabled}
        className={`relative mt-1 h-7 w-12 shrink-0 rounded-full border-2 border-ink disabled:opacity-40 ${value ? 'bg-fluid' : 'bg-bg-2'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full border-2 border-[#1C1B19] bg-[#F6F8E4] transition-[left] ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

function NotifyToggle() {
  const s = useEngine();
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
  const on = s.settings.notify && !notifyNeedsInstall;
  return (
    <>
      <Toggle label="Notifikasi" hint="Pengingat juga muncul sebagai notifikasi, jadi tetap terlihat walau kamu sedang di aplikasi lain."
        disabled={notifyNeedsInstall} value={on} onChange={async (v) => {
          engine.setSettings({ notify: v });
          if (v && perm === 'default') setPerm(await askNotify());
        }} />
      {on && perm === 'denied' && <p className="mt-2 text-sm text-red">Notifikasi diblokir browser. Izinkan lewat ikon gembok di address bar.</p>}
      {on && perm === 'unsupported' && <p className="mt-2 text-sm text-ink-2">Browser ini tidak mendukung notifikasi.</p>}
      {notifyNeedsInstall && <InstallHint className="mt-3" />}
    </>
  );
}

function MotionSettings() {
  const s = useEngine();
  const on = s.settings.motionPause;
  return (
    <>
      <Toggle label="Jeda saat HP bergerak" hint="HP yang diangkat, digeser, atau diputar membuat patokan postur meleset. Jejeg berhenti dulu, lalu lanjut sendiri begitu HP kembali ke posisi kalibrasi."
        value={on} onChange={(v) => { engine.setSettings({ motionPause: v, motionIntroSeen: true }); if (v) engine.armMotion(); }} />
      {on && s.motionPerm === 'denied' && <p className="mt-2 text-sm text-red">Izin sensor gerak ditolak, jadi hanya layar yang diputar yang terdeteksi. Muat ulang halaman dan izinkan saat ditanya.</p>}
      {on && (
        <Sub label="Kepekaan gerak">
          <Seg<MotionSens> value={s.settings.motionSens} onChange={(v) => engine.setSettings({ motionSens: v })} options={[['loose', 'Longgar'], ['mid', 'Sedang'], ['strict', 'Ketat']]} />
          <p className="mt-2 text-sm text-ink-2">
            {s.settings.motionSens === 'loose' ? 'Hanya guncangan besar. Boleh miring sampai 15° sebelum diminta kalibrasi ulang.'
              : s.settings.motionSens === 'mid' ? 'Guncangan sedang. Boleh miring sampai 8° sebelum diminta kalibrasi ulang.'
              : 'Senggolan kecil pun terhitung. Boleh miring sampai 4° sebelum diminta kalibrasi ulang.'}
          </p>
        </Sub>
      )}
    </>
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
    <>
      <Sub label="Bahasa">
        <Seg value={lang} onChange={(l) => pick(l, s.settings.persona[l])} options={[['id', 'Indonesia'], ['en', 'English']]} />
      </Sub>
      <Sub label="Pengisi suara">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pengisi suara">
          {PERSONAS[lang].map((p) => (
            <button key={p.id} role="radio" aria-checked={current === p.id} onClick={() => pick(lang, p.id)}
              className={`border-2 px-3 py-2 text-left ${current === p.id ? 'border-ink bg-ink text-bg' : 'border-rule hover:border-ink'}`}>
              <span className="block font-semibold">{p.name}</span>
              <span className={`block text-sm ${current === p.id ? 'opacity-80' : 'text-ink-2'}`}>{p.desc}</span>
            </button>
          ))}
        </div>
      </Sub>
      <Sub label="Dengarkan contoh">
        <div className="grid grid-cols-4 gap-2">
          {([['slouch', 'Bungkuk'], ['lean', 'Miring'], ['blink', 'Kedip'], ['twenty', 'Istirahat']] as const).map(([k, l]) => (
            <Chip key={k} onClick={() => { unlockAudio(); engine.previewSound(k); }}>{l}</Chip>
          ))}
        </div>
      </Sub>
    </>
  );
}

function Sub({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="mt-5"><p className="mb-2 text-sm text-ink-2">{label}</p>{children}</div>;
}

function Chip({ on, onClick, children }: { on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role={on !== undefined ? 'radio' : undefined} aria-checked={on !== undefined ? on : undefined} onClick={onClick}
      className={`border-2 px-2 py-1.5 text-center text-[15px] ${on ? 'border-ink bg-ink text-bg' : 'border-rule hover:border-ink'}`}>{children}</button>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}
