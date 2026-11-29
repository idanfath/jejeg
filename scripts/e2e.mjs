// Headless end-to-end run with a fake camera video (a face that slouches at t=20..26 s).
// Usage: node scripts/e2e.mjs <url> <fake.y4m> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url = 'http://localhost:4173', video, out = 'e2e-out'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 860 });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[jejeg]')) errs.push(`console.${m.type()} ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400) errs.push(`http ${r.status()} ${r.url()}`); });
await browser.defaultBrowserContext().overridePermissions(new URL(url).origin, ['notifications', 'camera']);
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const text = () => page.$eval('main', (e) => e.innerText.replace(/\s+/g, ' ').slice(0, 300));
const click = async (label) => {
  const h = await page.waitForFunction((l) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === l && !b.disabled), { timeout: 30000 }, label);
  await h.asElement().click();
};
const t0 = Date.now();
const log = (m) => console.log(`t+${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);

await page.goto(url, { waitUntil: 'networkidle0' });
await page.mouse.move(1000, 700);
await new Promise((r) => setTimeout(r, 800));
await shot('1-welcome');
await click('Nyalakan kamera');
await click('Izinkan kamera');
await page.waitForFunction(() => document.body.innerText.includes('Wajah terlihat.'), { timeout: 30000 });
log('face seen'); await shot('2-camera');
await click('Lanjut');
await shot('3-notify');
await click('Lanjut');
await click('Mulai kalibrasi');
await page.waitForFunction(() => document.body.innerText.includes('Kalibrasi tersimpan.') || document.body.innerText.includes('kurang sering'), { timeout: 25000 });
log('calibrated: ' + await text()); log('sh: ' + JSON.stringify(await page.evaluate(() => window.jejeg?.getSnapshot?.().baseline?.sh))); await shot('4-zero');
await click('Mulai memantau');
await new Promise((r) => setTimeout(r, 2500));
log('monitor: ' + await text()); log('title: ' + await page.title()); await shot('5-monitor-upright');
await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Bungkuk', { timeout: 40000 });
await new Promise((r) => setTimeout(r, 2000));
log('slouch: ' + await text()); log('title: ' + await page.title()); await shot('6-monitor-slouch');
if (process.env.WAIT) { // optional: stay on the monitor to see a reminder fire (slouch delay is 30 s)
  for (let i = 0; i < +process.env.WAIT; i += 10) {
    await new Promise((r) => setTimeout(r, 10000));
    log(`later: ${(await text()).slice(0, 120)} | title: ${await page.title()}`);
  }
  log('reminder: ' + await page.evaluate(() => document.querySelector('[aria-live="polite"].border-l-4')?.innerText ?? 'none'));
  await shot('6b-monitor-later');
}
const a = await page.$('a[href="/stats"]'); await a.click();
await new Promise((r) => setTimeout(r, 800));
log('stats: ' + await text()); await shot('7-stats');
await click('Setelan'); await new Promise((r) => setTimeout(r, 300)); await shot('8-settings');
await page.keyboard.press('Escape');
const snap = await page.evaluate(() => ({ ls: Object.keys(localStorage), modelog: localStorage.getItem('jejeg.modelog') }));
log('storage: ' + JSON.stringify(snap));
log('errors: ' + JSON.stringify(errs, null, 1));
await browser.close();
