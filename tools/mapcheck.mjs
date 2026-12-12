// node tools/mapcheck.mjs — builds every map and reports roads of different sections that run too close
// (the nearest-road lookup could jump between them), and junctions/finish lines inside pits.
import fs from 'fs'; import vm from 'vm';
const ctx = { window: {}, Math, console }; ctx.window.RACE = {}; vm.createContext(ctx);
for (const f of ['js/tracks.js', 'js/track.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const R = ctx.window.RACE, MIN = +(process.argv[2] || 300), NEAR_J = 800, MIN_NEAR = 140;
for (const k of R.MAP_ORDER) {
  const def = R.MAPS[k], T = R.buildTrack(def), ns = T.sections.length, nj = def.junctions.length;
  const bad = [];
  const rs = T.routes;
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a], B = rs[b];
    if (A.sec === B.sec) continue;
    const adj = Math.abs(A.sec - B.sec) === 1 || (!T.open && Math.abs(A.sec - B.sec) === ns - 1);
    let worst = null;
    for (let i = 0; i < A.s.length; i += 2) for (let j = 0; j < B.s.length; j += 2) {
      const p = A.s[i], q = B.s[j];
      let lim = MIN;
      if (adj) { // near the junction they share, a mix-up costs little
        const pj = (B.sec === (A.sec + 1) % ns) ? A.len - p.d : p.d, qj = (B.sec === (A.sec + 1) % ns) ? q.d : B.len - q.d;
        if (pj < 250 && qj < 250) continue; if (pj < NEAR_J && qj < NEAR_J) lim = MIN_NEAR;
      }
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < lim && (!worst || d < worst.d)) worst = { d: Math.round(d), x: Math.round(p.x), y: Math.round(p.y) };
    }
    if (worst) bad.push(`sec${A.sec}.${A.idx}${A.kind[0]}${A.secret ? 's' : ''} ~ sec${B.sec}.${B.idx}${B.kind[0]}${B.secret ? 's' : ''} ${worst.d} @${worst.x},${worst.y}`);
  }
  const pitJ = def.junctions.map((j, i) => (T.inPit(j[0], j[1]) ? i : -1)).filter((i) => i >= 0);
  const lines = R.lines(T).map((p) => (T.inPit(p.x, p.y) ? 'IN PIT' : 'ok'));
  console.log(`${k}: L=${Math.round(T.L)} sections=${ns} routes=${rs.length} lines=${lines} ${pitJ.length ? 'junctions in pit ' + pitJ : ''}`);
  for (const b of bad) console.log('   ', b);
}
