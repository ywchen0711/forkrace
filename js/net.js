// 岔路狂飆 — online play over WebRTC (PeerJS). The host's browser is the room: friends join with a
// four-letter code. No server of our own; PeerJS's free broker only introduces the browsers.
'use strict';
(() => {
  const R = window.RACE;
  const PREFIX = 'forkrace-v1-';
  const RACE_MSG = new Set(['ready', 'm', 'pick', 'use', 'hzx', 'fin', 'go', 's', 'ev', 'hz+', 'hz-', 'hit', 'fx', 'end']);
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  R.net = {
    role: 'solo', peer: null, conns: new Map(), host: null, race: null, lobby: null, myId: 'host',
    send(m) { if (this.host && this.host.open) this.host.send(m); },
    bcast(m) { for (const c of this.conns.values()) if (c.open) c.send(m); },
    to(pid, m) { const c = this.conns.get(pid); if (c && c.open) c.send(m); },
    recv(m, from) {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'left') { if (this.race) this.race(m, from); if (this.lobby) this.lobby(m, from); return; }
      if (RACE_MSG.has(m.t)) { if (this.race) this.race(m, from); return; }
      if (this.lobby) this.lobby(m, from);
    },
    close() {
      try { if (this.peer) this.peer.destroy(); } catch (e) { /* already gone */ }
      this.peer = null; this.conns.clear(); this.host = null; this.role = 'solo'; this.myId = 'host';
    },
    hostRoom(onReady, onError, tries = 0) {
      this.close();
      this.role = 'host';
      const code = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
      const peer = new Peer(PREFIX + code, { debug: 0 });
      this.peer = peer;
      peer.on('open', () => onReady(code));
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id' && tries < 4) return this.hostRoom(onReady, onError, tries + 1);
        if (e.type === 'peer-unavailable') return;
        onError(e);
      });
      peer.on('connection', (conn) => {
        conn.on('open', () => { this.conns.set(conn.peer, conn); });
        conn.on('data', (d) => this.recv(d, conn.peer));
        conn.on('close', () => { if (this.conns.delete(conn.peer)) this.recv({ t: 'left' }, conn.peer); });
        conn.on('error', () => {});
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
    },
    joinRoom(code, onOpen, onError) {
      this.close();
      this.role = 'client';
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      let done = false;
      const fail = (msg) => { if (done) return; done = true; onError(msg); };
      const timer = setTimeout(() => fail('連不上這個房間（房號對嗎？房主還開著嗎？）'), 12000);
      peer.on('open', (id) => {
        this.myId = id;
        const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
        conn.on('open', () => { clearTimeout(timer); done = true; this.host = conn; onOpen(); });
        conn.on('data', (d) => this.recv(d, 'host'));
        conn.on('close', () => this.recv({ t: 'hostgone' }, 'host'));
        conn.on('error', () => fail('連線出錯了'));
      });
      peer.on('error', (e) => { clearTimeout(timer); fail(e.type === 'peer-unavailable' ? '找不到這個房號' : '連線失敗：' + e.type); });
    },
  };
})();
