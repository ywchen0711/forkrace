// 岔路狂飆 — boot: loads the art and sound, makes a few textures, starts Phaser.
'use strict';
(() => {
  const R = window.RACE;
  R.FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
  R.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  R.audioOn = true;
  const IMG = ['barrier', 'boulder', 'bush', 'cactus', 'camel', 'cone', 'container', 'cow', 'crab', 'crates', 'deadtree', 'deer', 'item_box', 'lamp', 'lavarock', 'log', 'mushroom', 'oak', 'oil', 'palm', 'pine', 'rock', 'rocket', 'roof_a', 'roof_b', 'skull', 'tornado', 'tumbleweed',
    'car_rally', 'car_buggy', 'car_truck', 'car_formula', 'it_turbo', 'it_oil', 'it_rocket', 'it_shield', 'it_smoke', 'it_magnet', 'it_spring', 'it_spikes'];
  const MUSIC = ['m_lobby', 'm_forest', 'm_harbor', 'm_desert', 'm_finish'];
  const SFX = ['countdown', 'go', 'pickup', 'boost', 'rocket', 'boom', 'spin', 'bump', 'shield', 'oil', 'spring', 'event', 'lap', 'finish', 'rumble'];

  class Boot extends Phaser.Scene {
    constructor() { super('Boot'); }
    preload() {
      const bar = this.add.rectangle(640, 380, 4, 14, 0xffe070).setOrigin(0, 0.5);
      this.add.text(640, 330, '岔路狂飆　載入中…', { fontFamily: R.FONT, fontSize: 28, color: '#fff' }).setOrigin(0.5);
      bar.x = 440;
      this.load.on('progress', (p) => { bar.width = 400 * p; });
      this.load.on('loaderror', () => {});
      for (const k of IMG) this.load.image(k, `assets/img/${k}.png`);
      for (const k of MUSIC) this.load.audio(k, `assets/audio/${k}.mp3`);
      for (const k of SFX) this.load.audio('s_' + k, `assets/audio/s_${k}.mp3`);
    }
    create() {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xffffff); g.fillRect(0, 0, 4, 4); g.generateTexture('px', 4, 4); g.clear();
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
      this.textures.addCanvas('glow', cv);
      g.destroy();
      R.game = this.game;
      R.ui.boot();
    }
  }

  window.addEventListener('load', () => {
    R.game = new Phaser.Game({
      type: Phaser.AUTO, width: 1280, height: 720, parent: 'game', backgroundColor: '#101018', pixelArt: true,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      input: { activePointers: 4 },
      scene: [Boot, R.Race],
    });
  });
})();
