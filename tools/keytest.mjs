// node tools/solotest.mjs <outdir> [map] — starts a solo race, drives (steering by the AI helper), screenshots
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = 'C:/pixellab/forkrace';
const out = process.argv[2], map = process.argv[3] || 'forest';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-gl=angle', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errs.push(m.text()));
await page.setRequestInterception(true);
page.on('request', (req) => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.continue();
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' }[path.extname(f)] }); });
await page.goto('http://local.test/index.html');
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
await sl(3000);
await page.click('#solo'); await sl(500);
await page.evaluate((m) => { RACE.ui.settings.map = m; RACE.ui.settings.laps = 2; }, map);
await page.click('#start'); await sl(800);
// let my car drive itself with the computer driver, so the test covers a whole lap
await sl(4500); await page.keyboard.down("ArrowUp"); await sl(2500); await page.keyboard.down("ArrowLeft"); await sl(600); await page.keyboard.up("ArrowLeft");
const state = () => page.evaluate(() => { const sc = RACE.game.scene.getScene('Race'), m = sc.me(); return { t: +sc.t.toFixed(1), lap: m.lap, prog: Math.round(m.prog), L: Math.round(sc.T.L), rank: sc.ranking().indexOf(m) + 1, ev: sc.events_.map((e) => e.type), hz: sc.hz.size, item: m.item }; });
for (let i = 0; i < 3; i++) {
  await sl(i ? 1500 : 300); await page.screenshot({ path: out + "/k" + i + ".png" });
  await page.screenshot({ path: `${out}/r${i}.png` });
  console.log(JSON.stringify(await state()), await page.evaluate(() => { const sc = RACE.game.scene.getScene("Race"); return { kb: sc.input.keyboard.enabled, x: Math.round(sc.me().x), spd: Math.round(Math.hypot(sc.me().vx, sc.me().vy)) }; }));
}
console.log('errors', errs.slice(0, 10));
await browser.close();
