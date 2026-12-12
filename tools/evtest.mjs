// node tools/evtest.mjs <outdir> <map> — triggers each of the map's random events and screenshots it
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
await page.evaluate((m) => { RACE.ui.settings.map = m; RACE.ui.settings.laps = 5; }, map);
await page.click('#start'); await sl(800);
await page.evaluate(() => { const sc = RACE.game.scene.getScene('Race'); sc.me().ai = true; sc.nextEvent = 1e9; });
await sl(9000);
const types = await page.evaluate(() => RACE.game.scene.getScene('Race').def.events.map((e) => e[0]));
for (const ty of types) {
  await page.evaluate((ty) => {
    const sc = RACE.game.scene.getScene('Race');
    for (const e of [...sc.events_]) { sc.endEvent(e); sc.events_.splice(sc.events_.indexOf(e), 1); }
    sc.def._ev = sc.def._ev || sc.def.events; sc.def.events = [[ty, 1]]; sc.lastEv = null; sc.startEvent(); sc.def.events = sc.def._ev;
    const ev = sc.events_[sc.events_.length - 1];
    const cam = sc.cameras.main;
    const at = ev.mark || (ev.pts && { x: ev.pts[0][0], y: ev.pts[0][1] }) || (ev.boxes && { x: ev.boxes[0][0], y: ev.boxes[0][1] });
    if (ty === 'secret') { const r = sc.T.routes[ev.route]; const p = sc.T.at(r, r.splitAt); cam.stopFollow(); cam.centerOn(p.x, p.y); }
    else if (ty === 'closure') { const r = sc.T.routes[ev.route]; const p = sc.T.at(r, r.splitAt); cam.stopFollow(); cam.centerOn(p.x, p.y); }
    else if (ty === 'oilspill' || ty === 'lava') { const h = [...sc.hz.values()].pop(); cam.stopFollow(); cam.centerOn(h.x, h.y); }
    else if (at) { cam.stopFollow(); cam.centerOn(at.x, at.y); }
    else cam.startFollow(sc.me().spr);
  }, ty);
  await sl(ty === 'tornado' ? 2500 : 1800);
  await page.screenshot({ path: `${out}/${map}_${ty}.png` });
}
console.log(types.join(' '), 'errors', errs.slice(0, 10));
await browser.close();
