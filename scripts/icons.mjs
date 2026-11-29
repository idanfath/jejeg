// Renders public/favicon.svg to the PNG app icons. Usage: node scripts/icons.mjs
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const svg = fs.readFileSync('public/favicon.svg', 'utf8');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
for (const s of [192, 512]) {
  await page.setViewport({ width: s, height: s });
  await page.setContent(`<body style="margin:0;background:#D9DCDE">${svg.replace('<svg ', `<svg width="${s}" height="${s}" `)}</body>`);
  await page.screenshot({ path: `public/icon-${s}.png`, omitBackground: false });
}
await browser.close();
