import { createRequire } from 'module';
import fs from 'fs'; import path from 'path';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = 'C:/pixellab/forkrace';
const out = process.argv[2], map = process.argv[3] || 'forest', wait = +(process.argv[4] || 6000);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-gl=angle', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message + (e.stack || '').slice(0, 300)));
await page.setRequestInterception(true);
page.on('request', (req) => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.continue();
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' }[path.extname(f)] }); });
await page.goto('http://local.test/index.html');
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
await sl(2500);
await page.click('#solo'); await sl(400);
await page.evaluate((m) => { RACE.ui.settings.map = m; RACE.ui.settings.laps = 2; }, map);
await page.click('#start'); await sl(800);
await page.evaluate(() => { RACE.game.scene.getScene('Race').me().ai = true; });
for (let i = 0; i < 4; i++) {
  await sl(i ? 3000 : wait);
  await page.screenshot({ path: `${out}/${map}${i}.png` });
}
console.log(await page.evaluate(() => { const sc = RACE.game.scene.getScene('Race'), m7 = sc.m7;
  R = RACE; R.Mode7.project(sc); const vis = m7.up.filter((o) => o.visible).map((o) => [o.texture && o.texture.key, Math.round(o.x), Math.round(o.y), +o.scaleX.toFixed(2), Math.round(o.depth), o.alpha.toFixed(2), o.cameraFilter]); R.Mode7.restore(sc);
  return JSON.stringify({ n: m7.up.length, vis: vis.length, sample: vis.slice(0, 8), viewId: m7.view.id, mainId: sc.cameras.main.id, cams: sc.cameras.cameras.map((c) => c.name) }); }));
console.log('errors', errs);
await browser.close();
