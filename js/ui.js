// 岔路狂飆 — menus: title, room (players, cars, map), results. Plain HTML over the canvas;
// a computer-only race keeps running behind the menus.
'use strict';
(() => {
  const R = window.RACE;
  const $ = (s) => document.querySelector(s);
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_HUMANS = 4;

  const ui = R.ui = {
    players: [], settings: { map: 'forest', laps: 3, cars: 12 }, code: null, racing: false,
    boot() {
      R.audioOn = true;
      this.attract();
      this.menu();
      R.net.lobby = (m, from) => this.onNet(m, from);
      $('#fs').onclick = () => {
        const el = document.documentElement;
        (el.requestFullscreen || el.webkitRequestFullscreen || (() => Promise.resolve())).call(el)?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {}));
      };
      $('#fs').hidden = !R.isTouch;
      $('#quit').onclick = () => this.leaveRace();
    },
    attract() {
      const loops = R.MAP_ORDER.filter((k) => !R.MAPS[k].open), map = loops[Math.floor(Math.random() * loops.length)];
      const roster = Array.from({ length: 12 }, (_, i) => ({ name: R.AI_NAMES[i], color: R.COLORS[i], car: R.CARS[i % 4], pid: null }));
      R.game.scene.stop('Race');
      R.game.scene.start('Race', { role: 'attract', mapKey: map, laps: 99, roster, myIdx: -1 });
      this.racing = false;
      $('#quit').hidden = true;
      document.body.classList.remove('racing');
      this.musicLobby();
    },
    musicLobby() {
      const sc = R.game.scene.getScene('Race');
      if (sc && sc.sys.settings.active) sc.music('m_lobby');
      else setTimeout(() => this.musicLobby(), 300);
    },
    show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; },
    me() { return this.players.find((p) => p.pid === R.net.myId); },
    name() { return ($('#name').value || '').trim().slice(0, 8) || '車手'; },

    // ---------------------------------------------------------------- title
    menu() {
      R.net.close();
      this.show('menu');
      $('#name').value = localStorage.getItem('forkrace_name') || '';
      $('#err').textContent = '';
      const save = () => localStorage.setItem('forkrace_name', this.name());
      $('#solo').onclick = () => { save(); this.players = [{ pid: 'host', name: this.name(), color: R.COLORS[0], car: 'rally' }]; this.code = null; R.net.role = 'solo'; this.room(); };
      $('#host').onclick = () => {
        save(); $('#err').textContent = '開房間中…';
        R.net.hostRoom((code) => {
          this.code = code;
          this.players = [{ pid: 'host', name: this.name(), color: R.COLORS[0], car: 'rally' }];
          this.room();
        }, (e) => { $('#err').textContent = '開房失敗：' + (e.type || e) + '（網路可能擋住了連線）'; });
      };
      $('#join').onclick = () => {
        const code = $('#code').value.trim().toUpperCase();
        if (code.length !== 4) { $('#err').textContent = '請輸入 4 個字的房號'; return; }
        save(); $('#err').textContent = '連線中…';
        R.net.joinRoom(code, () => {
          this.code = code;
          R.net.send({ t: 'hello', name: this.name(), car: localStorage.getItem('forkrace_car') || 'rally' });
          $('#err').textContent = '已連上，等房主回應…';
        }, (msg) => { $('#err').textContent = msg; });
      };
      $('#code').onkeydown = (e) => { if (e.key === 'Enter') $('#join').click(); };
    },

    // ---------------------------------------------------------------- room
    room() {
      this.show('room');
      const isHost = R.net.role !== 'client';
      $('#roomTitle').innerHTML = R.net.role === 'solo' ? '單人比賽' : `房號 <b class="code">${esc(this.code)}</b>`;
      $('#roomHint').textContent = R.net.role === 'host' ? '把房號告訴朋友，他們在首頁輸入就能加入（最多 4 人）' : R.net.role === 'client' ? '等房主開始比賽' : '';
      // players
      $('#players').innerHTML = Array.from({ length: R.net.role === 'solo' ? 1 : MAX_HUMANS }, (_, i) => {
        const p = this.players[i];
        if (!p) return '<li class="empty">（空位）</li>';
        return `<li><span class="dot" style="background:${hex(p.color)}"></span>${esc(p.name)}<small>${R.CAR_INFO[p.car].name}${p.pid === 'host' && R.net.role === 'host' ? '・房主' : ''}</small></li>`;
      }).join('') + `<li class="ai">＋ 電腦車手 ${Math.max(0, this.settings.cars - this.players.length)} 台</li>`;
      // my car and colour
      const me = this.me();
      if (me) {
        $('#cars').innerHTML = R.CARS.map((k) => `<button class="car ${me.car === k ? 'on' : ''}" data-k="${k}"><img src="assets/img/car_${k}.png" style="filter:${this.tintCss(me.color)}"><b>${R.CAR_INFO[k].name}</b><small>${R.CAR_INFO[k].desc}</small></button>`).join('');
        $('#colors').innerHTML = R.COLORS.map((c) => `<button class="sw ${me.color === c ? 'on' : ''}" data-c="${c}" style="background:${hex(c)}"></button>`).join('');
        for (const b of document.querySelectorAll('#cars .car')) b.onclick = () => this.setMine({ car: b.dataset.k });
        for (const b of document.querySelectorAll('#colors .sw')) b.onclick = () => this.setMine({ color: +b.dataset.c });
      }
      // settings
      const s = this.settings;
      $('#maps').innerHTML = R.MAP_ORDER.map((k) => `<button class="map ${s.map === k ? 'on' : ''}" data-k="${k}" ${isHost ? '' : 'disabled'}><b>${R.MAPS[k].name}</b><small>${R.MAPS[k].kindName}</small></button>`).join('');
      for (const b of document.querySelectorAll('#maps .map')) b.onclick = () => { s.map = b.dataset.k; this.pushRoom(); };
      $('#laps').innerHTML = R.MAPS[s.map].open ? '<button class="on" disabled>A→B 一趟衝到終點</button>'
        : [2, 3, 4, 5].map((n) => `<button class="${s.laps === n ? 'on' : ''}" data-n="${n}" ${isHost ? '' : 'disabled'}>${n} 圈</button>`).join('');
      for (const b of document.querySelectorAll('#laps button')) b.onclick = () => { s.laps = +b.dataset.n; this.pushRoom(); };
      $('#ncars').innerHTML = [4, 6, 8, 10, 12].map((n) => `<button class="${s.cars === n ? 'on' : ''}" data-n="${n}" ${isHost ? '' : 'disabled'}>${n} 台</button>`).join('');
      for (const b of document.querySelectorAll('#ncars button')) b.onclick = () => { s.cars = Math.max(+b.dataset.n, this.players.length); this.pushRoom(); };
      $('#start').hidden = !isHost;
      $('#start').onclick = () => this.startRace();
      $('#leave').onclick = () => { R.net.close(); this.menu(); };
    },
    tintCss(c) {
      // rough CSS stand-in for the in-game tint on the white car art
      const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510;
      let h = 0;
      if (max !== min) { const d = max - min; h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h = Math.round(h * 60); }
      return max === min ? `brightness(${0.4 + l * 0.6})` : `sepia(1) saturate(4) hue-rotate(${h - 40}deg) brightness(${0.7 + l * 0.5})`;
    },
    setMine(ch) {
      if (ch.car) localStorage.setItem('forkrace_car', ch.car);
      if (R.net.role === 'client') { R.net.send({ t: 'set', ...ch }); return; }
      Object.assign(this.me(), ch);
      this.pushRoom();
    },
    pushRoom() {
      if (R.net.role === 'host') R.net.bcast({ t: 'room', players: this.players, settings: this.settings, code: this.code });
      if (!this.racing) this.room();
    },

    // ---------------------------------------------------------------- network (lobby side)
    onNet(m, from) {
      if (R.net.role === 'host') {
        if (m.t === 'hello') {
          if (this.players.length >= MAX_HUMANS || this.racing) { R.net.to(from, { t: 'full', why: this.racing ? '比賽進行中，等這場結束再加入' : '房間滿了（最多 4 人）' }); return; }
          const used = new Set(this.players.map((p) => p.color));
          const color = R.COLORS.find((c) => !used.has(c));
          this.players.push({ pid: from, name: String(m.name || '車手').slice(0, 8), color, car: R.CAR_INFO[m.car] ? m.car : 'rally' });
          this.settings.cars = Math.max(this.settings.cars, this.players.length);
          this.pushRoom();
        } else if (m.t === 'set') {
          const p = this.players.find((x) => x.pid === from);
          if (p) { if (m.car && R.CAR_INFO[m.car]) p.car = m.car; if (R.COLORS.includes(m.color)) p.color = m.color; this.pushRoom(); }
        } else if (m.t === 'left') {
          this.players = this.players.filter((p) => p.pid !== from);
          this.pushRoom();
        }
        return;
      }
      // client
      if (m.t === 'room') {
        this.players = m.players; this.settings = m.settings; this.code = m.code;
        if (!this.racing && !this.resultsUp) this.room();
      } else if (m.t === 'start') this.launch(m);
      else if (m.t === 'toroom') { this.resultsUp = false; this.attract(); this.room(); }
      else if (m.t === 'full') { R.net.close(); this.menu(); $('#err').textContent = m.why; }
      else if (m.t === 'hostgone') { R.net.close(); this.attract(); this.menu(); $('#err').textContent = '房主離開了，房間關閉'; }
    },

    // ---------------------------------------------------------------- race
    startRace() {
      const s = this.settings, used = new Set(this.players.map((p) => p.color));
      const free = R.COLORS.filter((c) => !used.has(c));
      const names = [...R.AI_NAMES].sort(() => Math.random() - 0.5);
      const roster = this.players.map((p) => ({ name: p.name, color: p.color, car: p.car, pid: p.pid }));
      for (let i = 0; roster.length < s.cars; i++) roster.push({ name: names[i], color: free[i % free.length] ?? R.COLORS[i], car: R.CARS[Math.floor(Math.random() * 4)], pid: null });
      // shuffle the grid, but never put a person on pole
      roster.sort(() => Math.random() - 0.5);
      if (roster[0].pid && roster.length > 1) { const k = roster.findIndex((p) => !p.pid); if (k > 0) [roster[0], roster[k]] = [roster[k], roster[0]]; }
      const msg = { t: 'start', mapKey: s.map, laps: s.laps, roster };
      R.net.bcast(msg);
      this.launch(msg);
    },
    launch(m) {
      this.racing = true; this.resultsUp = false;
      document.body.classList.add('racing');
      for (const sc of document.querySelectorAll('.screen')) sc.hidden = true;
      $('#quit').hidden = false;
      const myIdx = m.roster.findIndex((p) => p.pid === R.net.myId);
      R.game.scene.stop('Race');
      R.game.scene.start('Race', { role: R.net.role, mapKey: m.mapKey, laps: m.laps, roster: m.roster, myIdx });
    },
    leaveRace() {
      if (!confirm(R.net.role === 'host' ? '離開會關掉整個房間，確定嗎？' : '離開這場比賽？')) return;
      R.net.close();
      this.attract(); this.menu();
    },
    results(rows, role) {
      this.resultsUp = true;
      this.show('results');
      $('#quit').hidden = true;
      const fmt = (t) => (t ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : '未完賽');
      $('#rows').innerHTML = rows.map((r) => `<li class="${r.me ? 'me' : ''} ${r.human ? 'human' : ''}"><span class="rk">${r.rank}</span><span class="dot" style="background:${hex(r.color)}"></span><span class="nm">${esc(r.name)}</span><span class="tm">${fmt(r.time)}</span></li>`).join('');
      const mine = rows.find((r) => r.me);
      $('#resTitle').textContent = mine ? (mine.rank === 1 ? '🏆 冠軍！' : `第 ${mine.rank} 名`) : '比賽結束';
      const host = role !== 'client';
      $('#again').hidden = !host;
      $('#toRoom').hidden = !host;
      $('#resWait').hidden = host;
      $('#again').onclick = () => this.startRace();
      $('#toRoom').onclick = () => { this.racing = false; this.resultsUp = false; R.net.bcast({ t: 'toroom' }); this.attract(); this.pushRoom(); };
      $('#resMenu').onclick = () => { R.net.close(); this.racing = false; this.resultsUp = false; this.attract(); this.menu(); };
    },
  };
})();
