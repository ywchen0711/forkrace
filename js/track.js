// 岔路狂飆 — track geometry (smoothed routes, progress along the lap, nearest-road lookup)
// and the drawn map (ground, pits, roads, markings) as a canvas.
'use strict';
(() => {
  const R = window.RACE = window.RACE || {};
  const STEP = 10;     // world units between route samples
  const CELL = 80;     // lookup grid


  function catmull(pts) {
    const out = [];
    const P = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]]];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const n = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function resample(line) {
    const out = [{ x: line[0][0], y: line[0][1], d: 0 }];
    let acc = 0, next = STEP;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const seg = Math.hypot(bx - ax, by - ay);
      while (acc + seg >= next) {
        const t = (next - acc) / seg;
        out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, d: next });
        next += STEP;
      }
      acc += seg;
    }
    const last = line[line.length - 1];
    out.push({ x: last[0], y: last[1], d: acc });
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      out[i].tx = (b.x - a.x) / l; out[i].ty = (b.y - a.y) / l;
    }
    return { s: out, len: acc };
  }

  R.buildTrack = function (def) {
    const J = def.junctions, n = J.length, ns = def.sections.length;
    const T = { def, W: def.size[0], H: def.size[1], routes: [], sections: [], open: !!def.open };
    def.sections.forEach((routes, si) => {
      const list = routes.map((rt, ri) => {
        // bend the ends so a route leaves and enters along the road it joins
        const raw = [J[si], ...rt.pts, J[(si + 1) % n]];
        const { s, len } = resample(catmull(raw));
        const r = { id: T.routes.length, sec: si, idx: ri, kind: rt.kind || 'road', w: rt.w || def.w, secret: !!rt.secret, s, len };
        for (const p of s) p.r = r;
        T.routes.push(r);
        return r;
      });
      T.sections.push(list);
    });
    T.minLen = T.sections.map((l) => Math.min(...l.filter((r) => !r.secret).map((r) => r.len)));
    T.D = new Array(ns + 1).fill(0);
    for (let i = ns - 1; i >= 0; i--) T.D[i] = T.D[i + 1] + T.minLen[i];
    T.L = T.D[0];
    // open maps: the grid lines up a little way along the first road, the finish is short of the last
    // junction so cars have room to stop (the last section is a single road)
    T.startD = 430; T.finishProg = T.L - 260;
    // progress of a sample: 0 at the start line, L at the end of the lap; forks are scaled to
    // the shortest route so rivals on different branches still compare fairly
    for (const r of T.routes) for (const p of r.s) p.prog = T.L - (T.D[r.sec + 1] + (1 - p.d / r.len) * T.minLen[r.sec]);
    // lookup grid
    T.gw = Math.ceil(T.W / CELL); T.gh = Math.ceil(T.H / CELL);
    T.grid = Array.from({ length: T.gw * T.gh }, () => []);
    for (const r of T.routes) for (const p of r.s) {
      const gx = Math.floor(p.x / CELL), gy = Math.floor(p.y / CELL);
      if (gx >= 0 && gy >= 0 && gx < T.gw && gy < T.gh) T.grid[gy * T.gw + gx].push(p);
    }
    // where a route has split off from its siblings (for barriers, gates and arrows)
    for (const sec of T.sections) {
      for (const r of sec) {
        const others = sec.filter((o) => o !== r);
        const apart = (p, k) => others.every((o) => o.s.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > (r.w + o.w) * k));
        r.splitAt = others.length ? (r.s.find((p) => p.d > 40 && apart(p, 0.62)) || r.s[Math.floor(r.s.length / 3)]).d : 60;
        const rev = [...r.s].reverse();
        r.joinAt = others.length ? (rev.find((p) => p.d < r.len - 40 && apart(p, 0.62)) || r.s[Math.floor(r.s.length * 2 / 3)]).d : r.len - 60;
      }
    }
    T.at = (r, d) => r.s[Math.max(0, Math.min(r.s.length - 1, Math.round(d / STEP)))];
    // nearest centre-line sample; skip(r) can leave routes out
    T.nearest = (x, y, maxR = 600, skip = null) => {
      const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
      let best = null, bd = Infinity;
      const rings = Math.ceil(maxR / CELL);
      for (let ring = 0; ring <= rings; ring++) {
        for (let j = gy - ring; j <= gy + ring; j++) for (let i = gx - ring; i <= gx + ring; i++) {
          if (Math.max(Math.abs(i - gx), Math.abs(j - gy)) !== ring) continue;
          if (i < 0 || j < 0 || i >= T.gw || j >= T.gh) continue;
          for (const p of T.grid[j * T.gw + i]) {
            if (skip && skip(p.r)) continue;
            const d = (p.x - x) ** 2 + (p.y - y) ** 2;
            if (d < bd) { bd = d; best = p; }
          }
        }
        if (best && Math.sqrt(bd) < ring * CELL) break;
      }
      return best ? { p: best, dist: Math.sqrt(bd) } : null;
    };
    T.inPit = (x, y) => {
      for (const pit of def.pits || []) {
        const P = pit.poly; let inside = false;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
          if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
        }
        if (inside) return pit;
      }
      return null;
    };
    // item box rows: the middle of every fork route (riskier routes get two rows), and the long single roads
    T.boxes = [];
    for (const sec of T.sections) {
      for (const r of sec) {
        const rows = sec.length > 1 ? (r.kind === 'dirt' || r.secret ? [0.38, 0.7] : [0.55]) : (r.len > 900 ? [0.5] : []);
        for (const f of rows) {
          const p = T.at(r, r.len * f), nx = -p.ty, ny = p.tx;
          for (let k = -1; k <= 1; k++) T.boxes.push({ id: T.boxes.length, x: p.x + nx * k * r.w * 0.3, y: p.y + ny * k * r.w * 0.3, r: r.id });
        }
      }
    }
    return T;
  };

  // ------------------------------------------------------------------ drawing
  // the map is drawn at half size and shown at 2x, so the ground reads as chunky pixels
  const HALF = 0.5;
  function hardAlpha(cv) {
    const c = cv.getContext('2d'), im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 110 ? 255 : 0;
    c.putImageData(im, 0, 0);
    return cv;
  }
  function layer(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function strokeRoute(c, r, width, color) {
    c.strokeStyle = color; c.lineWidth = width * HALF; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); r.s.forEach((p, i) => (i ? c.lineTo(p.x * HALF, p.y * HALF) : c.moveTo(p.x * HALF, p.y * HALF))); c.stroke();
  }

  R.drawTrack = function (T, opts = {}) {
    const def = T.def, P = def.pal, W = Math.round(T.W * HALF), H = Math.round(T.H * HALF);
    const cv = layer(W, H), c = cv.getContext('2d');
    const rnd = R.rng(7);
    // ground: low-frequency patches of the palette, dithered
    const B = 4;
    const cellN = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const s = (t) => t * t * (3 - 2 * t);
      const a = cellN(xi, yi), b = cellN(xi + 1, yi), cc = cellN(xi, yi + 1), d = cellN(xi + 1, yi + 1);
      return a + (b - a) * s(xf) + (cc - a) * s(yf) + (a - b - cc + d) * s(xf) * s(yf);
    };
    for (let y = 0; y < H; y += B) for (let x = 0; x < W; x += B) {
      const v = noise(x / 90, y / 90) * 0.7 + noise(x / 23, y / 23) * 0.3 + (rnd() - 0.5) * 0.18;
      c.fillStyle = P.ground[Math.max(0, Math.min(3, Math.floor(v * 4)))];
      c.fillRect(x, y, B, B);
    }
    if (P.grid) { // harbor paving
      c.fillStyle = P.grid;
      for (let x = 0; x < W; x += 48) c.fillRect(x, 0, 2, H);
      for (let y = 0; y < H; y += 48) c.fillRect(0, y, W, 2);
    }
    // pits
    for (const pit of def.pits || []) {
      const L = layer(W, H), lc = L.getContext('2d');
      lc.beginPath(); pit.poly.forEach(([x, y], i) => (i ? lc.lineTo(x * HALF, y * HALF) : lc.moveTo(x * HALF, y * HALF))); lc.closePath();
      lc.lineWidth = 14; lc.strokeStyle = P.pitEdge; lc.lineJoin = 'round'; lc.stroke();
      lc.fillStyle = P.pit; lc.fill();
      hardAlpha(L); c.drawImage(L, 0, 0);
      // ripples / bubbles
      c.fillStyle = P.pitEdge;
      for (let k = 0; k < 260; k++) {
        const x = rnd() * T.W, y = rnd() * T.H;
        if (T.inPit(x, y)) c.fillRect(Math.round(x * HALF), Math.round(y * HALF), pit.kind === 'lava' ? 3 : 6, 2);
      }
    }
    // roads: edges first, then surfaces, so the forks merge cleanly
    const order = [...T.routes].sort((a, b) => (a.secret - b.secret) || ((a.kind === 'dirt') - (b.kind === 'dirt')));
    const edges = layer(W, H), ec = edges.getContext('2d');
    for (const r of order) strokeRoute(ec, r, r.w + 18, r.secret ? '#00000000' : r.kind === 'dirt' ? P.dirtEdge : P.edge);
    c.drawImage(hardAlpha(edges), 0, 0);
    const surf = layer(W, H), sc = surf.getContext('2d');
    for (const r of order) if (!r.secret) strokeRoute(sc, r, r.w, r.kind === 'dirt' ? P.dirt : P.road);
    c.drawImage(hardAlpha(surf), 0, 0);
    // bridges: planks where a road crosses a pit
    for (const r of T.routes) {
      if (r.secret) continue;
      for (let i = 0; i < r.s.length; i += 2) {
        const p = r.s[i];
        if (!T.inPit(p.x, p.y)) continue;
        const nx = -p.ty, ny = p.tx, hw = r.w / 2 + 8;
        c.strokeStyle = (i / 2) % 2 ? '#7a5030' : '#8e6038'; c.lineWidth = 10 * HALF + 1;
        c.beginPath(); c.moveTo((p.x - nx * hw) * HALF, (p.y - ny * hw) * HALF); c.lineTo((p.x + nx * hw) * HALF, (p.y + ny * hw) * HALF); c.stroke();
        c.fillStyle = '#3a2614';
        c.fillRect(Math.round((p.x - nx * hw) * HALF) - 2, Math.round((p.y - ny * hw) * HALF) - 2, 4, 4);
        c.fillRect(Math.round((p.x + nx * hw) * HALF) - 2, Math.round((p.y + ny * hw) * HALF) - 2, 4, 4);
      }
    }
    // texture on dirt
    for (const r of T.routes) {
      if (r.kind !== 'dirt' || r.secret) continue;
      for (const p of r.s) {
        if (rnd() < 0.7 || T.inPit(p.x, p.y)) continue;
        const o = (rnd() - 0.5) * r.w * 0.8;
        c.fillStyle = P.dirtEdge; c.fillRect(Math.round((p.x - p.ty * o) * HALF), Math.round((p.y + p.tx * o) * HALF), 3, 2);
      }
    }
    // dashed centre lines on the paved roads, curbs at the edges
    for (const r of T.routes) {
      if (r.kind !== 'road' || r.secret) continue;
      for (let i = 0; i < r.s.length; i++) {
        const p = r.s[i];
        if (Math.floor(p.d / 40) % 2 === 0 && p.d > 30 && p.d < r.len - 30) { c.fillStyle = P.line; c.fillRect(Math.round(p.x * HALF) - 1, Math.round(p.y * HALF) - 1, 3, 3); }
        if (i % 2 === 0) {
          const nx = -p.ty, ny = p.tx, hw = r.w / 2 + 4;
          c.fillStyle = P.curb[Math.floor(p.d / 30) % 2];
          for (const sgn of [-1, 1]) c.fillRect(Math.round((p.x + nx * hw * sgn) * HALF) - 2, Math.round((p.y + ny * hw * sgn) * HALF) - 2, 4, 4);
        }
      }
    }
    // secret routes: an overgrown / blocked-off trail, drawn faintly
    for (const r of T.routes) {
      if (!r.secret) continue;
      for (const p of r.s) {
        if (rnd() < 0.45) continue;
        const o = (rnd() - 0.5) * r.w;
        c.fillStyle = T.inPit(p.x, p.y) ? '#6a4a2a' : P.dirtEdge;
        c.fillRect(Math.round((p.x - p.ty * o) * HALF), Math.round((p.y + p.tx * o) * HALF), 4, 3);
      }
    }
    // fork arrows on each branch, right after it splits off
    for (const sec of T.sections) {
      if (sec.length < 2) continue;
      for (const r of sec) {
        if (r.secret) continue;
        for (const k of [0, 1]) {
          const p = T.at(r, Math.max(30, r.splitAt - 90 + k * 50)), ang = Math.atan2(p.ty, p.tx);
          c.save(); c.translate(p.x * HALF, p.y * HALF); c.rotate(ang);
          c.fillStyle = '#ffd84a';
          c.beginPath(); c.moveTo(10, 0); c.lineTo(-6, -12); c.lineTo(-2, 0); c.lineTo(-6, 12); c.closePath(); c.fill();
          c.restore();
        }
      }
    }
    // start / finish chequers
    for (const s0 of R.lines(T)) {
      const nx = -s0.ty, ny = s0.tx, w0 = s0.r.w;
      for (let row = 0; row < 3; row++) for (let k = -6; k < 6; k++) {
        c.fillStyle = (k + row) % 2 ? '#111' : '#f4f4f4';
        const ox = s0.x + nx * (k + 0.5) * w0 / 12 + s0.tx * (row - 1) * 11, oy = s0.y + ny * (k + 0.5) * w0 / 12 + s0.ty * (row - 1) * 11;
        c.fillRect(Math.round(ox * HALF) - 3, Math.round(oy * HALF) - 3, 6, 6);
      }
    }
    return cv;
  };

  // where the chequered lines go: the start/finish of a loop, or the start and the finish of an open map
  R.lines = function (T) {
    if (!T.open) return [T.routes[0].s[0]];
    const last = T.sections[T.sections.length - 1][0];
    return [T.at(T.routes[0], T.startD), T.at(last, last.len - 260)];
  };

  // little overview for the corner of the screen
  R.drawMinimap = function (T, w) {
    const k = w / T.W, h = Math.round(T.H * k), cv = layer(w, h), c = cv.getContext('2d');
    c.fillStyle = 'rgba(10,12,20,0.55)'; c.fillRect(0, 0, w, h);
    for (const pit of T.def.pits || []) {
      c.fillStyle = pit.kind === 'lava' ? 'rgba(232,80,28,0.55)' : 'rgba(47,111,168,0.55)';
      c.beginPath(); pit.poly.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k))); c.closePath(); c.fill();
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const r of T.routes) {
      c.strokeStyle = r.secret ? 'rgba(255,216,74,0.35)' : r.kind === 'dirt' ? '#c8a070' : '#e8e8f0';
      c.lineWidth = r.secret ? 2 : 4; c.setLineDash(r.secret ? [3, 4] : []);
      c.beginPath(); r.s.forEach((p, i) => (i ? c.lineTo(p.x * k, p.y * k) : c.moveTo(p.x * k, p.y * k))); c.stroke();
    }
    c.setLineDash([]);
    // start and finish flags
    R.lines(T).forEach((p, i) => {
      c.fillStyle = '#000'; c.fillRect(p.x * k - 6, p.y * k - 6, 12, 12);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { c.fillStyle = (a + b) % 2 ? '#111' : (T.open && i === 0 ? '#7aff8a' : '#fff'); c.fillRect(p.x * k - 5 + a * 3.4, p.y * k - 5 + b * 3.4, 3.4, 3.4); }
    });
    return { cv, k, h };
  };
})();
