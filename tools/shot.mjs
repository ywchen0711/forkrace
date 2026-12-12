// node tools/shot.mjs <url path+query> <out.png> [waitMs] [w] [h] — serves the repo locally and screenshots a page
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = 'C:/pixellab/forkrace';
const [, , url, out, wait = '3000', w = '1280', h = '720'] = process.argv;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-gl=angle', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: +w, height: +h });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('[t]')) && errs.push(m.text()));
await page.setRequestInterception(true);
page.on('request', (req) => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.continue();
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg' }[path.extname(f)] }); });
await page.goto('http://local.test/' + url);
await new Promise((r) => setTimeout(r, +wait));
await page.screenshot({ path: out });
console.log(errs.join('\n'));
await browser.close();
