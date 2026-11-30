// Phone screenshots for the README: Chrome emulating a phone, Chrome's fake camera, injected posture and device motion.
// Usage: pnpm build && pnpm preview --port 4173 &  then  node scripts/screenshots-phone.mjs [url] [outDir]
// Every shot is 390×844 CSS px at 2× = 780×1688, dark theme.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url = 'http://localhost:4173', out = 'docs/screenshots'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36');
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await browser.defaultBrowserContext().overridePermissions(new URL(url).origin, ['camera']);
// headless Chrome has no motion sensor or wake lock: grant both (motion events are dispatched below)
await page.evaluateOnNewDocument(() => {
  DeviceMotionEvent.requestPermission = async () => 'granted';
  navigator.wakeLock.request = async () => ({ release: async () => {}, addEventListener() {} });
});
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));

// A saved calibration (portrait, device upright on a stand) and settings with notifications off, so no prompt shows.
await page.goto(url + '/stats');
await page.evaluate(() => {
  localStorage.setItem('jejeg.baseline', JSON.stringify({
    cx: 320, cy: 210, iod: 62, noseDrop: 0.62, roll: 0, yaw: 4, blinkOpen: 0.08, blinkThr: 0.45, at: Date.now(), sh: null, v: 3,
    grav: [0, 9.81, 0], orient: 'portrait',
  }));
  localStorage.setItem('jejeg.settings', JSON.stringify({ notify: false, sound: 'voice' }));
});
await page.goto(url + '/app', { waitUntil: 'networkidle0' });

const click = async (label) => {
  const h = await page.waitForFunction((l) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === l && !b.disabled), { timeout: 30000 }, label);
  await h.asElement().click();
};
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

await click('Mulai memantau');
await page.waitForFunction(() => window.jejeg.getSnapshot().model === 'ready', { timeout: 60000 });

// The fake camera has no face: freeze detection and pose as someone sitting upright.
await page.evaluate(() => {
  const e = window.jejeg;
  e.onFrame = () => {};
  e.lastFrameAt = Number.MAX_SAFE_INTEGER;
  e.posture.state = 'upright';
  e.posture.smooth = { lean: 0.12, slump: -0.08 };
  e.live.dev = e.posture.smooth;
  e.rate.rate = () => 15;
  const now = Date.now();
  e.live.blinkTimes = Array.from({ length: 15 }, (_, i) => now - i * 3900 - 800);
  Object.assign(e.rec.day, { upSec: 2860, outSec: 540 });
  e.set({ state: 'upright', face: true });
});
await sleep(2500);
await shot('phone-monitor');

// Device motion: a shake, then still again but tilted 12° (past the 8° of "Sedang").
const motion = (g, lin, rot, ms) => page.evaluate(async (g, lin, rot, ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    dispatchEvent(new DeviceMotionEvent('devicemotion', {
      accelerationIncludingGravity: { x: g[0], y: g[1], z: g[2] }, acceleration: { x: lin[0], y: lin[1], z: lin[2] },
      rotationRate: { alpha: rot[0], beta: rot[1], gamma: rot[2] }, interval: 16,
    }));
    await new Promise((r) => setTimeout(r, 30));
  }
}, g, lin, rot, ms);
const UP = [0, 9.81, 0];
const tilt = (deg) => { const r = (deg * Math.PI) / 180; return [-9.81 * Math.sin(r) * 0.6, 9.81 * Math.cos(r), 9.81 * Math.sin(r) * 0.8]; };

await motion(UP, [0, 0, 0], [0, 0, 0], 600);
await motion(tilt(6), [4, 2, 1], [70, 20, 10], 400);
await motion(tilt(9), [0, 0, 0], [0, 0, 0], 300); // still settling: bubble moving, dialog says "Goyang."
await sleep(400);
await shot('phone-motion-intro');

await click('Oke');
await motion(tilt(12), [0, 0, 0], [0, 0, 0], 2200); // settled outside the tolerance
await sleep(1200);
await shot('phone-motion-shifted');

await click('Lanjut saja');
await sleep(500);
await click('Setelan');
await sleep(400);
await page.evaluate(() => {
  const el = [...document.querySelectorAll('p')].find((p) => p.textContent === 'Jeda saat HP bergerak');
  el.closest('.overflow-y-auto').scrollTop = el.getBoundingClientRect().top - 120;
});
await sleep(300);
await shot('phone-settings');

console.log(errs.length ? 'errors: ' + JSON.stringify(errs) : 'ok');
await browser.close();
