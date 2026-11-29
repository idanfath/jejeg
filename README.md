# Jejeg

A spirit level for your back. Jejeg watches head position and blink rate through the webcam, entirely in the browser,
and reminds you when you slouch, stop blinking, or have been staring at the screen for 20 minutes.
No account, no server, nothing uploaded. Desktop Chrome/Edge only.

## Run

```sh
pnpm install
pnpm dev            # copies MediaPipe WASM to public/wasm and downloads the face model once
pnpm test           # unit tests for the fallback state machine, posture, blink and reminder logic
pnpm build          # static site in dist/ (Vercel: vercel.json has the SPA rewrites)
```

End-to-end with a fake camera (needs Chrome and a `.y4m` video of a face):

```sh
pnpm build && pnpm vite preview --port 4173 &
node scripts/e2e.mjs http://localhost:4173 face.y4m e2e-out
```

## How it works

- **Detection** runs in a module worker: `MediaStreamTrackProcessor` frames → MediaPipe FaceLandmarker at 10 fps
  (`src/engine/worker.ts`). Worker timers are not throttled in hidden tabs, so its 1 s stats message is the app heartbeat.
- **Posture** is relative to a calibration ("Kalibrasi"), so the camera does not have to face you
  (`src/engine/posture.ts`). Slump = head lower in frame + closer to the camera + pitched down. Lean = roll.
  Yaw is ignored (and the face scale is corrected for it), so looking at a second screen is not slouching.
  If the face disappears right after dropping, or from the bottom edge of the frame, it counts as slouching
  (head bent below the frame) for up to 2 minutes instead of "away".
- **Blinks** are counted only while the face is turned less than 35° from the camera; otherwise the rate shows "—"
  instead of a false low number. The blink threshold is calibrated per user.
- **Background fallback** (`src/engine/fallback.ts`), decided in Fase 0:
  B (worker) → B+audio (inaudible tone exempts the tab from throttling) when the worker drops below 8 fps for 5 s while hidden
  → A+audio (main-thread loop, blink counting off) after 10 s more → paused with one notification.
  Becoming visible returns to B. Mode changes are logged to `localStorage` (`jejeg.modelog`).
- **Reminders** are spoken by a voice persona (Indonesian: Zan, Indah, Siti, Rijki; English: Jacob, Clara, Courtney,
  Vance), each with 5 lightly varied lines per reminder, played at random without immediate repeats. Clips live in
  `public/voice/<lang>/<persona>/<kind>-<n>.mp3`; after adding clips run `node scripts/voice-manifest.mjs`. A reminder a
  persona has no clip for plays the selected chime. The tab title and Monitor page always show what the reminder was.
  Voices: ElevenLabs (free tier: attribution required, non-commercial). Browser speech synthesis is not used: Chrome on
  Linux exposes no voices unless launched with `--enable-speech-dispatcher`.
- **Storage**: `localStorage` only — settings, the zero, and per-day totals plus a per-minute timeline (30 days kept).
- **Offline**: `public/sw.js` caches the 14 MB WASM + model after the first load.
