// 岔路狂飆 — the race: driving, computer drivers, items, random events, network sync, HUD.
// Authority: the host (or the only player in solo) runs the computer cars, rockets, hazards,
// item boxes and events. Every player drives their own car and reports it ~15 times a second.
'use strict';
(() => {
  const R = window.RACE;
  const W = 1280, H = 720;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pickW = (list) => { const t = list.reduce((s, x) => s + x[1], 0); let v = Math.random() * t; for (const x of list) { v -= x[1]; if (v <= 0) return x[0]; } return list[0][0]; };

  R.COLORS = [0xff4a4a, 0x3aa0ff, 0xffd23a, 0x4ad06a, 0xff8a2a, 0xb05aff, 0x2ae0d0, 0xff6ab4, 0xf4f4f4, 0x9a6a40, 0xa8ff3a, 0x6a6aff];
  R.CARS = ['rally', 'buggy', 'truck', 'formula'];
  // nose: the art of some cars faces down, so turn them round
  R.CAR_INFO = {
    rally: { name: '拉力車', desc: '平均，什麼路都能跑', maxv: 560, acc: 520, steer: 2.9, grip: 8, dirt: 0.93, off: 0.5, mass: 1, nose: Math.PI },
    buggy: { name: '沙灘車', desc: '泥土路和草地不減速', maxv: 535, acc: 560, steer: 3.0, grip: 7, dirt: 1.0, off: 0.66, mass: 0.9 },
    truck: { name: '小貨卡', desc: '重，撞人不怕被撞開', maxv: 545, acc: 470, steer: 2.6, grip: 8.5, dirt: 0.95, off: 0.55, mass: 1.6, nose: Math.PI },
    formula: { name: '方程式', desc: '柏油路最快，怕泥土', maxv: 600, acc: 540, steer: 3.1, grip: 9, dirt: 0.82, off: 0.42, mass: 0.85 },
  };
  R.ITEMS = {
    turbo: '渦輪', oil: '油桶', rocket: '追蹤火箭', shield: '泡泡護盾', smoke: '煙霧彈', magnet: '磁鐵', spring: '彈簧', spikes: '釘刺',
  };
  R.AI_NAMES = ['阿飆', '小火花', '老墨', '車神阿德', '咕咕', '跑跑', '鐵牛', '閃電妹', '大胖', '小月', '黑輪', '波波', '阿砲', '豆花'];
  const EV_TEXT = {
    rockfall: '落石！小心前方山路', quake: '地震！石頭滾下來了', itemrain: '道具雨！快去撿', fog: '濃霧來襲！', rain: '暴雨！路面變滑',
    sandstorm: '沙塵暴！被風吹偏了', tailwind: '順風！全員加速', secret: '秘密捷徑開放！看小地圖的虛線', oilspill: '油罐車翻倒！路上有油',
    lava: '火山噴發！熔岩落下', tornado: '龍捲風！別被捲進去',
    closure_log: '大樹倒下，封住一條岔路！', closure_barrier: '施工封路！換條岔路走',
    animals_deer: '鹿群過馬路！', animals_crab: '螃蟹大軍橫行！', animals_camel: '駱駝商隊經過！',
  };

  class Race extends Phaser.Scene {
    constructor() { super('Race'); }

    init(data) {
      this.D = data;
      this.role = data.role;                        // solo | host | client | attract
      this.auth = this.role !== 'client';
      this.def = R.MAPS[data.mapKey];
      this.T = R.buildTrack(this.def);
      this.open = !!this.def.open;               // A-to-B map: one run to the finish line
      this.laps = this.open ? 1 : data.laps || 3;
    }

    create() {
      const T = this.T, def = this.def;
      this.t = -99; this.started = false; this.ended = false;
      this.events_ = []; this.closed = new Set(); this.openSecret = new Set();
      this.hz = new Map(); this.rockets = new Map(); this.extraBoxes = new Map();
      this.nextId = 1; this.nextEvent = 12 + rnd(0, 4); this.lastEv = null; this.evCount = 0;
      this.mods = { fog: 0, grip: 1, speed: 1, wind: null };
      this.sendT = 0; this.finOrder = [];
      // world camera + HUD camera (the HUD must not zoom)
      this.hudObjs = []; this.worldObjs = [];
      const key = 'trk_' + this.D.mapKey;
      if (!this.textures.exists(key)) this.textures.addCanvas(key, R.drawTrack(T));
      this.wo(this.add.image(0, 0, key).setOrigin(0).setScale(2).setDepth(0));
      this.cameras.main.setBounds(0, 0, T.W, T.H).setBackgroundColor(def.pal.ground[0]);
      this.buildDecor();
      this.buildSecretOverlays();
      this.buildBoxes();
      this.buildCars();
      this.buildHud();
      this.hudCam = this.cameras.add(0, 0, W, H).setName('hud');
      this.hudCam.ignore(this.worldObjs);
      this.cameras.main.ignore(this.hudObjs);
      const me = this.me();
      this.cameras.main.setZoom(this.role === 'attract' ? 1.25 : 1.55);
      this.cameras.main.startFollow((me || this.cars[0]).spr, true, 0.14, 0.14);
      if (R.Mode7.supported(this)) R.Mode7.install(this);
      this.setupInput();
      this.music(def.music);
      if (this.role === 'attract') { this.beginCountdown(0); this.t = 0; this.started = true; }
      else if (this.role === 'solo') this.beginCountdown(3.2);
      else if (this.role === 'host') {
        // wait for everyone to load (or a few seconds), then start the countdown together
        this.waiting = new Set(this.cars.filter((c) => c.pid && !c.isMe).map((c) => c.pid));
        this.time.delayedCall(6000, () => this.hostGo());
        if (!this.waiting.size) this.hostGo();
      } else R.net.send({ t: 'ready' });
      if (this.role !== 'attract') this.banner(this.open ? `${def.name}・衝向終點！` : `${def.name}・${this.laps} 圈`, 2.5);
      R.net.race = (m, from) => this.onNet(m, from);
      this.events.once('shutdown', () => { R.net.race = null; if (this.engine) this.engine.stop(); });
    }
    wo(o) { this.worldObjs.push(o); if (this.hudCam) this.hudCam.ignore(o); if (this.m7) R.Mode7.add(this, o); return o; }
    ho(o) { this.hudObjs.push(o); this.cameras.main.ignore(o); if (this.m7) this.m7.view.ignore(o); return o; }
    me() { return this.cars.find((c) => c.isMe); }
    hostGo() {
      if (this.goSent) return; this.goSent = true;
      R.net.bcast({ t: 'go' });
      this.beginCountdown(3.2);
    }
    beginCountdown(sec) {
      this.t = -sec;
      if (sec <= 0) return;
      for (let i = 3; i >= 1; i--) this.time.delayedCall((sec - i) * 1000, () => { this.big(String(i), '#ffe070'); this.sfx('countdown'); });
      this.time.delayedCall(sec * 1000, () => { this.big('出發！', '#7aff8a'); this.sfx('go'); });
    }

    // ------------------------------------------------------------------ world
    buildDecor() {
      const T = this.T, def = this.def, rng = R.rng(1234 + this.D.mapKey.length);
      const placed = [];
      const ok = (x, y, rad) => {
        if (x < 20 || y < 20 || x > T.W - 20 || y > T.H - 20 || T.inPit(x, y)) return false;
        const n = T.nearest(x, y, 300);
        if (n && n.dist < n.p.r.w / 2 + rad + 26) return false;
        return placed.every((p) => Math.hypot(p[0] - x, p[1] - y) > p[2] + rad);
      };
      const kinds = def.decor.kinds;
      const pick = () => { const t = kinds.reduce((s, k) => s + k[1], 0); let v = rng() * t; for (const k of kinds) { v -= k[1]; if (v <= 0) return k[0]; } return kinds[0][0]; };
      for (let i = 0, tries = 0; i < def.decor.n && tries < def.decor.n * 8; tries++) {
        const k = pick(), tex = this.textures.get(k).getSourceImage(), rad = Math.max(tex.width, tex.height) * 0.42;
        let x, y;
        if (rng() < 0.7) { // line the roads
          const r = T.routes[Math.floor(rng() * T.routes.length)], p = r.s[Math.floor(rng() * r.s.length)];
          const side = rng() < 0.5 ? -1 : 1, off = r.w / 2 + rad + 30 + rng() * 200;
          x = p.x - p.ty * off * side; y = p.y + p.tx * off * side;
        } else { x = rng() * T.W; y = rng() * T.H; }
        if (!ok(x, y, rad)) continue;
        placed.push([x, y, rad]); i++;
        const im = this.wo(this.add.image(Math.round(x), Math.round(y), k).setDepth(6 + y / 10000));
        im.m7scale = 1.5;
        if (k === 'lamp') this.glowAt(x + 2, y - 8, 0xffd890, 0.28, 0.9, 44);
        if (k === 'roof_b') this.glowAt(x + 16, y - 16, 0xff4fd8, 0.18, 0.7, 70);
      }
      if (def.night) { // dim the whole harbour a little; lamps and neon glow through
        this.wo(this.add.rectangle(0, 0, T.W, T.H, 0x080a24, 0.28).setOrigin(0).setDepth(5));
      }
    }
    glowAt(x, y, color, a, sc = 1, lift = 0) {
      const g = this.wo(this.add.image(x, y, 'glow').setTint(color).setBlendMode('ADD').setAlpha(a).setScale(sc).setDepth(7));
      g.lift = lift; g.m7z = 1;
      this.tweens.add({ targets: g, alpha: a * 0.6, duration: 900 + Math.random() * 900, yoyo: true, repeat: -1 });
      return g;
    }
    buildSecretOverlays() {
      // a secret route is fenced off at its mouth; while the 捷徑 event runs the gate opens and the path shows up
      this.secretViz = new Map();
      for (const r of this.T.routes) {
        if (!r.secret) continue;
        const g = this.wo(this.add.graphics().setDepth(1).setVisible(false));
        g.lineStyle(r.w, Phaser.Display.Color.HexStringToColor(this.def.pal.dirt).color, 0.95);
        g.beginPath(); r.s.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.strokePath();
        g.lineStyle(4, 0xffd84a, 0.9);
        for (let i = 0; i < r.s.length - 4; i += 9) { const p = r.s[i], q = r.s[i + 3]; g.lineBetween(p.x, p.y, q.x, q.y); }
        const gate = this.barrierViz(r, r.splitAt, 'barrier', 0xffd84a);
        this.secretViz.set(r.id, { g, gate });
      }
    }
    barrierViz(r, d, tex, tint) {
      const p = this.T.at(r, d), ang = Math.atan2(p.ty, p.tx) + Math.PI / 2;
      const n = Math.max(2, Math.round(r.w / 58)), objs = [];
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * (r.w / n);
        const s = this.wo(this.add.image(p.x - p.ty * o, p.y + p.tx * o, tex).setRotation(ang).setDepth(9).setScale(tex === 'log' ? 1.2 : 1));
        if (tint) s.setTint(tint);
        s.m7 = 'plane';
        objs.push(s);
      }
      return objs;
    }
    barrierCircles(r, d) {
      const p = this.T.at(r, d), out = [];
      for (let k = -3; k <= 3; k++) { const o = k * r.w / 7; out.push({ x: p.x - p.ty * o, y: p.y + p.tx * o, r: r.w / 14 + 6, wall: true }); }
      return out;
    }
    buildBoxes() {
      this.boxes = this.T.boxes.map((b) => ({ ...b, active: true, back: 0, spr: this.boxSprite(b.x, b.y) }));
    }
    boxSprite(x, y) {
      const s = this.wo(this.add.image(x, y, 'item_box').setDepth(3));
      s.lift = 10; s.m7scale = 1.2;
      this.tweens.add({ targets: s, scale: 1.15, duration: 500 + Math.random() * 200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      return s;
    }
    buildCars() {
      const T = this.T, r0 = this.open ? T.sections[0][0] : T.sections[T.sections.length - 1][0];
      const front = this.open ? T.startD - 30 : r0.len - 70;
      this.cars = this.D.roster.map((p, i) => {
        // grid: three across, rows behind the line
        const row = Math.floor(i / 3), col = i % 3;
        const s = T.at(r0, front - row * 62 - col * 12), nx = -s.ty, ny = s.tx;
        const off = (col - 1) * r0.w * 0.28;
        const c = {
          idx: i, name: p.name, color: p.color, model: p.car, st: R.CAR_INFO[p.car], pid: p.pid || null,
          isMe: i === this.D.myIdx, human: !!p.pid,
          x: s.x + nx * off, y: s.y + ny * off, a: Math.atan2(s.ty, s.tx), vx: 0, vy: 0,
          lap: this.open ? 1 : 0, prog: s.prog, half: true, fin: null, item: null, roll: 0,
          boost: 0, shield: 0, air: 0, spin: 0, spinDir: 1, blind: 0, magnet: 0, cd: {}, off: 0, stuck: 0,
          skill: p.pid ? 1 : rnd(0.9, 0.985), think: 0, hold: 0,
        };
        c.owned = this.role === 'attract' || (this.auth ? !p.pid || c.isMe : c.isMe);
        c.ai = !p.pid;
        c.tx = c.x; c.ty = c.y; c.ta = c.a;
        c.shadow = this.wo(this.add.ellipse(c.x, c.y + 4, 30, 40, 0x000000, 0.35).setDepth(9));
        c.spr = this.wo(this.add.image(c.x, c.y, 'car_' + p.car).setTint(p.color).setDepth(10));
        c.bubble = this.wo(this.add.image(c.x, c.y, 'it_shield').setScale(1.9).setAlpha(0).setDepth(11).setBlendMode('ADD'));
        if (c.human && !(this.role === 'attract')) {
          c.tag = this.wo(this.add.text(c.x, c.y - 34, c.isMe ? '▼ 你' : p.name, { fontFamily: R.FONT, fontSize: 13, color: '#fff', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30));
          c.tag.setColor('#' + p.color.toString(16).padStart(6, '0'));
        }
        return c;
      });
    }

    // ------------------------------------------------------------------ input
    setupInput() {
      // no key capture: the menus' text boxes (names, room codes) must still get every letter
      this.input.keyboard.disableGlobalCapture();
      this.keys = this.input.keyboard.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,X,SHIFT,R,Z', false);
      // the scene (and its keyboard plugin) is reused between the menu demo and real races: set it every time
      this.input.keyboard.enabled = this.role !== 'attract';
      this.input.keyboard.resetKeys();
      this.input.keyboard.on('keydown-SPACE', () => this.useItem(this.me()));
      this.input.keyboard.on('keydown-X', () => this.useItem(this.me()));
      this.input.keyboard.on('keydown-SHIFT', () => this.useItem(this.me()));
      this.input.keyboard.on('keydown-R', () => { const m = this.me(); if (m && this.t > 0 && !m.fin) this.respawn(m); });
      this.touch = R.isTouch && this.role !== 'attract';
      if (this.touch) {
        this.input.addPointer(3);
        const btn = (x, y, r, label, size) => {
          const c = this.ho(this.add.circle(x, y, r, 0xffffff, 0.14).setStrokeStyle(3, 0xffffff, 0.45).setDepth(200));
          const t = this.ho(this.add.text(x, y, label, { fontFamily: R.FONT, fontSize: size, color: '#fff' }).setOrigin(0.5).setAlpha(0.85).setDepth(201));
          return { x, y, r, c, t };
        };
        this.tb = { left: btn(110, 600, 72, '◀', 44), right: btn(270, 600, 72, '▶', 44), item: btn(1160, 590, 70, '道具', 26), brake: btn(1010, 640, 54, '煞車', 22) };
      }
    }
    readInput() {
      const k = this.keys, inp = { steer: 0, gas: false, brake: false };
      if (k.LEFT.isDown || k.A.isDown) inp.steer -= 1;
      if (k.RIGHT.isDown || k.D.isDown) inp.steer += 1;
      inp.gas = k.UP.isDown || k.W.isDown;
      inp.brake = k.DOWN.isDown || k.S.isDown;
      if (this.touch) {
        inp.gas = true;  // on a phone the car accelerates by itself
        const hit = { left: false, right: false, item: false, brake: false };
        for (const p of this.input.manager.pointers) {
          if (!p.isDown) continue;
          for (const [n, b] of Object.entries(this.tb)) if (Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.25) hit[n] = true;
        }
        if (hit.left) inp.steer -= 1;
        if (hit.right) inp.steer += 1;
        if (hit.brake) { inp.brake = true; inp.gas = false; }
        if (hit.item && !this.itemDown) this.useItem(this.me());
        this.itemDown = hit.item;
        for (const [n, b] of Object.entries(this.tb)) b.c.setFillStyle(0xffffff, hit[n] ? 0.34 : 0.14);
      }
      return inp;
    }

    // ------------------------------------------------------------------ loop
    update(time, dtMs) {
      const dt = Math.min(dtMs, 50) / 1000;
      if (this.t > -90) this.t += dt;
      const racing = this.t > 0 && !this.ended;
      this.obst = this.collectObstacles();
      for (const c of this.cars) {
        if (c.owned) {
          let inp = { steer: 0, gas: false, brake: false };
          if (racing) inp = c.ai || c.fin ? this.aiDrive(c, dt) : this.readInput();
          if (racing && this.open && c.fin) { inp.gas = false; inp.brake = Math.hypot(c.vx, c.vy) > 40; }   // past the finish: pull up
          else if (c.isMe && !this.ended) this.readInput();
          this.drive(c, inp, dt);
        } else this.follow(c, dt);
      }
      for (const c of this.cars) if (c.owned) this.collide(c, dt);
      for (const c of this.cars) if (c.owned && racing) this.track(c, dt);
      if (this.auth) this.authority(dt, racing);
      this.updateEvents(dt);
      this.render(dt);
      this.netTick(dt);
      this.updateHud(dt);
    }

    // ------------------------------------------------------------------ driving
    surface(c) {
      const n = this.T.nearest(c.x, c.y, 500, (r) => r.secret && !this.openSecret.has(r.id));
      if (!n) return { mul: c.st.off, grip: 0.7, off: true, dist: 999 };
      const r = n.p.r, on = n.dist <= r.w / 2 + 6;
      if (!on) return { mul: c.st.off, grip: 0.75, off: true, dist: n.dist - r.w / 2, n };
      if (r.kind === 'dirt' || r.secret) return { mul: c.st.dirt, grip: 0.85, off: false, n };
      return { mul: 1, grip: 1, off: false, n };
    }
    drive(c, inp, dt) {
      const st = c.st;
      for (const k of ['boost', 'shield', 'air', 'blind', 'magnet']) if (c[k] > 0) c[k] = Math.max(0, c[k] - dt);
      const sf = c.air > 0 ? { mul: 1, grip: 1, off: false } : this.surface(c);
      c.surf = sf;
      let fx = Math.cos(c.a), fy = Math.sin(c.a);
      let f = c.vx * fx + c.vy * fy, l = -c.vx * fy + c.vy * fx;
      if (c.spin > 0) {
        c.spin -= dt; c.a += 11 * dt * c.spinDir;
        f *= Math.exp(-2.2 * dt); l *= Math.exp(-2.2 * dt);
      } else {
        const turn = inp.steer * st.steer * clamp(Math.abs(f) / 170, 0, 1) * Math.sign(f || 1) * (c.air > 0 ? 0.6 : 1);
        c.a += turn * dt;
        const maxv = st.maxv * sf.mul * c.skill * this.mods.speed * (c.boost > 0 ? 1.42 : 1) * (c.rubber || 1);
        if (inp.gas) { if (f < maxv) f += st.acc * (c.boost > 0 ? 2 : 1) * dt; }
        else if (inp.brake) { f -= (f > 0 ? 1000 : 300) * dt; if (f < -maxv * 0.35) f = -maxv * 0.35; }
        else f *= Math.exp(-0.9 * dt);
        if (f > maxv) f -= (f - maxv) * Math.min(1, 2.6 * dt);
        if (c.boost > 0 && f < maxv * 0.9) f += 400 * dt;
      }
      fx = Math.cos(c.a); fy = Math.sin(c.a);
      const grip = st.grip * sf.grip * this.mods.grip;
      l *= Math.exp(-grip * dt);
      c.vx = fx * f - fy * l; c.vy = fy * f + fx * l;
      // magnet: drawn towards the car ahead
      if (c.magnet > 0) {
        const t = this.carAhead(c);
        if (t) { const dx = t.x - c.x, dy = t.y - c.y, d = Math.hypot(dx, dy) || 1; c.vx += dx / d * 700 * dt; c.vy += dy / d * 700 * dt; }
      }
      if (this.mods.wind && c.air <= 0) { c.vx += this.mods.wind[0] * dt; c.vy += this.mods.wind[1] * dt; }
      c.x = clamp(c.x + c.vx * dt, 16, this.T.W - 16);
      c.y = clamp(c.y + c.vy * dt, 16, this.T.H - 16);
      // fell in the water / lava
      if (c.air <= 0 && sf.off && this.T.inPit(c.x, c.y) && this.t > 0) {
        const pit = this.T.inPit(c.x, c.y);
        this.splash(c.x, c.y, pit.kind);
        this.respawn(c);
      }
      // way off the road for too long
      if (sf.off && sf.dist > 260 && this.t > 0) { c.off += dt; if (c.off > 2.2) this.respawn(c); } else c.off = 0;
    }
    respawn(c) {
      const n = this.T.nearest(c.x, c.y, 2000, (r) => (r.secret && !this.openSecret.has(r.id)) || this.closed.has(r.id));
      if (!n) return;
      const r = n.p.r, p = this.T.at(r, Math.max(20, n.p.d - 60));
      c.x = p.x; c.y = p.y; c.a = Math.atan2(p.ty, p.tx); c.vx = c.vy = 0; c.spin = 0; c.off = 0; c.stuck = 0;
      c.shield = Math.max(c.shield, 1.2);
      if (c.ai) { c.route = r; c.d = p.d; c.next = null; }
      this.fx(c.x, c.y, 'poof');
    }
    track(c, dt) {
      // progress / laps for cars simulated here
      const n = this.T.nearest(c.x, c.y, 900);
      if (!n) return;
      const L = this.T.L, prev = c.prog, cur = n.p.prog;
      if (this.open) {
        c.prog = cur;
        if (c.lap === 1 && cur >= this.T.finishProg && prev > this.T.finishProg - 900) { c.lap = 2; this.onLap(c); }
      } else if (prev > L * 0.75 && cur < L * 0.25 && c.half) { c.lap++; c.half = false; this.onLap(c); }
      else if (prev < L * 0.25 && cur > L * 0.75 && c.lap > 0) { c.lap--; c.half = true; }
      if (cur > L * 0.4 && cur < L * 0.6) c.half = true;
      c.prog = cur;
      // wrong way?
      if (c.isMe) {
        const along = c.vx * n.p.tx + c.vy * n.p.ty;
        c.wrong = along < -120 ? (c.wrong || 0) + dt : 0;
      }
    }
    onLap(c) {
      if (c.lap > this.laps && !c.fin) {
        c.fin = this.t;
        if (c.isMe) { this.big('完賽！', '#ffe070'); this.sfx('finish'); this.music('m_finish', false); }
        if (this.auth) this.recordFinish(c); else if (c.isMe) R.net.send({ t: 'fin', tm: c.fin, lap: c.lap });
      } else if (c.isMe && c.lap >= 2) {
        this.big(c.lap === this.laps ? '最後一圈！' : `第 ${c.lap} 圈`, '#9fe8ff');
        this.sfx('lap');
      }
    }
    total(c) { return c.fin ? 1e9 - c.fin : (c.lap - 1) * this.T.L + c.prog; }
    ranking() { return [...this.cars].sort((a, b) => this.total(b) - this.total(a)); }
    carAhead(c) {
      const me = this.total(c); let best = null, bd = Infinity;
      for (const o of this.cars) { if (o === c || o.fin) continue; const d = this.total(o) - me; if (d > 0 && d < bd) { bd = d; best = o; } }
      return best;
    }
    follow(c, dt) {
      // remote cars: ease towards the last reported state, nudged forward by their speed
      const k = Math.min(1, dt * 10);
      c.tx += (c.rvx || 0) * dt; c.ty += (c.rvy || 0) * dt;
      c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
      c.a += wrap(c.ta - c.a) * k;
      if (Math.hypot(c.tx - c.x, c.ty - c.y) > 300) { c.x = c.tx; c.y = c.ty; }
    }
    collide(c) {
      if (c.air > 0) return;
      for (const o of this.cars) {
        if (o === c || o.air > 0) continue;
        const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 26) {
          const nx = dx / d, ny = dy / d, push = (26 - d) * (o.st.mass / (c.st.mass + o.st.mass));
          c.x += nx * push; c.y += ny * push;
          const rel = (c.vx - (o.vx || 0)) * nx + (c.vy - (o.vy || 0)) * ny;
          if (rel < 0) { const j = -rel * (o.st.mass / (c.st.mass + o.st.mass)) * 1.2; c.vx += nx * j; c.vy += ny * j; }
          if (c.isMe && rel < -120) this.sfx('bump', 0.5);
        }
      }
      for (const ob of this.obst) {
        const dx = c.x - ob.x, dy = c.y - ob.y, d = Math.hypot(dx, dy), rr = ob.r + 13;
        if (d < rr && d > 0) {
          const nx = dx / d, ny = dy / d;
          c.x = ob.x + nx * rr; c.y = ob.y + ny * rr;
          const rel = c.vx * nx + c.vy * ny;
          if (rel < 0) { c.vx -= nx * rel * 1.5; c.vy -= ny * rel * 1.5; }
          if (!ob.wall && !c.cd['ob'] && Math.hypot(c.vx, c.vy) > 160) { this.hitCar(c, 0.45); c.cd['ob'] = 1; this.time.delayedCall(900, () => { delete c.cd['ob']; }); }
        }
      }
      // hazards on the road
      for (const h of this.hz.values()) {
        if (h.arm && this.t < h.arm) continue;
        if (Math.hypot(c.x - h.x, c.y - h.y) > h.r) continue;
        if (h.type === 'smoke') { c.blind = 1.2; continue; }
        if (c.cd[h.id]) continue;
        c.cd[h.id] = 1; this.time.delayedCall(1600, () => { delete c.cd[h.id]; });
        if (h.type === 'oil') { this.hitCar(c, 0.9); this.sfx('oil', 0.5, c); }
        if (h.type === 'lava') { this.hitCar(c, 0.9); c.vx *= 0.4; c.vy *= 0.4; this.fx(c.x, c.y, 'fire'); }
        if (h.type === 'spikes') {
          this.hitCar(c, 0.7); c.vx *= 0.35; c.vy *= 0.35;
          if (this.auth) this.removeHz(h.id); else { R.net.send({ t: 'hzx', id: h.id }); this.dropHz(h.id); }
        }
      }
      // tornado
      for (const ev of this.events_) {
        if (ev.type !== 'tornado' || !ev.pos) continue;
        if (Math.hypot(c.x - ev.pos[0], c.y - ev.pos[1]) < 80 && !c.cd.tor) {
          c.cd.tor = 1; this.time.delayedCall(2200, () => { delete c.cd.tor; });
          if (c.shield > 0) { c.shield = 0; continue; }
          c.spin = 1.3; c.spinDir = 1; const a = Math.random() * TAU; c.vx = Math.cos(a) * 380; c.vy = Math.sin(a) * 380;
          if (c.isMe) this.cameras.main.shake(400, 0.01);
        }
      }
      // item boxes
      if (this.t > 0 && !c.fin) for (const b of this.allBoxes()) {
        if (!b.active || Math.hypot(c.x - b.x, c.y - b.y) > 30) continue;
        b.active = false; b.spr.setVisible(false); b.back = this.t + 5; b.localT = this.t;
        if (this.auth) this.boxTaken(b); else R.net.send({ t: 'pick', id: b.id });
        if (!c.item && !c.roll) this.giveItem(c);
      }
    }
    hitCar(c, sec) {
      if (c.air > 0) return;
      if (c.shield > 0) { c.shield = 0; this.sfx('shield', 0.6, c); return; }
      c.spin = Math.max(c.spin, sec); c.spinDir = Math.random() < 0.5 ? -1 : 1;
      c.vx *= 0.45; c.vy *= 0.45;
      if (c.isMe) { this.sfx('spin', 0.7); this.cameras.main.shake(220, 0.006); }
    }

    // ------------------------------------------------------------------ items
    allBoxes() { return [...this.boxes, ...this.extraBoxes.values()]; }
    giveItem(c) {
      const rank = this.ranking().indexOf(c), f = rank / Math.max(1, this.cars.length - 1);
      const table = f < 0.34 ? [['oil', 3], ['spikes', 3], ['shield', 3], ['smoke', 2], ['spring', 1], ['turbo', 1], ['rocket', 1]]
        : f < 0.67 ? [['turbo', 3], ['rocket', 3], ['oil', 2], ['spikes', 1], ['shield', 2], ['smoke', 1], ['magnet', 1], ['spring', 2]]
          : [['turbo', 4], ['rocket', 4], ['magnet', 3], ['spring', 2], ['shield', 1]];
      const it = pickW(table);
      if (c.isMe) { c.roll = 0.9; this.time.delayedCall(900, () => { c.roll = 0; c.item = it; this.sfx('pickup', 0.6); }); this.sfx('pickup', 0.4); }
      else { c.item = it; c.hold = rnd(0.6, 3.5); }
    }
    useItem(c) {
      if (!c || !c.item || c.roll || this.t <= 0 || c.fin || c.spin > 0) return;
      const it = c.item; c.item = null;
      if (it === 'turbo') { c.boost = 1.6; this.sfx('boost', 0.7, c); this.fx(c.x, c.y, 'boost'); }
      else if (it === 'shield') { c.shield = 9; this.sfx('shield', 0.6, c); }
      else if (it === 'spring') { c.air = 1.0; c.boost = Math.max(c.boost, 0.6); this.sfx('spring', 0.7, c); }
      else if (it === 'magnet') { c.magnet = 2.4; this.sfx('boost', 0.4, c); }
      else if (this.auth) this.spawnItem(c, it);
      else R.net.send({ t: 'use', k: it, x: c.x, y: c.y, a: c.a, i: c.idx });
      if (it === 'rocket') this.sfx('rocket', 0.6, c);
    }
    spawnItem(c, k, x = c.x, y = c.y, a = c.a) {
      const fx = Math.cos(a), fy = Math.sin(a);
      if (k === 'rocket') {
        const tgt = this.carAhead(c);
        const r = { id: this.nextId++, x: x + fx * 30, y: y + fy * 30, a, tgt: tgt ? tgt.idx : -1, owner: c.idx, born: this.t };
        this.rockets.set(r.id, r);
        return;
      }
      const h = { id: this.nextId++, type: k, x: x - fx * 38, y: y - fy * 38, r: { oil: 30, spikes: 24, smoke: 95 }[k], until: this.t + ({ oil: 30, spikes: 25, smoke: 7 }[k]) };
      if (k === 'oil') this.sfx('oil', 0.5, c);
      this.addHz(h);
    }
    addHz(h) {
      if (this.auth) R.net.bcast({ t: 'hz+', h });
      if (this.hz.has(h.id)) return;
      const tex = { oil: 'oil', spikes: 'it_spikes', smoke: 'glow' }[h.type];
      h.spr = this.wo(h.type === 'lava' ? this.add.circle(h.x, h.y, h.r, 0xd8400f).setStrokeStyle(5, 0xffa030).setDepth(2) : this.add.image(h.x, h.y, tex).setDepth(h.type === 'smoke' ? 40 : 2));
      if (h.type === 'smoke') { h.spr.lift = 30; h.spr.setTint(0xb8b8c0).setScale(6).setAlpha(0.8); this.tweens.add({ targets: h.spr, scale: 7.5, duration: 1400, yoyo: true, repeat: -1 }); }
      if (h.type === 'spikes') h.spr.setScale(1.4).setRotation(Math.random() * 3);
      if (h.type === 'oil') h.spr.setScale(1.2);
      if (h.type === 'lava') {
        // a warning ring first, then the pool spreads to fill it
        h.spr.setScale(0.15);
        h.ring = this.wo(this.add.circle(h.x, h.y, h.r, 0xff3010, 0.12).setStrokeStyle(3, 0xff8030, 0.9).setDepth(2));
        this.tweens.add({ targets: h.spr, scale: 1, duration: Math.max(200, ((h.arm || this.t) - this.t) * 1000) });
        this.tweens.add({ targets: h.ring, alpha: 0.3, duration: 250, yoyo: true, repeat: 5 });
      }
      this.hz.set(h.id, h);
    }
    removeHz(id) { R.net.bcast({ t: 'hz-', id }); this.dropHz(id); }
    dropHz(id) { const h = this.hz.get(id); if (!h) return; h.spr.destroy(); if (h.ring) h.ring.destroy(); this.hz.delete(id); }
    boxTaken(b) { /* snapshot carries the box state */ }

    // ------------------------------------------------------------------ host / solo authority
    authority(dt, racing) {
      const t = this.t;
      // boxes come back
      for (const b of this.boxes) if (!b.active && t > b.back) { b.active = true; b.spr.setVisible(true); }
      for (const [id, b] of this.extraBoxes) if (t > b.until) { b.spr.destroy(); this.extraBoxes.delete(id); }
      for (const [id, h] of this.hz) if (t > h.until) this.removeHz(id);
      // rockets
      for (const [id, r] of this.rockets) {
        const tc = this.cars[r.tgt];
        if (tc && !tc.fin) { const want = Math.atan2(tc.y - r.y, tc.x - r.x); r.a += clamp(wrap(want - r.a), -3.8 * dt, 3.8 * dt); }
        r.x += Math.cos(r.a) * 860 * dt; r.y += Math.sin(r.a) * 860 * dt;
        let boom = t - r.born > 3.6 || r.x < 0 || r.y < 0 || r.x > this.T.W || r.y > this.T.H;
        for (const c of this.cars) {
          if (boom) break;
          if ((c.idx === r.owner && t - r.born < 0.7) || c.air > 0 || c.fin) continue;
          if (Math.hypot(c.x - r.x, c.y - r.y) < 26) {
            boom = true;
            if (c.owned) this.hitCar(c, 1.1); else R.net.to(c.pid, { t: 'hit', s: 1.1 });
          }
        }
        if (boom) { this.rockets.delete(id); if (r.spr) r.spr.destroy(); this.fxNet(r.x, r.y, 'boom'); }
      }
      if (!racing) return;
      // rubber band for computer cars against the best human
      const humans = this.cars.filter((c) => c.human);
      const best = humans.length ? Math.max(...humans.map((c) => this.total(c))) : null;
      for (const c of this.cars) if (c.ai) c.rubber = best == null ? 1 : clamp(1 - (this.total(c) - best) / 9000, 0.9, 1.07);
      // computer item use
      for (const c of this.cars) if (c.ai && c.item && (c.hold -= dt) <= 0) this.aiItem(c);
      // random events
      if (t > this.nextEvent) { this.nextEvent = t + rnd(11, 18); this.startEvent(); }
      // the end
      if (this.role !== 'attract') {
        const hs = humans.length ? humans : this.cars;
        const firstFin = Math.min(...this.cars.filter((c) => c.fin).map((c) => c.fin), Infinity);
        // once every person is in, give the field a few seconds to come home
        if (hs.every((c) => c.fin)) { this.allIn = this.allIn || t; if (t > this.allIn + 5) this.finishRace(); }
        else if (firstFin < Infinity && t > firstFin + 45) this.finishRace();
      } else if (this.cars.some((c) => c.lap > this.laps)) this.cars.forEach((c) => { if (c.lap > this.laps) { c.lap = 1; c.fin = null; } });
    }
    recordFinish(c) { if (!this.finOrder.includes(c.idx)) this.finOrder.push(c.idx); }
    finishRace() {
      if (this.ended) return;
      this.ended = true;
      const order = this.ranking();
      const rows = order.map((c, i) => ({ rank: i + 1, name: c.name, color: c.color, human: c.human, time: c.fin, me: false, idx: c.idx }));
      R.net.bcast({ t: 'end', rows });
      this.time.delayedCall(2500, () => this.showResults(rows));
    }
    showResults(rows) {
      rows.forEach((r) => { r.me = r.idx === this.D.myIdx; });
      R.ui.results(rows, this.role);
    }
    aiItem(c) {
      const it = c.item, ahead = this.carAhead(c);
      const behind = this.cars.some((o) => o !== c && this.total(c) - this.total(o) > 0 && this.total(c) - this.total(o) < 500);
      if ((it === 'rocket' || it === 'magnet') && !ahead) { c.hold = 1; return; }
      if ((it === 'oil' || it === 'spikes' || it === 'smoke') && !behind && c.hold > -6) { c.hold = 0.8; return; }
      this.useItem(c);
    }
    aiDrive(c, dt) {
      const T = this.T;
      const open = (r) => !this.closed.has(r.id) && (!r.secret || this.openSecret.has(r.id));
      const choose = (sec) => {
        if (this.open && sec >= T.sections.length) return null;   // the end of the road
        const list = T.sections[sec % T.sections.length].filter(open);
        if (!list.length) return T.sections[sec % T.sections.length][0];
        return pickW(list.map((r) => [r, r.secret ? 4 : r.kind === 'dirt' ? (c.model === 'buggy' ? 1.6 : c.model === 'formula' ? 0.4 : 0.9) : 1]));
      };
      if (!c.route) { const n = T.nearest(c.x, c.y, 900); c.route = n.p.r; c.d = n.p.d; }
      if (!c.next || ((c.think -= dt) < 0 && !open(c.next))) { c.next = choose(c.route.sec + 1); c.think = 0.5; }
      // my route got closed ahead of me: hop to a sibling
      if (!open(c.route) && c.d < c.route.splitAt) {
        const alt = T.sections[c.route.sec].filter(open);
        if (alt.length) { const r = alt[0]; c.route = r; c.d = Math.min(c.d, r.splitAt - 20); }
      }
      // where am I along my route
      const i0 = Math.round(c.d / 10);
      let best = i0, bd = Infinity;
      for (let i = Math.max(0, i0 - 8); i < Math.min(c.route.s.length, i0 + 18); i++) {
        const p = c.route.s[i], d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      c.d = c.route.s[best].d;
      if (Math.sqrt(bd) > 260) { const n = T.nearest(c.x, c.y, 900, (r) => !open(r)); if (n) { c.route = n.p.r; c.d = n.p.d; } }
      if (c.d > c.route.len - 12 && c.next) { c.route = c.next; c.d = 0; c.next = choose(c.route.sec + 1); }
      const sp = Math.hypot(c.vx, c.vy);
      const look = 70 + sp * 0.3;
      let p = c.d + look <= c.route.len ? T.at(c.route, c.d + look) : c.next ? T.at(c.next, c.d + look - c.route.len) : T.at(c.route, c.route.len);
      let tx = p.x + (c.lane || 0) * p.ty * -1, ty = p.y + (c.lane || 0) * p.tx;
      // steer around things in the way
      const fx = Math.cos(c.a), fy = Math.sin(c.a);
      const things = [...this.obst, ...[...this.hz.values()].filter((h) => h.type !== 'smoke' && (!h.arm || this.t > h.arm - 0.4))];
      for (const o of things) {
        const rx = o.x - c.x, ry = o.y - c.y, ahead = rx * fx + ry * fy;
        if (ahead < 0 || ahead > 200) continue;
        const lat = -rx * fy + ry * fx;
        if (Math.abs(lat) < o.r + 24) { const s = lat > 0 ? -1 : 1; tx += -fy * s * (o.r + 34); ty += fx * s * (o.r + 34); }
      }
      if ((c.think2 = (c.think2 || 0) - dt) < 0) { c.think2 = rnd(1.5, 4); c.lane = rnd(-1, 1) * p.r.w * 0.22; }
      const want = Math.atan2(ty - c.y, tx - c.x), diff = wrap(want - c.a);
      let steer = clamp(diff * 2.4, -1, 1);
      if (c.blind > 0) steer += Math.sin(this.t * 7 + c.idx) * 0.7;
      // stuck against something
      if (sp < 45 && c.spin <= 0 && !(this.open && c.fin)) { c.stuck += dt; if (c.stuck > 1.6) { this.respawn(c); } } else c.stuck = 0;
      return { steer, gas: Math.abs(diff) < 1.25 || sp < 150, brake: Math.abs(diff) > 1.25 && sp > 260 };
    }

    // ------------------------------------------------------------------ events
    startEvent() {
      const def = this.def, T = this.T;
      const list = def.events.filter(([k]) => k !== this.lastEv && !(['fog', 'rain', 'sandstorm', 'tailwind'].includes(k) && this.events_.some((e) => ['fog', 'rain', 'sandstorm', 'tailwind'].includes(e.type))));
      const type = pickW(list); this.lastEv = type;
      const ev = { t: 'ev', id: ++this.evCount, type, t0: this.t, dur: 22 };
      const forks = T.sections.map((s, i) => i).filter((i) => T.sections[i].filter((r) => !r.secret).length >= 2);
      // a spot somewhere ahead of the leading human (or anyone), so it matters
      const lead = this.ranking().find((c) => c.human) || this.ranking()[0];
      const aheadRoute = () => {
        const n = T.nearest(lead.x, lead.y, 900), sec = n ? n.p.r.sec : 0;
        let s = sec + 1 + Math.floor(Math.random() * 2);
        s = this.open ? Math.min(s, T.sections.length - 1) : s % T.sections.length;
        const rs = T.sections[s].filter((r) => !r.secret);
        return rs[Math.floor(Math.random() * rs.length)];
      };
      if (type === 'rockfall' || type === 'quake') {
        const r = aheadRoute(), pts = [];
        for (let k = 0; k < (type === 'quake' ? 9 : 7); k++) {
          const p = T.at(r, rnd(0.15, 0.85) * r.len), o = rnd(-0.38, 0.38) * r.w;
          pts.push([Math.round(p.x - p.ty * o), Math.round(p.y + p.tx * o)]);
        }
        Object.assign(ev, { pts, sprite: def.rock, route: r.id });
      } else if (type === 'closure') {
        const sec = forks[Math.floor(Math.random() * forks.length)], rs = T.sections[sec].filter((r) => !r.secret);
        Object.assign(ev, { route: rs[Math.floor(Math.random() * rs.length)].id, sprite: def.closer, dur: 26 });
      } else if (type === 'secret') {
        const ss = T.routes.filter((r) => r.secret);
        Object.assign(ev, { route: ss[Math.floor(Math.random() * ss.length)].id, dur: 30 });
      } else if (type === 'animals') {
        const r = aheadRoute();
        Object.assign(ev, { route: r.id, d: Math.round(rnd(0.3, 0.7) * r.len), n: 5, sprite: def.animal, dur: 20 });
      } else if (type === 'itemrain') {
        const boxes = [];
        for (let k = 0; k < 24; k++) {
          const r = T.routes.filter((x) => !x.secret)[Math.floor(Math.random() * T.routes.filter((x) => !x.secret).length)], p = T.at(r, rnd(0.1, 0.9) * r.len), o = rnd(-0.3, 0.3) * r.w;
          boxes.push([Math.round(p.x - p.ty * o), Math.round(p.y + p.tx * o)]);
        }
        Object.assign(ev, { boxes, dur: 25 });
      } else if (type === 'sandstorm') {
        const a = Math.random() * TAU; Object.assign(ev, { wind: [Math.round(Math.cos(a) * 160), Math.round(Math.sin(a) * 160)], dur: 14 });
      } else if (type === 'fog' || type === 'rain' || type === 'tailwind') ev.dur = 15;
      else if (type === 'tornado') {
        // it wanders backwards along a route ahead, against the traffic
        const r = aheadRoute(), path = [];
        for (let d = r.len; d >= 0; d -= 40) { const p = T.at(r, d); path.push([Math.round(p.x), Math.round(p.y)]); }
        Object.assign(ev, { path, dur: Math.max(10, path.length * 40 / 200), route: r.id });
      } else if (type === 'oilspill' || type === 'lava') {
        const r = aheadRoute(); ev.route = r.id; ev.dur = 4;
        for (let k = 0; k < 8; k++) {
          const p = T.at(r, rnd(0.1, 0.9) * r.len), o = rnd(-0.35, 0.35) * r.w;
          const h = { id: this.nextId++, type: type === 'oilspill' ? 'oil' : 'lava', x: Math.round(p.x - p.ty * o), y: Math.round(p.y + p.tx * o), r: type === 'lava' ? 38 : 30, until: this.t + (type === 'lava' ? 16 : 26) };
          if (type === 'lava') h.arm = this.t + 1.6;
          this.addHz(h);
        }
      }
      R.net.bcast(ev);
      this.applyEvent(ev);
    }
    applyEvent(ev) {
      const T = this.T, route = ev.route != null ? T.routes[ev.route] : null;
      ev.objs = []; ev.obst = [];
      if (ev.t0 == null || !this.auth) ev.t0 = this.t;
      this.events_.push(ev);
      let text = EV_TEXT[ev.type] || '';
      if (ev.type === 'closure') text = EV_TEXT['closure_' + ev.sprite];
      if (ev.type === 'animals') text = EV_TEXT['animals_' + ev.sprite];
      this.banner('⚠ ' + text, 3.2);
      this.sfx(ev.type === 'quake' ? 'rumble' : 'event', 0.6);
      if (route) ev.mark = T.at(route, ev.d || route.len / 2);
      if (ev.type === 'rockfall' || ev.type === 'quake') {
        if (ev.type === 'quake') this.cameras.main.shake(2400, 0.008);
        ev.pts.forEach(([x, y], k) => {
          const sh = this.wo(this.add.ellipse(x, y, 10, 6, 0x000000, 0.45).setDepth(2));
          this.tweens.add({ targets: sh, width: 56, height: 36, duration: 1100 });
          const rock = this.wo(this.add.image(x, y, ev.sprite).setDepth(9).setScale(ev.sprite === 'container' ? 1.2 : 1.3).setRotation(Math.random() * 3));
          rock.lift = 500; rock.m7scale = 1.3;
          this.tweens.add({ targets: rock, lift: 0, duration: 1100, delay: k * 60, ease: 'Quad.in', onComplete: () => { this.fx(x, y, 'dust'); if (this.dist2me(x, y) < 700) this.cameras.main.shake(150, 0.004); } });
          ev.objs.push(sh, rock);
          ev.obst.push({ x, y, r: ev.sprite === 'container' ? 30 : 22, from: ev.t0 + 1.1 + k * 0.06 });
        });
      } else if (ev.type === 'closure') {
        this.closed.add(route.id);
        ev.objs.push(...this.barrierViz(route, route.splitAt, ev.sprite));
        ev.obst.push(...this.barrierCircles(route, route.splitAt));
        ev.objs.push(this.signAt(route, route.splitAt - 40, '封路'));
      } else if (ev.type === 'secret') {
        this.openSecret.add(route.id);
        const v = this.secretViz.get(route.id); v.g.setVisible(true).setAlpha(0); this.tweens.add({ targets: v.g, alpha: 1, duration: 600 });
        v.gate.forEach((g) => g.setVisible(false));
        ev.objs.push(this.signAt(route, route.splitAt + 30, '捷徑！'));
      } else if (ev.type === 'animals') {
        ev.critters = [];
        for (let k = 0; k < ev.n; k++) {
          const s = this.wo(this.add.image(0, 0, ev.sprite).setDepth(9).setScale(ev.sprite === 'crab' ? 1.3 : 1.1));
          ev.critters.push(s); ev.objs.push(s);
        }
      } else if (ev.type === 'itemrain') {
        ev.boxes.forEach(([x, y], k) => {
          const id = 1000 + ev.id * 40 + k;
          const b = { id, x, y, active: true, until: ev.t0 + ev.dur, spr: this.boxSprite(x, y) };
          b.spr.lift = 400;
          this.tweens.add({ targets: b.spr, lift: 10, duration: 700 + k * 30, ease: 'Bounce.out' });
          this.extraBoxes.set(id, b);
        });
      } else if (ev.type === 'fog' || ev.type === 'sandstorm') {
        this.mods.fog = 1; this.fogColor = ev.type === 'fog' ? 0xdfe6ee : 0xd8a860;
        if (ev.type === 'sandstorm') this.mods.wind = ev.wind;
      } else if (ev.type === 'rain') this.mods.grip = 0.32;
      else if (ev.type === 'tailwind') this.mods.speed = 1.15;
      else if (ev.type === 'tornado') {
        ev.spr = this.wo(this.add.image(ev.path[0][0], ev.path[0][1], 'tornado').setDepth(35).setScale(2.2).setAlpha(0.9));
        this.tweens.add({ targets: ev.spr, scaleX: 2.5, duration: 160, yoyo: true, repeat: -1 });
        ev.objs.push(ev.spr);
      }
    }
    signAt(route, d, txt) {
      const p = this.T.at(route, Math.max(10, d));
      const s = this.wo(this.add.text(p.x, p.y, txt, { fontFamily: R.FONT, fontSize: 22, color: '#ffe070', stroke: '#000', strokeThickness: 5, fontStyle: '900' }).setOrigin(0.5).setDepth(31));
      s.lift = 40; s.m7scale = 0.7;
      return s;
    }
    endEvent(ev) {
      ev.objs.forEach((o) => o.destroy());
      if (ev.type === 'closure') this.closed.delete(ev.route);
      if (ev.type === 'secret') { this.openSecret.delete(ev.route); const v = this.secretViz.get(ev.route); v.g.setVisible(false); v.gate.forEach((g) => g.setVisible(true)); }
      if (ev.type === 'fog' || ev.type === 'sandstorm') { this.mods.fog = 0; this.mods.wind = null; }
      if (ev.type === 'rain') this.mods.grip = 1;
      if (ev.type === 'tailwind') this.mods.speed = 1;
    }
    updateEvents() {
      const t = this.t;
      for (const ev of [...this.events_]) {
        const el = t - ev.t0;
        if (el > ev.dur) { this.endEvent(ev); this.events_.splice(this.events_.indexOf(ev), 1); continue; }
        if (ev.type === 'animals') {
          const r = this.T.routes[ev.route], p = this.T.at(r, ev.d), amp = r.w / 2 + 70;
          ev.obst = ev.critters.map((s, k) => {
            const ph = k * 1.3, u = Math.sin(el * 0.8 + ph), du = Math.cos(el * 0.8 + ph);
            const x = p.x - p.ty * amp * u + p.tx * (k - 2) * 34, y = p.y + p.tx * amp * u + p.ty * (k - 2) * 34;
            s.setPosition(x, y); s.setFlipX(du * -p.ty < 0);
            return { x, y, r: ev.sprite === 'crab' ? 14 : 18 };
          });
        }
        if (ev.type === 'tornado') {
          const f = el * 200 / 40, i = Math.min(ev.path.length - 1, Math.floor(f)), j = Math.min(ev.path.length - 1, i + 1), u = f - i;
          ev.pos = [ev.path[i][0] + (ev.path[j][0] - ev.path[i][0]) * u + Math.sin(el * 3) * 30, ev.path[i][1] + (ev.path[j][1] - ev.path[i][1]) * u + Math.cos(el * 2.3) * 30];
          ev.spr.setPosition(ev.pos[0], ev.pos[1]).setRotation(el * 6);
        }
      }
    }
    collectObstacles() {
      const out = [];
      for (const ev of this.events_) for (const o of ev.obst || []) if (!o.from || this.t > o.from) out.push(o);
      for (const r of this.T.routes) if (r.secret && !this.openSecret.has(r.id)) { r._gate = r._gate || this.barrierCircles(r, r.splitAt); out.push(...r._gate); }
      return out;
    }

    // ------------------------------------------------------------------ network
    netTick(dt) {
      if (this.role === 'solo' || this.role === 'attract') return;
      if ((this.sendT -= dt) > 0) return;
      this.sendT = 1 / 15;
      const fl = (c) => (c.boost > 0 ? 1 : 0) | (c.shield > 0 ? 2 : 0) | (c.air > 0 ? 4 : 0) | (c.spin > 0 ? 8 : 0) | (c.fin ? 16 : 0) | (c.magnet > 0 ? 32 : 0);
      if (this.role === 'host') {
        const inactive = this.allBoxes().filter((b) => !b.active).map((b) => b.id);
        R.net.bcast({
          t: 's', tm: +this.t.toFixed(2),
          c: this.cars.map((c) => [Math.round(c.x), Math.round(c.y), +c.a.toFixed(2), fl(c), c.lap, Math.round(c.prog), c.fin ? +c.fin.toFixed(2) : 0, Math.round(c.vx), Math.round(c.vy)]),
          b: inactive, r: [...this.rockets.values()].map((r) => [r.id, Math.round(r.x), Math.round(r.y), +r.a.toFixed(2)]),
        });
      } else {
        const m = this.me();
        R.net.send({ t: 'm', c: [Math.round(m.x), Math.round(m.y), +m.a.toFixed(2), fl(m), m.lap, Math.round(m.prog), m.fin ? +m.fin.toFixed(2) : 0, Math.round(m.vx), Math.round(m.vy)] });
      }
    }
    applyCar(c, a) {
      [c.tx, c.ty, c.ta] = [a[0], a[1], a[2]];
      c.rvx = a[7]; c.rvy = a[8];
      const f = a[3];
      c.boost = f & 1 ? 0.2 : 0; c.shield = f & 2 ? 0.2 : 0; c.air = f & 4 ? 0.2 : 0; c.spin = f & 8 ? 0.1 : 0; c.magnet = f & 32 ? 0.2 : 0;
      c.vx = c.rvx; c.vy = c.rvy;
      c.lap = a[4]; c.prog = a[5]; c.fin = a[6] || null;
    }
    onNet(m, from) {
      if (this.role === 'host') {
        const c = this.cars.find((x) => x.pid === from);
        if (m.t === 'ready') { this.waiting.delete(from); if (!this.waiting.size) this.hostGo(); }
        else if (!c) return;
        else if (m.t === 'm') { this.applyCar(c, m.c); if (c.fin) this.recordFinish(c); }
        else if (m.t === 'pick') { const b = this.allBoxes().find((x) => x.id === m.id); if (b && b.active) { b.active = false; b.spr.setVisible(false); b.back = this.t + 5; } }
        else if (m.t === 'use') this.spawnItem(c, m.k, m.x, m.y, m.a);
        else if (m.t === 'hzx') this.removeHz(m.id);
        else if (m.t === 'fin') { c.fin = m.tm; c.lap = m.lap; this.recordFinish(c); }
        else if (m.t === 'left') { c.pid = null; c.human = false; c.ai = true; c.owned = true; c.name += '（離線）'; if (c.tag) c.tag.destroy(); }
        return;
      }
      // client
      if (m.t === 'go') this.beginCountdown(3.2);
      else if (m.t === 's') {
        m.c.forEach((a, i) => { if (i !== this.D.myIdx) this.applyCar(this.cars[i], a); });
        const off = new Set(m.b);
        for (const b of this.allBoxes()) {
          const want = !off.has(b.id);
          if (want && !b.active && b.localT && this.t - b.localT < 0.6) continue;
          if (b.active !== want) { b.active = want; b.spr.setVisible(want); }
        }
        const seen = new Set();
        for (const [id, x, y, a] of m.r) {
          seen.add(id);
          let r = this.rockets.get(id);
          if (!r) { r = { id, x, y, a }; this.rockets.set(id, r); }
          Object.assign(r, { x, y, a });
        }
        for (const [id, r] of this.rockets) if (!seen.has(id)) { if (r.spr) r.spr.destroy(); this.rockets.delete(id); }
      } else if (m.t === 'ev') this.applyEvent(m);
      else if (m.t === 'hz+') this.addHz(m.h);
      else if (m.t === 'hz-') this.dropHz(m.id);
      else if (m.t === 'hit') this.hitCar(this.me(), m.s || 1);
      else if (m.t === 'fx') this.fx(m.x, m.y, m.k);
      else if (m.t === 'end') { this.ended = true; this.time.delayedCall(2500, () => this.showResults(m.rows)); }
    }
    fxNet(x, y, k) { R.net.bcast({ t: 'fx', x: Math.round(x), y: Math.round(y), k }); this.fx(x, y, k); }

    // ------------------------------------------------------------------ drawing
    render(dt) {
      for (const c of this.cars) {
        const air = c.air > 0 ? Math.sin(Math.min(1, c.air) * Math.PI) : 0;
        c.spr.setPosition(c.x, c.y - air * 18).setRotation(c.a + Math.PI / 2 + (c.st.nose || 0)).setScale(1.15 + air * 0.35);
        c.shadow.setPosition(c.x + 3, c.y + 5 + air * 10).setRotation(c.a + Math.PI / 2).setScale(1 - air * 0.3);
        c.bubble.setPosition(c.x, c.y - air * 18).setAlpha(c.shield > 0 ? 0.45 + Math.sin(this.t * 10) * 0.1 : 0);
        if (c.tag) c.tag.setPosition(c.x, c.y - 36 - air * 18).setVisible(!(this.m7 && c.isMe));
        if (c.boost > 0 && Math.random() < 0.7) this.fx(c.x - Math.cos(c.a) * 22, c.y - Math.sin(c.a) * 22, 'flame');
        if (c.spin > 0 && Math.random() < 0.3) this.fx(c.x, c.y, 'skid');
        if (c.surf && c.surf.off && Math.hypot(c.vx, c.vy) > 200 && Math.random() < 0.25) this.fx(c.x, c.y, 'dirt');
      }
      for (const r of this.rockets.values()) {
        if (!r.spr) { r.spr = this.wo(this.add.image(r.x, r.y, 'rocket').setDepth(12)); r.spr.m7 = 'tilt'; r.spr.lift = 12; }
        r.spr.setPosition(r.x, r.y).setRotation(r.a + Math.PI / 2);
        if (Math.random() < 0.6) this.fx(r.x - Math.cos(r.a) * 14, r.y - Math.sin(r.a) * 14, 'smoke');
      }
      // camera looks ahead a little
      const m = this.me();
      if (this.m7) {
        if (!m && this.role === 'attract' && (this.camT = (this.camT || 0) - dt) < 0) { this.camT = 8; this.camCar = this.ranking()[Math.floor(Math.random() * 4)]; }
        R.Mode7.follow(this, this.camLook || m || this.camCar || this.cars[0], dt);   // camLook: test hook
      } else if (m) {
        const cam = this.cameras.main;
        const ahead = this.touch ? 0.16 : 0.28;   // on a phone keep the car clear of the thumb buttons
        cam.followOffset.x += (-m.vx * ahead - cam.followOffset.x) * Math.min(1, dt * 3);
        cam.followOffset.y += (-m.vy * ahead * (this.touch ? 0.7 : 1) - cam.followOffset.y) * Math.min(1, dt * 3);
      } else if (this.role === 'attract' && (this.camT = (this.camT || 0) - dt) < 0) {
        this.camT = 8; const lead = this.ranking()[Math.floor(Math.random() * 4)];
        this.cameras.main.startFollow(lead.spr, true, 0.05, 0.05);
      }
      if (this.engine && m) this.engine.set(Math.hypot(m.vx, m.vy), this.t > 0 && !m.fin);
    }
    fx(x, y, k) {
      const P = {
        flame: { tint: [0xffe070, 0xff7a20], life: 260, speed: 40, scale: [0.22, 0], blend: 'ADD', n: 1, tex: 'glow' },
        smoke: { tint: [0xc8c8d0], life: 500, speed: 20, scale: [0.18, 0.35], alpha: [0.6, 0], n: 1, tex: 'glow' },
        skid: { tint: [0x9a9aa0], life: 600, speed: 30, scale: [0.2, 0.4], alpha: [0.5, 0], n: 1, tex: 'glow' },
        dirt: { tint: [Phaser.Display.Color.HexStringToColor(this.def.pal.dirtEdge).color], life: 400, speed: 80, scale: [1, 0.3], n: 2, tex: 'px' },
        dust: { tint: [0xb0a090], life: 700, speed: 160, scale: [0.4, 0.8], alpha: [0.7, 0], n: 10, tex: 'glow' },
        boom: { tint: [0xffe070, 0xff5020, 0x502010], life: 600, speed: 260, scale: [0.6, 0], blend: 'ADD', n: 22, tex: 'glow' },
        poof: { tint: [0xffffff, 0xa0e0ff], life: 500, speed: 200, scale: [0.4, 0], blend: 'ADD', n: 14, tex: 'glow' },
        boost: { tint: [0x80e0ff, 0xffffff], life: 400, speed: 220, scale: [0.4, 0], blend: 'ADD', n: 12, tex: 'glow' },
        fire: { tint: [0xff8020, 0xffd040], life: 500, speed: 150, scale: [0.4, 0], blend: 'ADD', n: 12, tex: 'glow' },
        splash: { tint: [0x8fc8e8, 0xffffff], life: 600, speed: 220, scale: [0.35, 0], n: 18, tex: 'glow' },
        lavasplash: { tint: [0xff5010, 0xffd040], life: 600, speed: 220, scale: [0.4, 0], blend: 'ADD', n: 18, tex: 'glow' },
      }[k];
      if (!P) return;
      const e = this.wo(this.add.particles(x, y, P.tex, {
        speed: { min: P.speed * 0.3, max: P.speed }, angle: { min: 0, max: 360 }, lifespan: P.life,
        scale: { start: P.scale[0], end: P.scale[1] }, alpha: P.alpha ? { start: P.alpha[0], end: P.alpha[1] } : { start: 1, end: 0 },
        tint: P.tint, blendMode: P.blend || 'NORMAL', emitting: false,
      }).setDepth(k === 'boom' || k === 'poof' ? 36 : 8));
      e.lift = 8;
      e.explode(P.n);
      this.time.delayedCall(P.life + 50, () => e.destroy());
      if (k === 'boom') { this.sfx('boom', 0.6, { x, y }); if (this.dist2me(x, y) < 500) this.cameras.main.shake(200, 0.006); }
    }
    splash(x, y, kind) { this.fx(x, y, kind === 'lava' ? 'lavasplash' : 'splash'); }
    dist2me(x, y) { const m = this.me() || this.cars[0]; return Math.hypot(m.x - x, m.y - y); }

    // ------------------------------------------------------------------ HUD
    buildHud() {
      const txt = (x, y, s, size, color = '#fff', o = 0) => this.ho(this.add.text(x, y, s, { fontFamily: R.FONT, fontSize: size, color, stroke: '#000', strokeThickness: Math.max(3, size / 6), fontStyle: '900' }).setOrigin(o, 0).setDepth(100));
      this.fog = this.ho(this.add.rectangle(0, 0, W, H, 0xdfe6ee, 0).setOrigin(0).setDepth(90));
      this.blindFx = this.ho(this.add.rectangle(0, 0, W, H, 0x9a9aa4, 0).setOrigin(0).setDepth(91));
      this.rain = this.ho(this.add.particles(0, 0, 'px', { x: { min: 0, max: W + 200 }, y: -10, lifespan: 700, speedY: { min: 900, max: 1100 }, speedX: -260, scaleX: 0.35, scaleY: 3.2, alpha: 0.45, tint: 0xb8d0ff, quantity: 4, frequency: 16, emitting: false }).setDepth(92));
      this.streaks = this.ho(this.add.particles(0, 0, 'px', { x: W + 10, y: { min: 0, max: H }, lifespan: 600, speedX: { min: -2400, max: -1800 }, scaleX: 8, scaleY: 0.3, alpha: 0.35, quantity: 2, frequency: 30, emitting: false }).setDepth(92));
      if (this.role === 'attract') return;
      this.hRank = txt(24, 14, '', 54, '#ffe070');
      this.hRankOf = txt(24, 76, '', 18, '#fff');
      this.hLap = txt(24, 104, '', 26, '#9fe8ff');
      this.hTime = txt(24, 138, '', 20, '#fff');
      // item slot
      this.ho(this.add.rectangle(230, 20, 88, 88, 0x000000, 0.55).setOrigin(0).setStrokeStyle(4, 0xffe070, 0.9).setDepth(100));
      this.hItem = this.ho(this.add.image(274, 64, 'it_turbo').setScale(2.2).setDepth(101).setVisible(false));
      this.hItemName = txt(274, 112, '', 16, '#ffe070', 0.5);
      // minimap
      const mm = R.drawMinimap(this.T, 250);
      const mk = 'mini_' + this.D.mapKey;
      if (!this.textures.exists(mk)) this.textures.addCanvas(mk, mm.cv);
      this.mini = { x: W - 250 - 16, y: 16, k: mm.k };
      this.ho(this.add.image(this.mini.x, this.mini.y, mk).setOrigin(0).setDepth(100));
      this.miniG = this.ho(this.add.graphics().setDepth(101));
      // standings
      this.hList = txt(W - 16, 16 + mm.h + 10, '', 15, '#fff', 1);
      this.hBanner = txt(W / 2, 170, '', 30, '#ffe070', 0.5).setAlpha(0);
      this.hBig = txt(W / 2, H / 2 - 60, '', 96, '#ffe070', 0.5).setAlpha(0);
      this.hWrong = txt(W / 2, H / 2 + 60, '逆向了！掉頭', 34, '#ff6060', 0.5).setVisible(false);
      this.hHelp = txt(W / 2, H - 34, R.isTouch ? '' : '方向鍵／WASD 開車　空白鍵 用道具　R 回到路上', 16, '#e8e8e8', 0.5).setAlpha(0.8);
      this.time.delayedCall(12000, () => this.tweens.add({ targets: this.hHelp, alpha: 0, duration: 800 }));
    }
    banner(s, sec) {
      if (!this.hBanner) return;
      this.hBanner.setText(s).setAlpha(1).setScale(0.6);
      this.tweens.killTweensOf(this.hBanner);
      this.tweens.add({ targets: this.hBanner, scale: 1, duration: 250, ease: 'Back.out' });
      this.tweens.add({ targets: this.hBanner, alpha: 0, delay: sec * 1000, duration: 500 });
    }
    big(s, color) {
      if (!this.hBig) return;
      this.hBig.setText(s).setColor(color).setAlpha(1).setScale(1.6);
      this.tweens.killTweensOf(this.hBig);
      this.tweens.add({ targets: this.hBig, scale: 1, duration: 300, ease: 'Back.out' });
      this.tweens.add({ targets: this.hBig, alpha: 0, delay: 700, duration: 300 });
    }
    updateHud(dt) {
      // weather layers
      const fogA = this.mods.fog ? (this.m7 ? 0.3 : 0.72) : 0;
      this.fog.setFillStyle(this.fogColor || 0xdfe6ee, this.fog.fillAlpha + (fogA - this.fog.fillAlpha) * Math.min(1, dt * 1.5));
      const m = this.me();
      this.blindFx.setFillStyle(0x9a9aa4, m && m.blind > 0 ? 0.55 : Math.max(0, this.blindFx.fillAlpha - dt));
      this.rain.emitting = this.mods.grip < 1;
      this.streaks.emitting = this.mods.speed > 1;
      if (this.role === 'attract' || !m) return;
      const order = this.ranking(), rank = order.indexOf(m) + 1;
      this.hRank.setText(`${rank}`);
      this.hRankOf.setText(`名 / ${this.cars.length}`).setX(24 + this.hRank.width + 6).setY(48);
      if (this.open) this.hLap.setText(`終點 ${m.fin ? 100 : clamp(Math.floor(m.prog / this.T.finishProg * 100), 0, 99)}%`);
      else this.hLap.setText(`圈 ${clamp(m.lap, 1, this.laps)}/${this.laps}`);
      const tt = Math.max(0, m.fin || this.t);
      this.hTime.setText(`${Math.floor(tt / 60)}:${(tt % 60).toFixed(1).padStart(4, '0')}`);
      if (m.roll) { this.hItem.setVisible(true).setTexture('it_' + R.ITEM_KEYS[Math.floor(this.t * 14) % R.ITEM_KEYS.length]); this.hItemName.setText(''); }
      else if (m.item) { this.hItem.setVisible(true).setTexture('it_' + m.item); this.hItemName.setText(R.ITEMS[m.item]); }
      else { this.hItem.setVisible(false); this.hItemName.setText(''); }
      this.hWrong.setVisible((m.wrong || 0) > 1);
      // minimap dots
      const g = this.miniG, k = this.mini.k; g.clear();
      for (const ev of this.events_) if (ev.mark) { g.fillStyle(0xff4040, 0.5 + Math.sin(this.t * 8) * 0.4); g.fillCircle(this.mini.x + ev.mark.x * k, this.mini.y + ev.mark.y * k, 9); }
      for (const ev of this.events_) if (ev.type === 'tornado' && ev.pos) { g.fillStyle(0xd8a860, 1); g.fillCircle(this.mini.x + ev.pos[0] * k, this.mini.y + ev.pos[1] * k, 6); }
      for (const c of [...this.cars].reverse()) {
        const big = c.isMe ? 6 : c.human ? 5 : 3.5;
        g.fillStyle(0x000000, 1); g.fillCircle(this.mini.x + c.x * k, this.mini.y + c.y * k, big + 1.5);
        g.fillStyle(c.color, 1); g.fillCircle(this.mini.x + c.x * k, this.mini.y + c.y * k, big);
      }
      // standings: top five plus me
      if ((this.listT = (this.listT || 0) - dt) < 0) {
        this.listT = 0.25;
        const lines = order.map((c, i) => ({ c, i })).filter(({ c, i }) => i < 5 || c === m || (c.human && i < 8));
        this.hList.setText(lines.map(({ c, i }) => `${i + 1}. ${c.name}${c.fin ? ' ✓' : ''}${c === m ? ' ◀' : ''}`).join('\n'));
      }
    }

    // ------------------------------------------------------------------ sound
    sfx(k, vol = 0.6, at = null) {
      if (!R.audioOn || !this.cache.audio.exists('s_' + k)) return;
      if (at && this.dist2me(at.x, at.y) > 900) return;
      this.sound.play('s_' + k, { volume: vol });
    }
    music(k, loop = true) {
      if (R.curMusicKey === k) return;
      if (R.curMusic) { R.curMusic.stop(); R.curMusic.destroy(); R.curMusic = null; }
      R.curMusicKey = k;
      if (!R.audioOn || !this.cache.audio.exists(k)) return;
      R.curMusic = this.sound.add(k, { loop, volume: 0.42 });
      R.curMusic.play();
    }
  }
  R.ITEM_KEYS = Object.keys(R.ITEMS);
  R.Race = Race;
})();
