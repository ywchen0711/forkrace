// 岔路狂飆 — chase view: the ground is drawn in perspective by a shader (the track texture plus whatever
// lies flat on it, which the world camera renders top-down into its frame buffer), and everything that
// stands up (cars, trees, boxes, signs, smoke) is placed on screen as a billboard each frame.
'use strict';
(() => {
  const R = window.RACE;
  const W = 1280, H = 720;
  // view: horizon line, focal length, eye height, distance from eye to the followed car
  const V = { hY: 232, F: 560, Hc: 92, dc: 165, Z: 0.42, near: 38, far: 1500, fog: [950, 1450] };
  V.D0 = H / 2 / V.Z + 40;   // the world camera's frame buffer reaches from just behind the eye to far ahead

  const FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uTrack;
varying vec2 outTexCoord;
uniform vec2 uPos;
uniform vec2 uFwd;
uniform vec4 uP;        // hY, F, Hc, Z
uniform float uD0;
uniform vec2 uWorld;
uniform vec2 uFog;
uniform float uAng;
uniform vec3 uGround;
uniform vec3 uSkyTop;
uniform vec3 uSkyBot;
uniform vec3 uHaze;
uniform vec3 uHill;
uniform vec3 uHill2;
void main() {
  vec2 res = vec2(${W}.0, ${H}.0);
  float sx = outTexCoord.x * res.x;
  float sy = (1.0 - outTexCoord.y) * res.y;
  float hY = uP.x;
  float colAng = uAng + atan((sx - res.x * 0.5) / uP.y);
  if (sy < hY + 0.5) {
    vec3 col = mix(uSkyTop, uSkyBot, clamp(sy / hY, 0.0, 1.0));
    float far = 34.0 + 22.0 * sin(colAng * 3.0 + 1.0) + 12.0 * sin(colAng * 7.0) + 6.0 * sin(colAng * 13.0 + 2.0);
    if (hY - sy < far) col = uHill2;
    float near = 16.0 + 10.0 * sin(colAng * 5.0 + 4.0) + 6.0 * sin(colAng * 11.0 + 1.0);
    if (hY - sy < near) col = uHill;
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  float d = uP.z * uP.y / (sy - hY);
  float lat = (sx - res.x * 0.5) * d / uP.y;
  vec2 right = vec2(-uFwd.y, uFwd.x);
  vec2 wp = uPos + uFwd * d + right * lat;
  vec2 tuv = wp / uWorld;
  vec3 col = uGround;
  if (tuv.x > 0.0 && tuv.y > 0.0 && tuv.x < 1.0 && tuv.y < 1.0) col = texture2D(uTrack, tuv).rgb;
  vec2 fb = vec2(res.x * 0.5 + lat * uP.w, res.y * 0.5 - (d - uD0) * uP.w);
  if (fb.x > 0.0 && fb.y > 0.0 && fb.x < res.x && fb.y < res.y) {
    vec4 o = texture2D(uMainSampler, vec2(fb.x / res.x, 1.0 - fb.y / res.y));
    col = col * (1.0 - o.a) + o.rgb;
  }
  col = mix(col, uHaze, smoothstep(uFog.x, uFog.y, d));
  gl_FragColor = vec4(col, 1.0);
}`;

  class Mode7FX extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
    constructor(game) { super({ game, name: 'Mode7', fragShader: FRAG }); this.u = null; }
    onDraw(rt) {
      const u = this.u;
      if (u) {
        this.set1i('uTrack', 1);
        this.set2f('uPos', u.px, u.py); this.set2f('uFwd', u.fx, u.fy);
        this.set4f('uP', V.hY, V.F, V.Hc, V.Z); this.set1f('uD0', V.D0);
        this.set2f('uWorld', u.ww, u.wh); this.set2f('uFog', u.fog0, u.fog1); this.set1f('uAng', u.ang);
        for (const k of ['Ground', 'SkyTop', 'SkyBot', 'Haze', 'Hill', 'Hill2']) this.set3f('u' + k, ...u.col[k]);
        this.bindTexture(u.tex, 1);
      }
      this.bindAndDraw(rt);
    }
  }

  const rgb = (hex) => { const n = typeof hex === 'number' ? hex : parseInt(hex.replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const SKY = {
    forest: { SkyTop: '#4a8ee0', SkyBot: '#bfe2f6', Haze: '#a9cfe0', Hill: '#2f5f34', Hill2: '#6f93a8' },
    harbor: { SkyTop: '#070a1e', SkyBot: '#2a1d4a', Haze: '#1c1a34', Hill: '#121626', Hill2: '#272a48' },
    desert: { SkyTop: '#e07a3c', SkyBot: '#f6d28c', Haze: '#e8bf84', Hill: '#8a4a2a', Hill2: '#c08458' },
  };
  // things that sit on the ground; everything else stands up
  const FLAT_TYPES = new Set(['Graphics', 'Rectangle', 'Ellipse', 'Arc']);
  const CENTERED = new Set(['glow', 'it_shield']);

  R.Mode7 = {
    V,
    supported(scene) { return scene.game.renderer && scene.game.renderer.gl; },
    install(sc) {
      const game = sc.game, pm = game.renderer.pipelines;
      if (!pm.getPostPipeline || !pm.postPipelineClasses.has('Mode7')) pm.addPostPipeline('Mode7', Mode7FX);
      const main = sc.cameras.main;
      main.stopFollow(); main.removeBounds(); main.setZoom(V.Z).setBackgroundColor('rgba(0,0,0,0)');
      main.setPostPipeline('Mode7');
      const fx = main.postPipelines.find((p) => p instanceof Mode7FX);
      const trackKey = 'trk_' + sc.D.mapKey, src = sc.textures.get(trackKey).source[0];
      const col = { Ground: rgb(sc.def.pal.ground[0]) };
      for (const [k, v] of Object.entries(SKY[sc.def.theme || sc.D.mapKey] || SKY.forest)) col[k] = rgb(v);
      const view = sc.cameras.add(0, 0, W, H).setName('view');
      // render order: ground (main), then the billboards, then the HUD
      const cams = sc.cameras.cameras; cams.splice(cams.indexOf(view), 1); cams.splice(cams.indexOf(sc.hudCam), 0, view);
      const m7 = sc.m7 = { view, pipe: fx, up: [], car: null, ang: 0, px: 0, py: 0, fog: 0 };
      fx.u = { tex: src.glTexture, ww: src.width * 2, wh: src.height * 2, col, px: 0, py: 0, fx: 1, fy: 0, ang: 0, fog0: V.fog[0], fog1: V.fog[1] };
      view.ignore(sc.hudObjs);
      for (const o of sc.worldObjs) this.add(sc, o);
      // the old top-down track image is replaced by the shader
      sc.worldObjs.filter((o) => o.texture && o.texture.key === trackKey).forEach((o) => o.setVisible(false));
      for (const c of sc.cars) {
        c.spr.m7 = 'tilt'; c.spr.m7car = c;
        c.bubble.m7car = c; c.bubble.m7lift = 14; c.bubble.m7alpha = 0.55;
        if (c.tag) { c.tag.m7 = 'tag'; c.tag.m7car = c; }
      }
      // scene events outlive a restart (menu demo -> race), so take the hooks off again
      const pre = () => this.project(sc), post = () => this.restore(sc);
      sc.events.on('prerender', pre); sc.events.on('render', post);
      sc.events.once('shutdown', () => { sc.events.off('prerender', pre); sc.events.off('render', post); sc.m7 = null; });
      const car = sc.me() || sc.cars[0];
      m7.ang = car.a; this.place(sc, car, 1);
    },
    add(sc, o) {
      const m7 = sc.m7;
      const flat = FLAT_TYPES.has(o.type) || (o.type === 'Image' && o.depth <= 2.5);
      if (flat) m7.view.ignore(o);
      else { sc.cameras.main.ignore(o); m7.up.push(o); o.once('destroy', () => { const i = m7.up.indexOf(o); if (i >= 0) m7.up.splice(i, 1); }); }
    },
    follow(sc, car, dt) {
      const m7 = sc.m7;
      if (!car) return;
      // the camera swings round behind the car, but not with every spin-out
      let target = car.a;
      if (car.spin > 0) target = m7.ang;
      let da = Phaser.Math.Angle.Wrap(target - m7.ang);
      m7.ang += da * Math.min(1, dt * 5.5);
      this.place(sc, car, dt);
    },
    place(sc, car, dt) {
      const m7 = sc.m7, fx = Math.cos(m7.ang), fy = Math.sin(m7.ang);
      m7.fx = fx; m7.fy = fy;
      m7.px = car.x - fx * V.dc; m7.py = car.y - fy * V.dc;
      const main = sc.cameras.main;
      main.setRotation(-Math.PI / 2 - m7.ang);
      main.centerOn(m7.px + fx * V.D0, m7.py + fy * V.D0);
      // fog events pull the haze in close
      m7.fog += ((sc.mods.fog ? 1 : 0) - m7.fog) * Math.min(1, dt * 1.5);
      const u = m7.pipe.u;
      Object.assign(u, { px: m7.px, py: m7.py, fx, fy, ang: m7.ang, fog0: V.fog[0] - m7.fog * 750, fog1: V.fog[1] - m7.fog * 950 });
      if (sc.mods.fog) { const c = rgb(sc.fogColor || 0xdfe6ee); u.col.Haze = c; }
      else u.col.Haze = rgb((SKY[sc.def.theme || sc.D.mapKey] || SKY.forest).Haze);
    },
    // world point -> screen; null when behind the eye or too far
    proj(sc, x, y) {
      const m7 = sc.m7, rx = x - m7.px, ry = y - m7.py;
      const d = rx * m7.fx + ry * m7.fy;
      if (d < V.near || d > V.far) return null;
      const lat = -rx * m7.fy + ry * m7.fx, k = V.F / d;
      const sx = W / 2 + lat * k;
      if (sx < -400 || sx > W + 400) return null;
      return { sx, sy: V.hY + V.Hc * k, k, d };
    },
    project(sc) {
      const m7 = sc.m7;
      m7.saved = [];
      for (const o of m7.up) {
        if (!o.visible) continue;
        const car = o.m7car;
        const wx = car ? car.x : o.x, wy = car ? car.y : o.y;
        const p = this.proj(sc, wx, wy);
        m7.saved.push([o, o.x, o.y, o.scaleX, o.scaleY, o.rotation, o.depth, o.alpha, o.originX, o.originY]);
        if (!p) { o.visible = false; m7.saved[m7.saved.length - 1].push(true); continue; }
        const fade = (1 - Phaser.Math.Clamp((p.d - V.fog[1] + 250) / 250, 0, 1)) * (car ? 1 : Phaser.Math.Clamp((p.d - 70) / 90, 0.15, 1));
        let lift = o.lift || o.m7lift || 0;
        const air = car && car.air > 0 ? Math.sin(Math.min(1, car.air) * Math.PI) : 0;
        if (car) lift += air * 26;
        const mode = o.m7 || 'stand', k = p.k;
        if (mode === 'tilt') {
          // a top-down sprite (cars, rockets) seen from behind and above: squash it along the view
          const rel = Phaser.Math.Angle.Wrap((car ? car.a : o.rotation - Math.PI / 2) - m7.ang);
          const s = car ? 1.15 + air * 0.25 : o.scaleX, sn = Math.sin(rel);
          o.setOrigin(0.5, 0.5).setRotation(rel + (car && car.st.nose || 0));
          o.scaleX = s * k; o.scaleY = s * k * (0.62 + 0.38 * sn * sn);
          o.x = p.sx; o.y = p.sy - (lift + 9) * k;
        } else if (mode === 'tag') {
          o.setScale(Phaser.Math.Clamp(k * 0.42, 0.55, 1.3)).setRotation(0);
          o.x = p.sx; o.y = p.sy - (lift + 34) * k;
        } else if (mode === 'plane') {
          // a fence lying across the road: narrower the more it turns side-on
          const side = Math.abs(Math.sin(o.rotation - m7.ang));
          o.setRotation(0).setOrigin(0.5, 0.85);
          o.scaleX = o.scaleX * k * Math.max(0.2, side); o.scaleY = o.scaleY * k;
          o.x = p.sx; o.y = p.sy - lift * k;
        } else {
          const centered = o.type !== 'Image' || CENTERED.has(o.texture.key);
          const big = o.m7scale || 1;
          o.setRotation(0);
          if (!centered) o.setOrigin(0.5, 0.92);
          o.scaleX *= k * big; o.scaleY *= k * big;
          o.x = p.sx; o.y = p.sy - lift * k;
        }
        o.depth = 10000 - p.d + (o.m7z || 0);
        o.alpha *= fade * (o.m7alpha || 1);
      }
      sc.children.depthSort();   // the scene sorted before this hook ran
    },
    restore(sc) {
      for (const s of sc.m7.saved || []) {
        const [o, x, y, sxx, syy, rot, depth, alpha, ox, oy, hid] = s;
        o.x = x; o.y = y; o.scaleX = sxx; o.scaleY = syy; o.rotation = rot; o.depth = depth; o.alpha = alpha;
        if (o.setOrigin && (o.originX !== ox || o.originY !== oy)) o.setOrigin(ox, oy);
        if (hid) o.visible = true;
      }
      sc.m7.saved = null;
    },
  };
})();
