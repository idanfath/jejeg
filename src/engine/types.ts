/** Shoulders from the pose model (see shoulders.ts). */
export interface ShoulderM {
  tilt: number;   // shoulder-line angle (deg); + = raw-right shoulder lower (same convention as face roll)
  neck: number;   // (shoulder mid y - ear mid y) / shoulder width: shrinks when the head sinks towards the shoulders
  cva: number;    // neck angle on the side facing the camera (deg); 90 = ear straight above shoulder
  vis: number;    // min shoulder visibility 0..1
}
export interface ShoulderBase { tilt: number; neck: number; cva: number }

// Per-frame measurements taken from one FaceLandmarker result. Pixel units unless noted.
export interface Features {
  cx: number; cy: number;   // midpoint between the eyes (px)
  iod: number;              // inter-ocular distance (px): the scale unit for everything else
  noseDrop: number;         // nose tip below the eye line, in iod units (grows when the head pitches down)
  roll: number;             // eye-line angle (deg)
  yaw: number;              // |head turn| (deg), only used to decide whether blinks are readable
  blink: number;            // avg(eyeBlinkLeft, eyeBlinkRight), 0..1
  box: [number, number, number, number]; // face bbox, normalised 0..1 (x, y, w, h)
  sh?: ShoulderM | null;    // latest shoulder reading (pose model, ~2x/s), when fresh
}

export interface Baseline {
  cx: number; cy: number; iod: number; noseDrop: number; roll: number; yaw: number;
  blinkOpen: number; blinkThr: number; at: number;
  /** shoulders at calibration; null when they weren't visible (face-only mode) */
  sh?: ShoulderBase | null;
  /** device gravity and screen orientation at calibration (phones/tablets with a motion sensor) */
  grav?: [number, number, number] | null;
  orient?: 'portrait' | 'landscape';
  /** 3 = head-pose roll + shoulders. Older calibrations must be redone. */
  v?: number;
}

export type PostureState = 'upright' | 'slouch' | 'lean' | 'absent';
export type Mode = 'B' | 'B+audio' | 'A+audio' | 'paused';

export interface Deviation { slump: number; lean: number } // 1.0 = at the threshold ring

export interface Settings {
  sensitivity: 0.75 | 1 | 1.35;
  slouchDelaySec: number;
  /** off when blinks can't be read reliably, e.g. a camera far to the side */
  blinkReminder: boolean;
  lowBlinkPerMin: number;
  /** desktop notifications; sound is set separately */
  notify: boolean;
  /** voice = the reminder is spoken, so you know what it is about without looking. */
  sound: 'voice' | 'chime' | 'off';
  chime: 'ketuk' | 'lonceng' | 'marimba' | 'kaca';
  volume: number; // 0..1
  voiceLang: 'id' | 'en';
  persona: { id: string; en: string };
  twenty: boolean;
  /** phones/tablets: pause when the device is moved, resume once it is back where it was calibrated */
  motionPause: boolean;
  motionSens: 'loose' | 'mid' | 'strict';
  /** the one-time explanation was shown */
  motionIntroSeen: boolean;
  /** auto = follow the system light/dark setting */
  theme: 'auto' | 'light' | 'dark';
  /** optional cloud sync (only when the app is built with Supabase env): push at session end, pull on open */
  autoSync: boolean;
}

export const DEFAULT_SETTINGS: Settings = { sensitivity: 1, slouchDelaySec: 30, blinkReminder: true, lowBlinkPerMin: 8, notify: true, sound: 'voice', chime: 'lonceng', volume: 0.8, voiceLang: 'id', persona: { id: 'zan', en: 'jacob' }, twenty: true, motionPause: true, motionSens: 'mid', motionIntroSeen: false, theme: 'auto', autoSync: true };

export const BLINK_MAX_YAW = 35; // deg; beyond this one eye is foreshortened and blink scores are unreliable
