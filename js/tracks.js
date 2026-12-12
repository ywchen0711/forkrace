// 岔路狂飆 — the maps. A map is a chain of junctions; between two junctions a section has one or
// more routes (the forks). Loop maps close the chain and are raced for laps; open maps (open: true)
// run once from the first junction to the last.
// Sections are written as fork specs and expanded by gen():
//   ''      one road (with a gentle bend)
//   'd<'    plus a dirt detour on the left of the travel direction ('>' = right), 'd<420' sets the offset
//   'p>'    plus a paved alternative, 's<' plus a secret route (only open while the 捷徑 event runs)
//   { pts: [[x, y], ...], f: 'd<' }   the main road bends through pts; f adds forks as above
// pits: water or lava; driving into one off the road sends you back to the track.
'use strict';
(() => {
  const R = window.RACE = window.RACE || {};
  // seeded random, so every player builds the same map, boxes and decor
  R.rng = function (seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  };

  function gen(J, spec, open, seed) {
    const rnd = R.rng(seed), ns = open ? J.length - 1 : J.length, out = [];
    for (let i = 0; i < ns; i++) {
      const a = J[i], b = J[(i + 1) % J.length];
      const it = typeof spec[i] === 'object' ? spec[i] : { f: spec[i] || '' };
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = dy / L, ny = -dx / L;
      const at = (t, o) => [Math.round(a[0] + dx * t + nx * o), Math.round(a[1] + dy * t + ny * o)];
      const wig = (rnd() - 0.5) * 2 * Math.min(110, L * 0.07);
      const routes = [{ pts: it.pts || (L > 500 ? [at(0.5, wig)] : []) }];
      for (const m of (it.f || '').matchAll(/([dsp])([<>])(\d*)/g)) {
        const side = m[2] === '<' ? 1 : -1, off = (+m[3] || (m[1] === 's' ? 400 : 310)) * side;
        const pts = L > 1500 ? [at(0.22, off * 0.85), at(0.5, off), at(0.78, off * 0.85)] : [at(0.27, off), at(0.73, off)];
        routes.push(m[1] === 'd' ? { pts, kind: 'dirt', w: 100 } : m[1] === 'p' ? { pts, w: 112 } : { pts, secret: true, w: 110 });
      }
      out.push(routes);
    }
    return out;
  }
  R.genSections = gen;
  const map = (m) => { m.sections = gen(m.junctions, m.spec, m.open, m.seed || 7); return m; };

  const PAL = {
    forest: { ground: ['#4f8a3c', '#47803a', '#5a9644', '#3f7434'], road: '#55555e', edge: '#2c2c33', line: '#e8e0c0', dirt: '#9a7448', dirtEdge: '#6e5032', pit: '#2f6fa8', pitEdge: '#8fc8e8', curb: ['#d8d0c0', '#c83a30'] },
    harbor: { ground: ['#2d3140', '#292c3a', '#333847', '#262a36'], road: '#24252e', edge: '#36e0ff', line: '#ffd84a', dirt: '#3e3b48', dirtEdge: '#ff4fa8', pit: '#10284a', pitEdge: '#2a5a8a', curb: ['#36e0ff', '#ff4fa8'], grid: '#3a3f52' },
    desert: { ground: ['#d9b46e', '#d2ab64', '#e0bd78', '#c9a05a'], road: '#6b5a4c', edge: '#3a2e26', line: '#f0e0b0', dirt: '#b8894e', dirtEdge: '#8a6236', pit: '#e8501c', pitEdge: '#ffb040', curb: ['#f0e0b0', '#c83a30'] },
  };
  const THEME = {
    forest: {
      music: 'm_forest', pal: PAL.forest, theme: 'forest',
      decor: { kinds: [['pine', 45], ['oak', 25], ['bush', 15], ['rock', 8], ['mushroom', 7]] },
      events: [['rockfall', 3], ['closure', 3], ['animals', 3], ['itemrain', 2], ['fog', 2], ['tailwind', 2], ['secret', 3], ['oilspill', 2]],
      animal: 'deer', closer: 'log', rock: 'boulder',
    },
    harbor: {
      music: 'm_harbor', pal: PAL.harbor, theme: 'harbor', night: true,
      decor: { kinds: [['roof_a', 22], ['roof_b', 22], ['crates', 18], ['lamp', 18], ['container', 12], ['cone', 8]] },
      events: [['rockfall', 2], ['closure', 3], ['animals', 3], ['itemrain', 2], ['rain', 3], ['tailwind', 2], ['secret', 3], ['oilspill', 2]],
      animal: 'crab', closer: 'barrier', rock: 'container',
    },
    desert: {
      music: 'm_desert', pal: PAL.desert, theme: 'desert',
      decor: { kinds: [['cactus', 30], ['deadtree', 16], ['rock', 18], ['skull', 10], ['lavarock', 14], ['tumbleweed', 12]] },
      events: [['rockfall', 2], ['closure', 2], ['animals', 2], ['itemrain', 2], ['sandstorm', 3], ['tornado', 3], ['lava', 3], ['secret', 3], ['quake', 2]],
      animal: 'camel', closer: 'barrier', rock: 'lavarock',
    },
  };
  const theme = (k, m) => map({ ...THEME[k], ...m, decor: { ...THEME[k].decor, n: m.decorN } });

  R.MAPS = {
    // ---------------------------------------------------------------- loops
    forest: theme('forest', {
      name: '松林峽谷', en: 'Pine Canyon', kindName: '環狀', size: [4000, 3000], w: 130, decorN: 620, seed: 11,
      // along the bottom, up the right, then a hairpin dives into the middle and climbs back out
      junctions: [[800, 2600], [1800, 2650], [2900, 2500], [3550, 1900], [3450, 900], [2850, 450], [2250, 1550], [1550, 500], [750, 650], [400, 1500], [450, 2250]],
      spec: ['', 'd>', 'd>', 'd>260s>600', 'd>', { pts: [[2700, 1000]], f: 'd<' }, { pts: [[1950, 1050]], f: 'd<' }, 's>', 'd>', '', ''],
      pits: [
        { kind: 'water', poly: [[1150, 1500], [1500, 1400], [1800, 1700], [1700, 2150], [1250, 2250], [1000, 1900]] },
        { kind: 'water', poly: [[1380, 2200], [1600, 2200], [1560, 3000], [1340, 3000]] },
      ],
    }),
    harbor: theme('harbor', {
      name: '霓虹港灣', en: 'Neon Harbor', kindName: '環狀', size: [4600, 3450], w: 130, decorN: 520, seed: 12,
      // city blocks: a staircase of right angles, with the sea along the bottom and right
      junctions: [[690, 690], [1725, 690], [1840, 1495], [2875, 1495], [2990, 575], [3910, 632], [3910, 1840], [2990, 2530], [1725, 2530], [805, 2415], [575, 1495]],
      spec: ['', 'd<240', 'd>', 'd<240', 'd<', 'd>s<', 'd<', 'd>s<520', 'd<', 'd>', 'd<'],
      pits: [
        { kind: 'water', poly: [[0, 3162], [4255, 3162], [4255, 0], [4600, 0], [4600, 3450], [0, 3450]] },
        { kind: 'water', poly: [[2300, 862], [2472, 862], [2530, 2242], [2358, 2242]] },
      ],
    }),
    desert: theme('desert', {
      name: '熔岩沙丘', en: 'Lava Dunes', kindName: '環狀', size: [4000, 3000], w: 130, decorN: 460, seed: 13,
      // a zigzag: east along the top, back west through the middle, east again, then home along the bottom
      junctions: [[700, 400], [2000, 350], [3400, 500], [3500, 1300], [2500, 1150], [1500, 1300], [1300, 1900], [2400, 1900], [3500, 2300], [2500, 2700], [900, 2600], [400, 1600]],
      spec: ['', 'd<', 'd<260s<600', 'd<', 'd>', '', '', '', 's<', 'd>', 'd<', 's>'],
      pits: [
        { kind: 'lava', poly: [[700, 1000], [1050, 950], [1150, 1300], [1000, 1700], [700, 1650], [620, 1300]] },
        { kind: 'lava', poly: [[1950, 950], [2100, 950], [2150, 2150], [2000, 2150]] },
      ],
    }),
    // ---------------------------------------------------------------- A to B
    forest_run: theme('forest', {
      name: '林道長征', en: 'Forest Trek', kindName: 'A→B', open: true, size: [6000, 4400], w: 130, decorN: 1100, seed: 21,
      // snakes up the hillside row by row; the finish is at the top
      junctions: [[500, 3900], [1700, 3950], [2900, 3850], [4100, 3950], [5300, 3850],
        [5300, 2800], [4100, 2750], [2900, 2850], [1700, 2750], [700, 2800],
        [700, 1700], [1900, 1650], [3100, 1750], [4300, 1650], [5300, 1700],
        [5300, 600], [4100, 650], [2900, 550], [1700, 650], [600, 600]],
      spec: ['', 'd<', 'd>', 'p<', { pts: [[5750, 3600], [5800, 3330], [5750, 3050]] },
        'd>', 's<', 'd>', 'p<', { pts: [[250, 2550], [200, 2250], [250, 1950]] },
        'd<', 'p>', 'd<s>', 'd>', { pts: [[5750, 1450], [5800, 1150], [5750, 850]] },
        'd<', 'd>', 's<', ''],
      pits: [
        { kind: 'water', poly: [[2350, 0], [2550, 0], [2600, 1300], [2500, 2300], [2700, 3300], [2650, 4400], [2450, 4400], [2500, 3300], [2300, 2300], [2400, 1300]] },
        { kind: 'water', poly: [[3700, 2100], [4200, 2050], [4500, 2300], [4200, 2450], [3750, 2400]] },
      ],
    }),
    harbor_run: theme('harbor', {
      name: '港灣夜奔', en: 'Harbor Dash', kindName: 'A→B', open: true, size: [7800, 5720], w: 130, decorN: 1300, seed: 22,
      // from the docks in the south-west, a long zigzag through the city to the north-east pier
      junctions: [[650, 5070], [1950, 5070], [2080, 3900], [910, 3770], [780, 2600], [2080, 2470], [3380, 2600], [3510, 3900], [3640, 5070],
        [4940, 5135], [6240, 4940], [6890, 3900], [5850, 3250], [4810, 2600], [4810, 1430], [5980, 780], [7150, 650]],
      spec: ['d>', 'd>', 'd<', 'd<', 'd<s>', 'p>', 'd<', 'd>', 'd<s>', 'd>', 'd<', 'd>', 'p<', 'd>', 'd<', ''],
      pits: [
        { kind: 'water', poly: [[0, 5525], [7800, 5525], [7800, 5720], [0, 5720]] },
        { kind: 'water', poly: [[2665, 3250], [2925, 3185], [2990, 5525], [2730, 5525]] },
        { kind: 'water', poly: [[5590, 0], [7800, 0], [7800, 390], [5590, 390]] },
        { kind: 'water', poly: [[5330, 1950], [5850, 1690], [6500, 1950], [6370, 2600], [5720, 2730]] },
      ],
    }),
    desert_run: theme('desert', {
      name: '火山長征', en: 'Volcano Run', kindName: 'A→B', open: true, size: [6000, 4400], w: 130, decorN: 800, seed: 23,
      // a spiral in towards the volcano: round the outside, then tighter and tighter to the crater
      junctions: [[700, 3900], [2200, 4000], [3800, 3900], [5300, 3700], [5500, 2400], [5300, 1000], [4000, 500], [2400, 500], [1000, 700],
        [600, 1900], [900, 3000], [2200, 3100], [3600, 3000], [4500, 2400], [4300, 1500], [3200, 1350], [2000, 1500], [1700, 2200], [2800, 2250]],
      spec: ['d>', 'd>s<', 'd<', 'd>', 'd<s>', 'd>', 'd>', 'd>260s>600', 'd<', 'd>', 'd>', 'd<', 'd>', 'd<', 'd>', 'd<', '', ''],
      pits: [
        { kind: 'lava', poly: [[2950, 1850], [3400, 1800], [3700, 2050], [3450, 2350], [3050, 2350]] },
        { kind: 'lava', poly: [[3650, 1950], [6000, 1700], [6000, 1860], [3650, 2160]] },
        { kind: 'lava', poly: [[1500, 0], [1650, 0], [1700, 1150], [1550, 1150]] },
      ],
    }),
  };
  R.MAP_ORDER = ['forest', 'harbor', 'desert', 'forest_run', 'harbor_run', 'desert_run'];
})();
