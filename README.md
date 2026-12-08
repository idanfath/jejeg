<div align="center">

# Jejeg

**A spirit level for your back.**

Jejeg watches your head, shoulders and blinks through the camera, entirely in the browser,
and speaks up when you slouch, tilt, stop blinking, or stare at the screen for too long.

Account optional · Nothing uploaded unless you sign in · Chrome, Edge & Safari (desktop and mobile)

**[jejeg.zidanbox.com](https://jejeg.zidanbox.com)**

<img src="docs/screenshots/welcome.png" alt="Jejeg welcome screen: 'Duduk jejeg.' next to a round spirit level" width="860">

</div>

---

*Jejeg* is Javanese for "upright, standing straight". The whole app is one instrument: a round bubble level.
Sit the way you sat when you calibrated, and the bubble rests in the centre. Slump, and it slides down; tilt, and
it drifts sideways. Stay past the line long enough, and a voice tells you what is wrong, so you never have to look.

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/monitor-dark.png" alt="Monitor, upright, dark theme"></td>
    <td width="50%"><img src="docs/screenshots/monitor-slouch.png" alt="Monitor while slouching: the word Bungkuk in red, bubble below the ring"></td>
  </tr>
  <tr>
    <td><b>Pantau.</b> Upright: the bubble rests in the centre. Follows the system light/dark theme.</td>
    <td><b>Bungkuk.</b> Past the dotted ring the bubble and the word turn red; the reminder waits for the delay you set.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stats.png" alt="Summary: today's per-minute tape and seven-day bars"></td>
    <td><img src="docs/screenshots/settings.png" alt="Settings drawer"></td>
  </tr>
  <tr>
    <td><b>Ringkasan.</b> Today as a measuring tape, one mark per minute, plus the last seven days. <i>(Shown with sample history.)</i></td>
    <td><b>Setelan.</b> Sensitivity, delay, blink and 20-20-20 reminders, voice persona, volume, notifications.</td>
  </tr>
</table>

### On a phone

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/phone-monitor.png" alt="Monitor on a phone: Tegak, with a note to keep the page open"></td>
    <td width="25%"><img src="docs/screenshots/phone-motion-intro.png" alt="The phone was moved: Goyang, with the one-time explanation and a grey level"></td>
    <td width="25%"><img src="docs/screenshots/phone-motion-shifted.png" alt="The phone is still but tilted: Bergeser, with the bubble outside the ring"></td>
    <td width="25%"><img src="docs/screenshots/phone-settings.png" alt="Settings: pause when the phone moves, and its sensitivity"></td>
  </tr>
  <tr>
    <td><b>Pantau.</b> On a stand. The screen stays awake while monitoring.</td>
    <td><b>Goyang.</b> Moved: monitoring pauses. The first time, it explains why and offers to switch it off.</td>
    <td><b>Bergeser.</b> Still, but not where it was calibrated. The level is the phone's own tilt; bring the bubble home and it resumes.</td>
    <td><b>Setelan.</b> The movement pause and how sensitive it is.</td>
  </tr>
</table>

<sub>Phone screenshots: Chrome emulating a phone, with posture and motion injected (<code>scripts/screenshots-phone.mjs</code>).</sub>

## What it does

| | |
|---|---|
| **Slouch** | Head lower, closer to the screen, or pitched down compared with your calibration. With the camera at the side, the ear-to-shoulder neck angle is used as well. |
| **Tilt** | Head tilted towards a shoulder, or the shoulder line tilted when you lean on one elbow. Turning to a second monitor does not count. |
| **Blinks** | Blinks per minute against your own calibrated eye. Paused automatically when the face is turned too far to read. Optional. |
| **20-20-20** | Every 20 minutes of screen time: look 6 m away for 20 seconds. Walking away resets the clock. |
| **Voice reminders** | Spoken in Indonesian or English by one of eight personas, five lightly varied lines each, so it never sounds like a looped alarm. Or a soft chime, or silence. |
| **Background** | On a computer, keeps working when you switch tabs or minimise the window. |
| **Phones & tablets** | Meant for a device on a stand. Keeps the screen awake while monitoring. Pauses when the device is moved or rotated, shows a live level of its tilt against the calibration, and resumes once it is back in place (or asks to recalibrate). Mobile browsers stop the camera in the background, so the page has to stay open. |

## How it works

```
camera ──► MediaStreamTrackProcessor ──► module worker
                                          ├─ FaceLandmarker  10 fps  → eye line, nose, head pose, blink
                                          └─ PoseLandmarker   2 fps  → ears, shoulders
                                                     │
                                  features ──► posture (vs. calibration) ──► reminders ──► voice / chime / notification
```

- **Everything is relative to a calibration** ("Kalibrasi"): five seconds of sitting straight. The camera can be in front,
  at an angle, or at the side; Jejeg learns the camera angle from where your face points during calibration
  (`src/engine/logic/posture.ts`, `src/engine/detect/shoulders.ts`).
- **Face + shoulders, weighted by camera angle.** Each signal is measured against its own calibration and weighted by how
  well the camera can see it: shoulder tilt from the front, the neck angle from the side, corrected for foreshortening
  in between. The strongest signal wins. If the shoulders are out of frame, it falls back to the face alone.
- **Tilt is real head roll**, taken from the 3D head pose rather than the 2D eye line, so turning or sitting off-centre
  does not read as leaning.
- **Bending out of frame counts as slouching**: if the face disappears right after dropping, or from the bottom edge,
  that is a slouch, not "away" (for up to 2 minutes).
- **Background fallback** (`src/engine/logic/fallback.ts`): worker → worker + inaudible tone (exempts the tab from throttling)
  → main-thread loop → paused with one notification. A watchdog restarts detection if the model stalls.
- **Device motion** (`src/engine/logic/motion.ts`): on phones and tablets the direction of gravity is saved with the calibration.
  A shake or a fast turn pauses monitoring; once the device has been still for 1.5 s its tilt is compared with the saved one
  (4°, 8° or 15° by sensitivity), and a change of screen orientation always counts. iOS asks for motion access on the calibrate
  and start buttons; without it only rotation is detected.
- **Storage** stays local-first: `localStorage` is the source of truth for settings, calibration, and per-day totals with a per-minute timeline (30 days). With optional sync enabled, daily totals per device are also kept in Supabase; other devices' totals are cached locally under `jejeg.remote.day.*` and summed into the 7-day history.
- **Offline**: a service worker caches the WASM runtime and models (about 25 MB, once) after the first visit.

## Run it

```sh
pnpm install
pnpm dev     # copies the MediaPipe WASM and downloads the face + pose models into public/ on first run
pnpm test    # posture, shoulders, blink, reminders, fallback state machine, device motion, sync
pnpm build   # static site in dist/; vercel.json has the SPA rewrites and cache headers
```

`pnpm dev` serves over https with a self-signed certificate and listens on the LAN, so a phone on the same network can
open it (accept the certificate warning): browsers only give camera access on https or localhost.

End-to-end with a fake camera (Chrome plus a `.y4m` video of a face):

```sh
pnpm build && pnpm preview --port 4173 &
node scripts/e2e.mjs http://localhost:4173 face.y4m e2e-out
```

**Serving the runtime and models from a CDN** (optional): set `VITE_ASSET_BASE`, e.g. `https://cdn.zidanbox.com/jejeg`,
and upload `public/wasm/*` to `<base>/tasks-vision-1.2.3/` and the two models to
`<base>/models/face_landmarker/float16/1/` and `<base>/models/pose_landmarker_lite/float16/1/` (see `src/engine/detect/assets.ts`).
The CDN needs CORS for the app's origin and `application/wasm` / `text/javascript` content types. Unset, everything is
served from the site itself. Production uses `https://cdn.zidanbox.com/jejeg` (R2); upload with `scripts/upload-cdn.sh` after
upgrading `@mediapipe/tasks-vision` or a model.

## Optional sync

Without `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, there is no account UI and no network call; `pnpm install && pnpm dev` works exactly as before.

- **What is sent:** per day, per device — upright, slouch and away seconds, blinks, blink-readable seconds, and 20-20-20 breaks. Never video, landmarks, or the per-minute timeline.
- **Multi-device totals:** each browser writes its own row (`device_id`), so totals from several devices add up instead of overwriting each other.

### Setup

1. Create a [Supabase](https://supabase.com) project.
2. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (anon or publishable key).
3. Apply the schema migration: either run `supabase db push` with the Supabase CLI or paste `supabase/migrations/20261208113747_daily_stats.sql` into the Supabase SQL editor.
4. Configure Auth in the Supabase dashboard:
   - **Authentication → URL Configuration**: set **Site URL** to your origin, and add `<origin>/app` (plus `http://localhost:5173/app` and `https://localhost:5173/app` for local dev) to **Redirect URLs**.
   - **Email**: enable the Email provider (magic link).
   - **Google**: create a Web application OAuth client in Google Cloud with authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret into the Supabase Google provider.

### Behaviour

- Pushes this device's daily totals at the end of a session, and pulls other devices' totals on open and after sign-in.
- The **Auto-sync** toggle controls automatic push and pull.
- The first sign-in on a device with local history asks whether to upload the last 30 days.
- Signing out keeps local data on this browser.
- **Hapus data cloud** deletes only cloud rows.
- **Hapus semua data** wipes local data including the session and device id (this browser becomes a new device; cloud rows stay until deleted).

## Project layout

```
src/
  engine/          no React; the UI talks to engine.ts
    engine.ts        orchestrator: camera, calibration, posture → reminders, tab title + favicon
    types.ts
    detect/          camera frames → measurements (MediaPipe)
      detector.ts      worker client: start/stop, fps, download progress, watchdog restart
      worker.ts        module worker: frames → face + pose models
      mainLoop.ts      main-thread fallback loop (background tab, audible)
      analyze.ts       one detection step, shared by worker and main loop
      features.ts      landmarks → per-frame measurements (head pose, blink, face box)
      shoulders.ts     pose model, shoulder measurements
    logic/           pure rules (unit-tested)
      posture.ts       calibration, deviation, camera-angle weighting, smoothing + hysteresis
      reminders.ts     when to remind: slouch/tilt delay, low blink rate, 20-20-20
      fallback.ts      background-tab state machine
      motion.ts        device moved / rotated: pause, compare tilt with calibration, resume
      blink.ts, stats.ts
    platform/        browser side effects
      audio.ts         chimes (synthesised), voice clips, one sound at a time
      voices.ts, notify.ts, favicon.ts, storage.ts
      motion.ts        device motion permission + events
      wakelock.ts      keep the screen on while monitoring
      device.ts        phone/tablet, iOS, installed-to-home-screen checks
  sync/            optional Supabase sync: client (null without env), device id, row mappers, push/pull
  ui/
    pages/           Welcome, Setup, Monitor, Stats, Settings
    components/      Level (the spirit level), MotionDialog, Preview, ModelLoading, Header
public/voice/      voice clips: <lang>/<persona>/<kind>-<n>.mp3
scripts/           asset fetch, voice manifest, icons, e2e, phone screenshots
supabase/migrations/  Postgres schema and RLS policies for daily_stats
```

Adding voice clips: drop them in `public/voice/…` and run `node scripts/voice-manifest.mjs`.

## Credits

- Face and pose tracking: [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe) (Apache 2.0), self-hosted.
- Voices: generated with [ElevenLabs](https://elevenlabs.io) (free tier: attribution required, non-commercial use).
- Type: [Archivo](https://fonts.google.com/specimen/Archivo) (OFL), self-hosted via Fontsource.

## License

Code is licensed under [MIT](LICENSE) (third-party voice clips in `public/voice/` remain subject to ElevenLabs free-tier terms noted above).
