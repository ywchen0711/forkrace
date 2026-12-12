// node tools/mptest.mjs <outdir> — host + one guest in two pages, over PeerJS; screenshots both
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = 'C:/pixellab/forkrace';
const out = process.argv[2];
const browsers = [];
const errs = [];
async function open(tag) {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 120000, args: ['--use-gl=angle', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  browsers.push(browser);
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
  page.on('pageerror', (e) => errs.push(tag + ' ' + e.message)); page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errs.push(tag + ' ' + m.text()));
  await page.setRequestInterception(true);
  page.on('request', (req) => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.continue();
    const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return req.respond({ status: 404, body: '' });
    req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' }[path.extname(f)] }); });
  await page.goto('http://local.test/index.html');
  return page;
}
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
const A = await open('A'), B = await open('B');
await sl(3500);
await A.type('#name', '房主'); await A.click('#host');
let code = null;
for (let i = 0; i < 30 && !code; i++) { await sl(500); code = await A.evaluate(() => document.querySelector('#room .code')?.textContent || null); }
console.log('code', code, await A.evaluate(() => document.querySelector('#err').textContent));
await B.type('#name', '朋友'); await B.type('#code', code || 'XXXX'); await B.click('#join');
for (let i = 0; i < 30; i++) { await sl(500); if (await B.evaluate(() => !document.querySelector('#room').hidden)) break; }
await sl(800);
await A.screenshot({ path: out + '/mpA_room.png' }); await B.screenshot({ path: out + '/mpB_room.png' });
console.log('B sees', await B.evaluate(() => RACE.ui.players.map((p) => p.name)), 'err', await B.evaluate(() => document.querySelector('#err').textContent));
await B.click('#cars .car[data-k="buggy"]'); await sl(600);
await A.evaluate(() => { RACE.ui.settings.map = 'harbor'; RACE.ui.settings.laps = 2; });
await A.click('#start');
await sl(1500);
// both cars drive themselves for the test
for (const P of [A, B]) await P.evaluate(() => { const sc = RACE.game.scene.getScene('Race'); sc.me().ai = true; });
const st = (P) => P.evaluate(() => { const sc = RACE.game.scene.getScene('Race'); const m = sc.me(); const other = sc.cars.find((c) => c.human && !c.isMe); return { role: sc.role, t: +sc.t.toFixed(1), me: [Math.round(m.x), Math.round(m.y), m.lap], other: other && [Math.round(other.x), Math.round(other.y), other.lap, other.name], ai0: [Math.round(sc.cars.find((c) => !c.human).x)], ev: sc.events_.map((e) => e.type), hz: sc.hz.size }; });
for (let i = 0; i < 6; i++) {
  await sl(8000);
  console.log('A', JSON.stringify(await st(A))); console.log('B', JSON.stringify(await st(B)));
  if (i === 1 || i === 4) { await A.screenshot({ path: `${out}/mpA_${i}.png` }); await B.screenshot({ path: `${out}/mpB_${i}.png` }); }
}
await sl(9000);
await A.screenshot({ path: out + '/mpA_end.png' }); await B.screenshot({ path: out + '/mpB_end.png' });
console.log('errors', errs.slice(0, 12));
for (const b of browsers) await b.close();
