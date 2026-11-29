import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { extractFeatures } from '../engine/features';
import { deviation, makeBaseline } from '../engine/posture';
import type { Baseline, Deviation, Features } from '../engine/types';
import { Level, type LevelTarget } from './Level';

/**
 * /debug: compare the shipped face-only reading with an experimental face + shoulders reading, side by side.
 * Runs on its own camera stream on the main thread. Nothing is stored; the debug calibration lives in memory.
 *
 * Face + shoulders, camera in FRONT: lean = the larger of head tilt and shoulder-line tilt,
 *   slump = face slump blended with the neck getting shorter (ears sinking towards the shoulders).
 * Face + shoulders, camera at the SIDE: slump = drop of the neck angle (ear above shoulder = 90deg,
 *   forward head lowers it); lean = head tilt only (shoulder tilt can't be seen from the side).
 */

type View = 'auto' | 'front' | 'side';
type Pt = { x: number; y: number; z?: number; visibility?: number };

interface PoseM { tilt: number; neck: number; cva: number; vis: number; side: 'L' | 'R' }
interface PoseBase { tilt: number; neck: number; cva: number }

const SHOULDER_TILT_FULL = 7;   // deg of shoulder-line tilt = 1.0 (threshold ring)
const NECK_FULL = 0.15;         // 15% shorter neck = 1.0
const CVA_FULL = 10;            // 10 deg drop of the neck angle = 1.0
const DEG = 180 / Math.PI;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const r1 = (v: number | null | undefined, d = 2) => (v == null || !isFinite(v) ? '—' : v.toFixed(d));

function poseMetrics(lm: Pt[], w: number, h: number): PoseM | null {
  const P = (i: number) => ({ x: lm[i].x * w, y: lm[i].y * h, v: lm[i].visibility ?? 0 });
  const ls = P(11), rs = P(12), le = P(7), re = P(8);
  const vis = Math.min(ls.v, rs.v);
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (sw < 10) return null;
  // raw frame: 12 (person's right) is on the left. + = raw-right shoulder lower, same convention as face roll.
  const tilt = Math.atan2(ls.y - rs.y, ls.x - rs.x) * DEG;
  const neck = ((ls.y + rs.y) / 2 - (le.y + re.y) / 2) / sw;
  // side view: use the ear/shoulder pair facing the camera
  const useL = ls.v + le.v >= rs.v + re.v;
  const s = useL ? ls : rs, e = useL ? le : re;
  const cva = Math.atan2(s.y - e.y, Math.abs(e.x - s.x)) * DEG;
  return { tilt, neck, cva, vis, side: useL ? 'L' : 'R' };
}

/** 0 = camera straight in front, 1 = fully at the side. From the face's yaw at calibration (you look at the screen). */
export const sideWeight = (calYaw: number) => Math.max(0, Math.min(1, (calYaw - 25) / 35));

function poseDev(m: PoseM, b: PoseBase, face: Deviation | null, view: View, sens: number, calYaw = 0): { slump: number; lean: number; parts: Record<string, number> } {
  const faceLean = face?.lean ?? 0, faceSlump = face?.slump ?? 0;
  if (view === 'auto') {
    // Every signal is relative to its own calibration; take the strongest one, weighted by how well this
    // camera angle can see it. From a diagonal, forward-head motion is partly towards the camera, so the
    // side-view neck angle is foreshortened by ~sin(angle): scale it back up.
    const ws = sideWeight(calYaw), ang = (Math.max(calYaw, 20) * Math.PI) / 180;
    const cvaSlump = ws > 0 ? (((b.cva - m.cva) / CVA_FULL) * sens) / Math.max(0.5, Math.sin(ang)) : 0;
    const neckSlump = ws < 1 ? ((b.neck - m.neck) / b.neck / NECK_FULL) * sens * (1 - ws) : 0;
    const shoulderLean = -((m.tilt - b.tilt) / SHOULDER_TILT_FULL) * sens * (1 - ws);
    return {
      slump: Math.max(faceSlump, cvaSlump, neckSlump),
      lean: Math.abs(shoulderLean) > Math.abs(faceLean) ? shoulderLean : faceLean,
      parts: { ws, faceSlump, cvaSlump, neckSlump, shoulderLean, faceLean },
    };
  }
  if (view === 'side') {
    const neckSlump = ((b.cva - m.cva) / CVA_FULL) * sens;
    return { slump: neckSlump, lean: faceLean, parts: { neckSlump } };
  }
  const shoulderLean = -((m.tilt - b.tilt) / SHOULDER_TILT_FULL) * sens;
  const neckSlump = ((b.neck - m.neck) / b.neck / NECK_FULL) * sens;
  return {
    slump: 0.5 * faceSlump + 0.5 * neckSlump,
    lean: Math.abs(shoulderLean) > Math.abs(faceLean) ? shoulderLean : faceLean,
    parts: { shoulderLean, neckSlump },
  };
}

interface Live {
  face: Features | null; faceDev: Deviation | null; faceMs: number;
  pose: PoseM | null; poseLm: Pt[] | null; poseDev: { slump: number; lean: number; parts: Record<string, number> } | null; poseMs: number;
  fps: number;
}

export function Debug() {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'on' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [view, setView] = useState<View>('auto');
  const [sens, setSens] = useState(1);
  const [calib, setCalib] = useState<'none' | 'running' | 'done'>('none');
  const [, tick] = useState(0);

  const live = useRef<Live>({ face: null, faceDev: null, faceMs: 0, pose: null, poseLm: null, poseDev: null, poseMs: 0, fps: 0 });
  const faceLmRef = useRef<Pt[] | null>(null);
  const base = useRef<{ face: Baseline; pose: PoseBase | null } | null>(null);
  const samples = useRef<{ f: Features[]; p: PoseM[] } | null>(null);
  const cfg = useRef({ view, sens });
  cfg.current = { view, sens };

  // smoothed values for the levels, same time constant as the app (800 ms)
  const sm = useRef({ face: { x: 0, y: 0 }, pose: { x: 0, y: 0 }, t: 0 });

  const start = useCallback(async () => {
    setStatus('loading');
    let stream: MediaStream | null = null, raf = 0, stopped = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      const v = video.current!;
      v.srcObject = stream; await v.play();
      const fileset = await FilesetResolver.forVisionTasks(new URL('/wasm', location.origin).href);
      const [face, pose] = await Promise.all([
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1,
          outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
        }),
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1,
        }),
      ]);
      setStatus('on');
      let last = 0, frames = 0, fpsAt = performance.now();
      const loop = () => {
        if (stopped) return;
        raf = requestAnimationFrame(loop);
        const now = performance.now();
        if (now - last < 100 || v.readyState < 2) return; // ~10 fps, like the app
        last = now;
        const w = v.videoWidth, h = v.videoHeight, L = live.current;
        let t0 = performance.now();
        const fr = face.detectForVideo(v, now);
        L.faceMs = performance.now() - t0;
        L.face = extractFeatures(fr as never, w, h);
        faceLmRef.current = (fr.faceLandmarks?.[0] as Pt[]) ?? null;
        t0 = performance.now();
        const pr = pose.detectForVideo(v, now);
        L.poseMs = performance.now() - t0;
        L.poseLm = (pr.landmarks?.[0] as Pt[]) ?? null;
        L.pose = L.poseLm ? poseMetrics(L.poseLm, w, h) : null;

        const S = samples.current;
        if (S) { if (L.face) S.f.push(L.face); if (L.pose && L.pose.vis > 0.5) S.p.push(L.pose); }

        const b = base.current, { view: vw, sens: sn } = cfg.current;
        L.faceDev = b && L.face ? deviation(L.face, b.face, sn) : null;
        L.poseDev = b?.pose && L.pose ? poseDev(L.pose, b.pose, L.faceDev, vw, sn, b.face.yaw) : null;

        const dt = sm.current.t ? now - sm.current.t : 0, a = sm.current.t ? 1 - Math.exp(-dt / 800) : 1;
        sm.current.t = now;
        const ease = (o: { x: number; y: number }, d: { lean: number; slump: number } | null) => { if (d) { o.x += a * (d.lean - o.x); o.y += a * (d.slump - o.y); } };
        ease(sm.current.face, L.faceDev); ease(sm.current.pose, L.poseDev);

        draw(canvas.current, w, h, faceLmRef.current, L.poseLm);
        frames++;
        if (now - fpsAt > 1000) { L.fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now; tick((n) => n + 1); }
        else if (frames % 3 === 0) tick((n) => n + 1);
      };
      raf = requestAnimationFrame(loop);
      stopRef.current = () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); face.close(); pose.close(); };
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      setErr(String((e as Error)?.message ?? e)); setStatus('error');
    }
  }, []);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);

  const calibrate = () => {
    samples.current = { f: [], p: [] };
    setCalib('running');
    setTimeout(() => {
      const S = samples.current!; samples.current = null;
      const fb = makeBaseline(S.f);
      if (!fb) { setCalib('none'); alert('Wajah kurang terlihat selama kalibrasi.'); return; }
      const pb = S.p.length >= 10 ? { tilt: median(S.p.map((p) => p.tilt)), neck: median(S.p.map((p) => p.neck)), cva: median(S.p.map((p) => p.cva)) } : null;
      base.current = { face: fb.baseline, pose: pb };
      sm.current = { face: { x: 0, y: 0 }, pose: { x: 0, y: 0 }, t: 0 };
      setCalib('done');
    }, 3000);
  };

  const L = live.current, b = base.current;
  const faceTarget = useCallback((): LevelTarget => {
    const on = !!base.current && !!live.current.faceDev, { x, y } = sm.current.face;
    return { x, y, on, out: on && (y > 1 || Math.abs(x) > 1) };
  }, []);
  const poseTarget = useCallback((): LevelTarget => {
    const on = !!base.current?.pose && !!live.current.poseDev, { x, y } = sm.current.pose;
    return { x, y, on, out: on && (y > 1 || Math.abs(x) > 1) };
  }, []);

  return (
    <main className="px-4 pb-16 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4 pt-6">
        <div>
          <h1 className="word text-6xl">Debug</h1>
          <p className="mt-1 text-ink-2">Wajah saja vs wajah + bahu. Tidak ada yang disimpan; kalibrasi di sini terpisah dari kalibrasi aplikasi.</p>
        </div>
        <a className="link" href="/app">Kembali ke aplikasi</a>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {status !== 'on'
          ? <button className="btn btn-go" onClick={start} disabled={status === 'loading'}>{status === 'loading' ? 'Memuat model…' : 'Nyalakan kamera'}</button>
          : <button className="btn btn-solid" onClick={calibrate} disabled={calib === 'running'}>{calib === 'running' ? 'Duduk tegak… (3 detik)' : calib === 'done' ? 'Kalibrasi ulang' : 'Kalibrasi (3 detik)'}</button>}
        <DSeg label="Posisi kamera" value={view} onChange={setView} options={[['auto', 'Otomatis'], ['front', 'Depan'], ['side', 'Samping']]} />
        <DSeg label="Sensitivitas" value={sens} onChange={setSens} options={[[0.75, 'Longgar'], [1, 'Sedang'], [1.35, 'Ketat']]} />
        {status === 'error' && <span className="text-red">{err}</span>}
      </div>
      {status === 'on' && calib === 'none' && <p className="mt-3">Duduk tegak, lalu tekan Kalibrasi. Ganti posisi kamera? Kalibrasi lagi.</p>}

      <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,560px)_1fr]">
        <div>
          <div className="relative overflow-hidden rounded-md border-2 border-ink bg-ink" style={{ aspectRatio: '4 / 3' }}>
            <video ref={video} muted playsInline className="h-full w-full object-cover" style={{ transform: 'scaleX(-1)' }} />
            <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ transform: 'scaleX(-1)' }} />
          </div>
          <p className="mt-2 text-sm text-ink-2">
            {r1(L.fps, 1)} fps · wajah {r1(L.faceMs, 0)} ms · pose {r1(L.poseMs, 0)} ms ·
            bahu terlihat {L.pose ? `${Math.round(L.pose.vis * 100)}%` : '—'}
            {view !== 'front' && L.pose ? ` · sisi ${L.pose.side === 'L' ? 'kiri' : 'kanan'} badan` : ''}
          </p>
          <p className="mt-1 text-sm text-ink-2">Kuning = titik wajah yang dipakai · putih = telinga & bahu dari model pose.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Panel title="Wajah saja" sub="Yang dipakai aplikasi sekarang" target={faceTarget}
            rows={[
              ['bungkuk', sm.current.face.y], ['miring', sm.current.face.x],
              ['roll kepala (°)', L.face && b ? L.face.roll - b.face.roll : null],
              ['turun (iod)', L.face && b ? (L.face.cy - b.face.cy) / b.face.iod : null],
              ['skala', L.face && b ? L.face.iod / b.face.iod - 1 : null],
              ['yaw (°)', L.face?.yaw ?? null],
            ]} />
          <Panel title="Wajah + bahu" sub={view === 'auto' ? `Otomatis: sudut kamera ${b ? Math.round(b.face.yaw) + '°' : '?'} dari kalibrasi, semua sinyal, ambil yang terkuat` : view === 'front' ? 'Kamera depan: garis bahu + panjang leher' : 'Kamera samping: sudut leher (telinga–bahu)'} target={poseTarget}
            warn={!L.pose || L.pose.vis < 0.5 ? 'Bahu tidak terlihat jelas. Mundurkan kamera atau miringkan ke bawah.' : b && !b.pose ? 'Bahu tidak terlihat saat kalibrasi. Kalibrasi ulang.' : undefined}
            rows={view === 'auto' ? [
              ['bungkuk', sm.current.pose.y], ['miring', sm.current.pose.x],
              ['bobot samping (0–1)', L.poseDev?.parts.ws ?? null],
              ['bungkuk: wajah', L.poseDev?.parts.faceSlump ?? null],
              ['bungkuk: sudut leher', L.poseDev?.parts.cvaSlump ?? null],
              ['bungkuk: leher memendek', L.poseDev?.parts.neckSlump ?? null],
              ['miring: kepala', L.poseDev?.parts.faceLean ?? null],
              ['miring: bahu', L.poseDev?.parts.shoulderLean ?? null],
            ] : view === 'front' ? [
              ['bungkuk', sm.current.pose.y], ['miring', sm.current.pose.x],
              ['miring bahu (°)', L.pose && b?.pose ? L.pose.tilt - b.pose.tilt : null],
              ['dari bahu', L.poseDev?.parts.shoulderLean ?? null],
              ['leher memendek', L.pose && b?.pose ? (b.pose.neck - L.pose.neck) / b.pose.neck : null],
              ['dari leher', L.poseDev?.parts.neckSlump ?? null],
            ] : [
              ['bungkuk', sm.current.pose.y], ['miring', sm.current.pose.x],
              ['sudut leher (°)', L.pose?.cva ?? null],
              ['turun dari kalibrasi (°)', L.pose && b?.pose ? b.pose.cva - L.pose.cva : null],
            ]} />
        </div>
      </div>
    </main>
  );
}

function Panel({ title, sub, target, rows, warn }: { title: string; sub: string; target: () => LevelTarget; rows: [string, number | null][]; warn?: string }) {
  return (
    <section className="border-t-2 border-ink pt-3">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="text-sm text-ink-2">{sub}</p>
      <div className="mt-3 flex justify-center"><Level target={target} size={260} label={title} /></div>
      {warn && <p className="mt-2 text-sm text-red">{warn}</p>}
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[15px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-2">{k}</dt>
            <dd className={`narrow text-right font-bold tabular-nums ${(k === 'bungkuk' && v != null && v > 1) || (k === 'miring' && v != null && Math.abs(v) > 1) ? 'text-red' : ''}`}>{r1(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function DSeg<T extends string | number>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-ink-2">{label}</span>
      <div className="flex border-2 border-ink" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
            className={`px-3 py-1.5 text-[15px] ${value === v ? 'bg-ink text-bg' : 'hover:bg-bg-2'}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function draw(c: HTMLCanvasElement | null, w: number, h: number, face: Pt[] | null, pose: Pt[] | null) {
  if (!c) return;
  if (c.width !== w) { c.width = w; c.height = h; }
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  const dot = (p: Pt, r: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(p.x * w, p.y * h, r, 0, 7); g.fill(); };
  const line = (a: Pt, b: Pt, col: string, lw = 3) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(a.x * w, a.y * h); g.lineTo(b.x * w, b.y * h); g.stroke(); };
  if (face) {
    const mid = (i: number, j: number) => ({ x: (face[i].x + face[j].x) / 2, y: (face[i].y + face[j].y) / 2 });
    const a = mid(33, 133), b = mid(362, 263);
    line(a, b, '#D4E157', 2); dot(a, 4, '#D4E157'); dot(b, 4, '#D4E157'); dot(face[1], 4, '#D4E157');
  }
  if (pose) {
    const ok = (i: number) => (pose[i].visibility ?? 0) > 0.3;
    if (ok(11) && ok(12)) line(pose[11], pose[12], '#fff');
    for (const [e, s] of [[7, 11], [8, 12]]) if (ok(e) && ok(s)) line(pose[e], pose[s], '#ffffffaa', 2);
    for (const i of [7, 8, 11, 12]) if (ok(i)) dot(pose[i], 5, '#fff');
  }
}
