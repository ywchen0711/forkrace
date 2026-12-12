// node tools/mapfix.mjs [map] — greedy search over fork sides (< > or dropped) to remove close calls; prints specs
import fs from 'fs'; import vm from 'vm';
const ctx = { window: {}, Math, console }; ctx.window.RACE = {}; vm.createContext(ctx);
for (const f of ['js/tracks.js', 'js/track.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const R = ctx.window.RACE, MIN = 300, NEAR_J = 800, MIN_NEAR = 140;
function score(def, spec) {
  const d2 = { ...def, sections: R.genSections(def.junctions, spec, def.open, def.seed || 7) };
  const T = R.buildTrack(d2), ns = T.sections.length, rs = T.routes; let bad = 0;
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a], B = rs[b]; if (A.sec === B.sec) continue;
    const adj = Math.abs(A.sec - B.sec) === 1 || (!T.open && Math.abs(A.sec - B.sec) === ns - 1);
    let hit = false;
    for (let i = 0; i < A.s.length && !hit; i += 3) for (let j = 0; j < B.s.length; j += 3) {
      const p = A.s[i], q = B.s[j];
      let lim = MIN;
      if (adj) { const fwd = B.sec === (A.sec + 1) % ns; const pj = fwd ? A.len - p.d : p.d, qj = fwd ? q.d : B.len - q.d; if (pj < 250 && qj < 250) continue; if (pj < NEAR_J && qj < NEAR_J) lim = MIN_NEAR; }
      if (Math.hypot(p.x - q.x, p.y - q.y) < lim) { hit = true; break; }
    }
    if (hit) bad++;
  }
  // pits under a junction or finish are bad too
  for (const p of R.lines(T)) if (T.inPit(p.x, p.y)) bad += 5;
  return bad;
}
const keys = process.argv[2] ? [process.argv[2]] : R.MAP_ORDER;
for (const k of keys) {
  const def = R.MAPS[k];
  let spec = def.spec.map((s) => (typeof s === 'object' ? { ...s } : s));
  const toks = (s) => (typeof s === 'object' ? s.f || '' : s);
  const put = (spec, i, f) => { const c = [...spec]; c[i] = typeof c[i] === 'object' ? { ...c[i], f } : f; return c; };
  let best = score(def, spec), forks = (sp) => sp.reduce((n, s) => n + (toks(s).match(/[dsp]/g) || []).length, 0);
  const val = (sp, sc) => sc * 10 - forks(sp);
  let improved = true;
  while (improved && best > 0) {
    improved = false;
    for (let i = 0; i < spec.length; i++) {
      const f = toks(spec[i]); const m = [...f.matchAll(/([dsp])([<>])(\d*)/g)];
      for (let t = 0; t < m.length; t++) {
        for (const alt of [m[t][2] === '<' ? '>' : '<', 'x', 'small']) {
          const parts = m.map((x) => x[0]);
          if (alt === 'x') parts.splice(t, 1);
          else if (alt === 'small') parts[t] = m[t][1] + m[t][2] + '230';
          else parts[t] = m[t][1] + alt + m[t][3];
          const cand = put(spec, i, parts.join(''));
          const sc = score(def, cand);
          if (val(cand, sc) < val(spec, best)) { spec = cand; best = sc; improved = true; break; }
        }
        if (improved) break;
      }
      if (improved) break;
    }
  }
  console.log(k, 'bad', best, JSON.stringify(spec));
}
