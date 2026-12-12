// node tools/thumb.mjs <out.png> <map> <waitMs> — a computer-only race with the menus hidden, for the lobby thumbnail
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = 'C:/pixellab/forkrace';
const [, , out, map = 'forest', wait = '6000'] = process.argv;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-gl=angle'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
await page.setRequestInterception(true);
page.on('request', (req) => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.continue();
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' }[path.extname(f)] }); });
await page.goto('http://local.test/index.html');
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate((map) => {
  for (const s of document.querySelectorAll('.screen, .lobby, .corner')) s.style.display = 'none';
  const roster = Array.from({ length: 12 }, (_, i) => ({ name: RACE.AI_NAMES[i], color: RACE.COLORS[i], car: RACE.CARS[i % 4], pid: null }));
  RACE.game.scene.stop('Race'); RACE.game.scene.start('Race', { role: 'attract', mapKey: map, laps: 99, roster, myIdx: -1 });
  setTimeout(() => { const sc = RACE.game.scene.getScene('Race'); sc.camT = 999; sc.cameras.main.setZoom(1.7); sc.cameras.main.startFollow(sc.ranking()[5].spr, true, 1, 1); }, 300);
}, map);
await new Promise((r) => setTimeout(r, +wait));
await page.screenshot({ path: out });
await browser.close();
