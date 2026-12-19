'use strict';
/* minigames.js – Spielhalle mit Mini-Spielen (Koordinator). Eigener Bereich, unabhängig von der Karte.
   MiniGames.openHub()             → Auswahlbildschirm
   MiniGames.start(kind, {onEnd})  → result = {kind, score 0..1, stars 0..3}
   Ergebnis wird zusätzlich als Game.emit('minigame', result) gemeldet; Bestwerte in localStorage 'ht_minigames'. */
const MiniGames = (() => {
  const TAU = Math.PI * 2;
  const DEF = {
    cat:    {title: 'Katzenrettung',       icon: '🐱', time: 14, help: 'Zieh das Sprungtuch unter die fallenden Katzen!'},
    fire:   {title: 'Feuer löschen',       icon: '🔥', time: 15, help: 'Wisch über die Flammen, bevor sie sich ausbreiten!'},
    thief:  {title: 'Einbrecher schnappen', icon: '🦹', time: 14, help: 'Tippe die Einbrecher an – aber nicht die Bewohner!'},
    meteor: {title: 'Meteoritenschauer',   icon: '☄️', time: 13, help: 'Tippe die Meteore an, bevor sie einschlagen!'},
  };
  let root, cvs, ctx, W, H, dpr, g = null, raf = 0, last = 0;

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function snd(n) { try { typeof Sound !== 'undefined' && Sound.play && Sound.play(n); } catch (e) {} }

  function build() {
    root = el('div', 'mg-root mg-hidden');
    root.innerHTML = `<div class="mg-top"><div class="mg-title"></div><div class="mg-score"></div><div class="mg-time"></div>
      <button class="mg-x" aria-label="Abbrechen">✕</button></div><canvas class="mg-cvs"></canvas><div class="mg-card mg-hidden"></div>
      <div class="mg-hub mg-hidden"><div class="mg-hubhead"><h2>🎮 Spielhalle</h2><p>Mini-Spiele für Extra-Heldenpunkte</p><button class="mg-x mg-hubx">✕</button></div><div class="mg-grid"></div></div>`;
    document.body.appendChild(root);
    cvs = root.querySelector('canvas'); ctx = cvs.getContext('2d');
    root.querySelector('.mg-top .mg-x').onclick = () => finish(true);
    root.querySelector('.mg-hubx').onclick = closeHub;
    cvs.addEventListener('pointerdown', e => { if (!g || g.phase !== 'play') return; cvs.setPointerCapture(e.pointerId); const p = pos(e); g.down = true; g.px = p.x; g.py = p.y; g.onDown && g.onDown(p.x, p.y); });
    cvs.addEventListener('pointermove', e => { if (!g || g.phase !== 'play') return; const p = pos(e); g.px = p.x; g.py = p.y; g.onMove && g.onMove(p.x, p.y, g.down); });
    const up = () => { if (g) g.down = false; };
    cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
    addEventListener('resize', size);
  }
  function pos(e) { const r = cvs.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; }
  function size() {
    if (!cvs) return;
    const r = cvs.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
  }

  // ---------------------------------------------------------------- Spielhalle
  const BEST_KEY = 'ht_minigames';
  function best() { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch (e) { return {}; } }
  function setBest(kind, r) {
    const b = best(), o = b[kind] || {stars: 0, score: 0, plays: 0};
    o.plays++; if (r.score > o.score) o.score = r.score; if (r.stars > o.stars) o.stars = r.stars;
    b[kind] = o; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) {}
  }
  let hubOpts = {};
  function openHub(opts) {
    if (!root) build();
    hubOpts = opts || {};
    root.classList.remove('mg-hidden');
    root.querySelector('.mg-top').classList.add('mg-hidden');
    cvs.classList.add('mg-hidden');
    root.querySelector('.mg-card').classList.add('mg-hidden');
    const hub = root.querySelector('.mg-hub'); hub.classList.remove('mg-hidden');
    const b = best(), grid = hub.querySelector('.mg-grid'); grid.innerHTML = '';
    Object.keys(DEF).forEach(k => {
      const D = DEF[k], o = b[k] || {stars: 0, plays: 0};
      const info = hubOpts.info ? hubOpts.info(k) : '';
      const c = el('button', 'mg-tile', `<div class="mg-ico">${D.icon}</div><b>${D.title}</b><small>${D.help}</small>
        <div class="mg-best">${[1, 2, 3].map(i => `<span class="${i <= o.stars ? 'on' : ''}">★</span>`).join('')}</div>${info ? `<div class="mg-info">${info}</div>` : ''}`);
      c.onclick = () => { snd('click'); start(k, {onEnd: () => openHub(hubOpts)}); };
      grid.appendChild(c);
    });
  }
  function closeHub() { root.classList.add('mg-hidden'); root.querySelector('.mg-hub').classList.add('mg-hidden'); hubOpts.onClose && hubOpts.onClose(); }

  // ---------------------------------------------------------------- Start / Ende
  function start(kind, opts) {
    if (!DEF[kind]) kind = 'thief';
    if (!root) build();
    opts = opts || {};
    root.classList.remove('mg-hidden');
    root.querySelector('.mg-hub').classList.add('mg-hidden');
    root.querySelector('.mg-top').classList.remove('mg-hidden');
    cvs.classList.remove('mg-hidden');
    size();
    const D = DEF[kind];
    g = {kind, D, t: 0, left: D.time, phase: 'intro', hits: 0, total: 0, bad: 0, parts: [], pops: [], opts, shake: 0};
    SETUP[kind](g);
    root.querySelector('.mg-title').textContent = D.icon + ' ' + D.title;
    card(`<div class="mg-big">${D.icon}</div><h3>${D.title}</h3><p>${D.help}</p><button class="mg-go">Los geht's!</button>`);
    root.querySelector('.mg-go').onclick = () => { root.querySelector('.mg-card').classList.add('mg-hidden'); g.phase = 'play'; snd('click'); };
    last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function card(html) { const c = root.querySelector('.mg-card'); c.innerHTML = html; c.classList.remove('mg-hidden'); }
  function result() {
    const score = Math.max(0, Math.min(1, SCORE[g.kind](g)));
    const stars = score >= 0.85 ? 3 : score >= 0.6 ? 2 : score >= 0.3 ? 1 : 0;
    return {kind: g.kind, score, stars};
  }
  function finish(aborted) {
    if (!g) return;
    if (aborted) { const cb = g.opts.onEnd; close(); cb && cb({kind: null, score: 0, stars: 0, aborted: true}); return; }
    g.phase = 'end';
    const r = result();
    setBest(r.kind, r);
    let reward = '';
    try { if (typeof Game !== 'undefined') Game.emit('minigame', r); } catch (e) {}
    if (hubOpts.reward) { const v = hubOpts.reward(r); if (v) reward = `<br>Belohnung: <b>+${v}</b>`; }
    snd(r.stars ? 'solved' : 'missed');
    const st = [1, 2, 3].map(i => `<span class="${i <= r.stars ? 'on' : ''}">★</span>`).join('');
    card(`<div class="mg-stars">${st}</div><h3>${['Knapp daneben …', 'Gut gemacht!', 'Super!', 'Heldenhaft!'][r.stars]}</h3>
      <p>${g.D.icon} ${Math.round(r.score * 100)} % geschafft${reward}</p><button class="mg-go">Weiter</button>`);
    root.querySelector('.mg-go').onclick = () => { const cb = g.opts.onEnd; close(); cb && cb(r); };
  }
  function close() { cancelAnimationFrame(raf); root.classList.add('mg-hidden'); g = null; }

  function loop(now) {
    if (!g) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (g.phase === 'play') {
      g.t += dt; g.left -= dt;
      UPDATE[g.kind](g, dt);
      if (g.left <= 0) { g.left = 0; finish(false); }
    }
    draw(dt);
    root.querySelector('.mg-time').textContent = '⏱ ' + Math.ceil(g ? g.left : 0);
    if (g) root.querySelector('.mg-score').textContent = SCORETXT[g.kind](g);
    raf = requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- Zeichen-Helfer
  function rr(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
  function circ(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); }
  function burst(x, y, c, n) { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = 60 + Math.random() * 160; g.parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, t: 0.5 + Math.random() * 0.4, c}); } }
  function pop(x, y, text, c) { g.pops.push({x, y, text, c: c || '#ffd23f', t: 0.9}); }
  function sky(a, b) { const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, a); gr.addColorStop(1, b); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
  function skyline(y, col) {
    ctx.fillStyle = col; let x = 0, k = 0;
    while (x < W) { const w = 40 + ((k * 37) % 50), h = 40 + ((k * 53) % 90); ctx.fillRect(x, y - h, w, h + 400); x += w + 4; k++; }
  }
  function hero(x, y, s, c1, c2) { // kleine Heldenfigur (frontal)
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = c2; ctx.beginPath(); ctx.moveTo(-9, -14); ctx.quadraticCurveTo(-16, 8, -12, 20); ctx.lineTo(12, 20); ctx.quadraticCurveTo(16, 8, 9, -14); ctx.fill();
    ctx.fillStyle = c1; rr(-8, -14, 16, 24, 6); ctx.fill();
    ctx.fillStyle = '#2b2f6b'; rr(-7, 8, 6, 12, 3); ctx.fill(); rr(1, 8, 6, 12, 3); ctx.fill();
    ctx.fillStyle = '#f1c7a1'; circ(0, -22, 8); ctx.fill();
    ctx.fillStyle = '#1a1f4d'; rr(-8, -25, 16, 5, 2.5); ctx.fill();
    ctx.fillStyle = '#fff'; circ(-3.5, -22.5, 1.4); ctx.fill(); circ(3.5, -22.5, 1.4); ctx.fill();
    ctx.restore();
  }
  function cat(x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.scale(s, s);
    ctx.fillStyle = '#f29d4b'; ctx.beginPath(); ctx.ellipse(0, 6, 11, 8, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f29d4b'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(10, 8); ctx.quadraticCurveTo(20, 2, 16, -8); ctx.stroke();
    circ(0, -6, 9); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-8, -10); ctx.lineTo(-6, -19); ctx.lineTo(-1, -13); ctx.moveTo(8, -10); ctx.lineTo(6, -19); ctx.lineTo(1, -13); ctx.fill();
    ctx.strokeStyle = '#d97a2a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-3, -14); ctx.lineTo(-2, -10); ctx.moveTo(3, -14); ctx.lineTo(2, -10); ctx.stroke();
    ctx.fillStyle = '#fff'; circ(-3.5, -6, 2.4); ctx.fill(); circ(3.5, -6, 2.4); ctx.fill();
    ctx.fillStyle = '#222'; circ(-3.5, -6, 1.2); ctx.fill(); circ(3.5, -6, 1.2); ctx.fill();
    ctx.fillStyle = '#e46a7a'; circ(0, -2.5, 1.2); ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- 1) Katzenrettung
  const SETUP = {}, UPDATE = {}, DRAW = {}, SCORE = {}, SCORETXT = {};
  SETUP.cat = g => { g.netX = W / 2; g.cats = []; g.next = 0.6; g.missed = 0; g.onMove = x => { g.netX = x; }; g.onDown = x => { g.netX = x; }; };
  UPDATE.cat = (g, dt) => {
    g.next -= dt;
    if (g.next <= 0 && g.left > 1.5) {
      const fromLeft = Math.random() < 0.5;
      g.cats.push({x: fromLeft ? W * 0.12 : W * 0.88, y: H * 0.28, vx: (fromLeft ? 1 : -1) * (40 + Math.random() * W * 0.28), vy: -120 - Math.random() * 80, rot: 0, vr: (Math.random() - 0.5) * 6});
      g.total++; g.next = Math.max(0.55, 1.4 - g.t * 0.06) * (0.7 + Math.random() * 0.6);
    }
    const netY = H - 46, half = 52;
    g.cats.forEach(c => {
      c.vy += 260 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
      if (c.x < 20 || c.x > W - 20) c.vx *= -1;
      if (!c.done && c.vy > 0 && c.y > netY - 14 && c.y < netY + 6 && Math.abs(c.x - g.netX) < half) {
        c.done = 'ok'; g.hits++; c.vy = -260; c.vx = (c.x < W / 2 ? 1 : -1) * 140; burst(c.x, c.y, '#ffd23f', 12); pop(c.x, c.y - 20, '+1 🐱'); snd('arrive');
      }
      if (!c.done && c.y > H + 20) { c.done = 'miss'; g.missed++; g.shake = 0.25; snd('missed'); }
    });
    g.cats = g.cats.filter(c => !(c.done === 'ok' && c.y < -40) && !(c.done === 'miss'));
    g.cats.forEach(c => { if (c.done === 'ok' && (c.x < -30 || c.x > W + 30 || c.y > H + 30)) c.gone = true; });
    g.cats = g.cats.filter(c => !c.gone);
  };
  DRAW.cat = g => {
    sky('#7fc8f0', '#d8f1ff'); skyline(H - 30, '#b9d6ea');
    ctx.fillStyle = '#8fd07a'; ctx.fillRect(0, H - 30, W, 30);
    [W * 0.09, W * 0.91].forEach(x => { // Bäume
      ctx.fillStyle = '#7a5232'; rr(x - 8, H * 0.3, 16, H * 0.7, 6); ctx.fill();
      ctx.fillStyle = '#3f9b4a'; circ(x, H * 0.28, 52); ctx.fill(); ctx.fillStyle = '#5cbf5e'; circ(x - 18, H * 0.22, 32); ctx.fill(); circ(x + 22, H * 0.3, 28); ctx.fill();
    });
    g.cats.forEach(c => cat(c.x, c.y, 1.3, c.rot));
    // Sprungtuch mit zwei Helden
    const netY = H - 46, x = g.netX;
    hero(x - 64, netY + 8, 1, '#ffd23f', '#1fb6c9'); hero(x + 64, netY + 8, 1, '#a3a7b8', '#e0762f');
    ctx.fillStyle = '#ff5d6c'; ctx.beginPath(); ctx.ellipse(x, netY, 56, 9, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, netY, 40, 6, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, netY, 20, 3, 0, 0, TAU); ctx.stroke();
  };
  SCORE.cat = g => g.total ? g.hits / g.total : 0;
  SCORETXT.cat = g => `🐱 ${g.hits}/${g.total}`;

  // ---------------------------------------------------------------- 2) Feuer löschen
  SETUP.fire = g => {
    g.cols = 4; g.rows = 3; g.win = [];
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) g.win.push({r, c, f: 0});
    g.next = 0.3; g.burnSum = 0; g.samples = 0; g.drops = [];
    const douse = (x, y) => { g.drops.push({x, y, t: 0.35}); g.win.forEach(w => { const b = winBox(g, w); if (x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 14 && y < b.y + b.h + 8 && w.f > 0) { w.f = Math.max(0, w.f - 0.22); if (w.f === 0) { g.hits++; pop(b.x + b.w / 2, b.y, '💧', '#8fe3ff'); } } }); };
    g.onDown = douse; g.onMove = (x, y, down) => { if (down) douse(x, y); };
  };
  function winBox(g, w) {
    const bw = Math.min(W * 0.62, 520), bx = (W - bw) / 2, by = 54, bh = H - by - 26;
    const cw = bw / g.cols, ch = bh / g.rows;
    return {x: bx + w.c * cw + cw * 0.18, y: by + w.r * ch + ch * 0.2, w: cw * 0.64, h: ch * 0.6};
  }
  UPDATE.fire = (g, dt) => {
    g.next -= dt;
    if (g.next <= 0) { const cold = g.win.filter(w => w.f === 0); if (cold.length) { cold[Math.floor(Math.random() * cold.length)].f = 0.15; g.total++; } g.next = Math.max(0.5, 1.3 - g.t * 0.05); }
    g.win.forEach(w => {
      if (w.f <= 0) return;
      w.f = Math.min(1, w.f + dt * (0.09 + g.t * 0.006));
      if (w.f >= 1 && Math.random() < dt * 0.8) { // springt über
        const n = g.win.filter(o => o.f === 0 && Math.abs(o.r - w.r) + Math.abs(o.c - w.c) === 1);
        if (n.length) { n[Math.floor(Math.random() * n.length)].f = 0.2; g.total++; }
      }
    });
    g.burnSum += g.win.reduce((a, w) => a + w.f, 0) / g.win.length; g.samples++;
    g.drops.forEach(d => d.t -= dt); g.drops = g.drops.filter(d => d.t > 0);
  };
  DRAW.fire = g => {
    sky('#2a1f3f', '#f08a6b'); skyline(H - 20, '#3a2c55');
    const bw = Math.min(W * 0.62, 520), bx = (W - bw) / 2, by = 54;
    ctx.fillStyle = '#f3dcc0'; rr(bx, by, bw, H - by, 10); ctx.fill();
    ctx.fillStyle = '#d9634c'; ctx.beginPath(); ctx.moveTo(bx - 14, by + 4); ctx.lineTo(W / 2, by - 30); ctx.lineTo(bx + bw + 14, by + 4); ctx.fill();
    g.win.forEach(w => {
      const b = winBox(g, w);
      ctx.fillStyle = w.f > 0 ? '#4a1a10' : '#7fb3d9'; rr(b.x, b.y, b.w, b.h, 6); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; rr(b.x, b.y, b.w, b.h, 6); ctx.stroke();
      if (w.f > 0) { // Flammen
        const cx = b.x + b.w / 2, base = b.y + b.h, s = 0.4 + w.f * 0.9;
        for (let k = 0; k < 3; k++) {
          const fl = Math.sin(g.t * 12 + k * 2 + w.c) * 4, hh = (b.h * 0.9 + 18) * s * (k === 1 ? 1 : 0.75), ww = b.w * 0.28 * s;
          const ox = (k - 1) * b.w * 0.22;
          ctx.fillStyle = k === 1 ? '#ffb02e' : '#ff5a36';
          ctx.beginPath(); ctx.moveTo(cx + ox - ww, base); ctx.quadraticCurveTo(cx + ox - ww, base - hh * 0.5, cx + ox + fl, base - hh); ctx.quadraticCurveTo(cx + ox + ww, base - hh * 0.5, cx + ox + ww, base); ctx.fill();
        }
        ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.ellipse(cx, base - 8 * s, b.w * 0.12 * s, 10 * s, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgba(80,70,80,${0.25 * w.f})`; circ(cx + Math.sin(g.t * 2 + w.r) * 6, b.y - 14 - (g.t * 20 % 20), 12 * s); ctx.fill();
      }
    });
    // Wasserstrahl vom Helden zum Finger
    const hx = 46, hy = H - 40;
    hero(hx, hy, 1.15, '#2f8cff', '#3de0d0');
    if (g.down && g.phase === 'play') {
      ctx.strokeStyle = 'rgba(143,227,255,.85)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx + 10, hy - 26); ctx.quadraticCurveTo((hx + g.px) / 2, Math.min(hy, g.py) - 60, g.px, g.py); ctx.stroke();
    }
    g.drops.forEach(d => { ctx.fillStyle = `rgba(143,227,255,${d.t * 2})`; circ(d.x, d.y, 16 * (1.2 - d.t)); ctx.fill(); });
  };
  SCORE.fire = g => g.samples ? 1 - (g.burnSum / g.samples) * 2.2 : 0;
  SCORETXT.fire = g => `🔥 ${g.win.filter(w => w.f > 0).length} brennen · 💧 ${g.hits}`;

  // ---------------------------------------------------------------- 3) Einbrecher schnappen
  SETUP.thief = g => {
    g.cols = 4; g.rows = 2; g.slots = []; for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) g.slots.push({r, c, who: null, t: 0, life: 0});
    g.next = 0.5; g.missed = 0;
    g.onDown = (x, y) => {
      g.slots.forEach(s => { if (!s.who) return; const b = thiefBox(g, s);
        if (x > b.x && x < b.x + b.w && y > b.y - 10 && y < b.y + b.h) {
          if (s.who === 'thief') { g.hits++; burst(b.x + b.w / 2, b.y + b.h / 2, '#ffd23f', 14); pop(b.x + b.w / 2, b.y, '+1 🦹'); snd('arrive'); }
          else { g.bad++; g.shake = 0.3; pop(b.x + b.w / 2, b.y, 'Ups! −1', '#ff5d6c'); snd('poor'); }
          s.who = null;
        } });
    };
  };
  function thiefBox(g, s) {
    const bw = Math.min(W * 0.8, 640), bx = (W - bw) / 2, by = 70, bh = H - by - 40, cw = bw / g.cols, ch = bh / g.rows;
    return {x: bx + s.c * cw + cw * 0.14, y: by + s.r * ch + ch * 0.14, w: cw * 0.72, h: ch * 0.72};
  }
  UPDATE.thief = (g, dt) => {
    g.next -= dt;
    if (g.next <= 0) {
      const free = g.slots.filter(s => !s.who);
      if (free.length) { const s = free[Math.floor(Math.random() * free.length)]; s.who = Math.random() < 0.72 ? 'thief' : 'civil'; s.life = Math.max(0.7, 1.4 - g.t * 0.05); s.t = 0; if (s.who === 'thief') g.total++; }
      g.next = Math.max(0.35, 0.9 - g.t * 0.035) * (0.7 + Math.random() * 0.6);
    }
    g.slots.forEach(s => { if (!s.who) return; s.t += dt; if (s.t >= s.life) { if (s.who === 'thief') g.missed++; s.who = null; } });
  };
  DRAW.thief = g => {
    sky('#141b45', '#3b3474');
    for (let k = 0; k < 40; k++) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect((k * 97) % W, (k * 53) % (H * 0.5), 2, 2); }
    const bw = Math.min(W * 0.8, 640), bx = (W - bw) / 2;
    ctx.fillStyle = '#5c4a7a'; rr(bx - 10, 56, bw + 20, H, 10); ctx.fill();
    g.slots.forEach(s => {
      const b = thiefBox(g, s);
      ctx.fillStyle = s.who ? '#ffe9a8' : '#2a2350'; rr(b.x, b.y, b.w, b.h, 8); ctx.fill();
      if (s.who) {
        const up = Math.min(1, s.t / 0.12) * Math.min(1, (s.life - s.t) / 0.12), cx = b.x + b.w / 2, cy = b.y + b.h - (b.h * 0.55) * up;
        ctx.save(); rr(b.x, b.y, b.w, b.h, 8); ctx.clip();
        if (s.who === 'thief') {
          ctx.fillStyle = '#2a2a3a'; rr(cx - 22, cy + 10, 44, 40, 12); ctx.fill();
          ctx.fillStyle = '#e6b894'; circ(cx, cy, 18); ctx.fill();
          ctx.fillStyle = '#1a1a24'; rr(cx - 19, cy - 6, 38, 9, 4); ctx.fill();
          ctx.fillStyle = '#fff'; circ(cx - 7, cy - 2, 2.5); ctx.fill(); circ(cx + 7, cy - 2, 2.5); ctx.fill();
          ctx.fillStyle = '#c33'; rr(cx - 19, cy - 20, 38, 12, 6); ctx.fill();
          ctx.fillStyle = '#c9a66b'; circ(cx + 26, cy + 26, 12); ctx.fill(); ctx.fillStyle = '#333'; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('$', cx + 26, cy + 30);
        } else {
          ctx.fillStyle = '#6fb3e0'; rr(cx - 22, cy + 10, 44, 40, 12); ctx.fill();
          ctx.fillStyle = '#f1c7a1'; circ(cx, cy, 18); ctx.fill();
          ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.arc(cx, cy - 4, 18, Math.PI, 0); ctx.fill();
          ctx.fillStyle = '#222'; circ(cx - 6, cy, 2); ctx.fill(); circ(cx + 6, cy, 2); ctx.fill();
          ctx.strokeStyle = '#a33'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy + 6, 6, 0.2, Math.PI - 0.2); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.strokeStyle = '#d7c9ef'; ctx.lineWidth = 3; rr(b.x, b.y, b.w, b.h, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.x + b.w / 2, b.y); ctx.lineTo(b.x + b.w / 2, b.y + b.h * 0.25); ctx.stroke();
    });
  };
  SCORE.thief = g => g.total ? (g.hits - g.bad) / g.total : 0;
  SCORETXT.thief = g => `🦹 ${g.hits}/${g.total}` + (g.bad ? ` · ❌ ${g.bad}` : '');

  // ---------------------------------------------------------------- 4) Meteoritenschauer
  SETUP.meteor = g => {
    g.rocks = []; g.next = 0.4; g.impacts = [];
    g.onDown = (x, y) => {
      let hit = false;
      g.rocks.forEach(m => { if (!m.dead && Math.hypot(x - m.x, y - m.y) < m.r + 22) { m.dead = true; hit = true; g.hits++; burst(m.x, m.y, '#ffb02e', 18); pop(m.x, m.y - 16, '+1 ☄️'); snd('arrive'); } });
      if (!hit) g.drops = (g.drops || 0) + 1;
    };
  };
  UPDATE.meteor = (g, dt) => {
    g.next -= dt;
    if (g.next <= 0 && g.left > 1.2) {
      const x = W * (0.15 + Math.random() * 0.85);
      g.rocks.push({x, y: -20, vx: -(30 + Math.random() * 70), vy: 70 + Math.random() * 40 + g.t * 7, r: 14 + Math.random() * 10, spin: Math.random() * TAU});
      g.total++; g.next = Math.max(0.42, 1.1 - g.t * 0.05) * (0.7 + Math.random() * 0.6);
    }
    g.rocks.forEach(m => {
      if (m.dead) return; m.x += m.vx * dt; m.y += m.vy * dt; m.spin += dt * 3;
      if (m.y > H - 34) { m.dead = true; m.hitGround = true; g.shake = 0.35; g.impacts.push({x: m.x, t: 1}); burst(m.x, H - 34, '#ff7a1a', 16); snd('missed'); }
    });
    g.rocks = g.rocks.filter(m => !m.dead);
    g.impacts.forEach(i => i.t -= dt * 0.5); g.impacts = g.impacts.filter(i => i.t > 0);
  };
  DRAW.meteor = g => {
    sky('#05061a', '#2b1a55');
    for (let k = 0; k < 60; k++) { ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(g.t + k))})`; ctx.fillRect((k * 131) % W, (k * 71) % (H * 0.7), 2, 2); }
    skyline(H - 30, '#1d2148'); ctx.fillStyle = '#14173a'; ctx.fillRect(0, H - 34, W, 34);
    g.impacts.forEach(i => { ctx.fillStyle = `rgba(255,122,26,${i.t * 0.5})`; ctx.beginPath(); ctx.ellipse(i.x, H - 34, 40, 10, 0, 0, TAU); ctx.fill(); });
    g.rocks.forEach(m => {
      const ang = Math.atan2(m.vy, m.vx);
      const tg = ctx.createLinearGradient(m.x, m.y, m.x - Math.cos(ang) * 90, m.y - Math.sin(ang) * 90);
      tg.addColorStop(0, 'rgba(255,176,46,.8)'); tg.addColorStop(1, 'rgba(255,90,54,0)');
      ctx.fillStyle = tg; ctx.beginPath();
      ctx.moveTo(m.x + Math.cos(ang + 1.57) * m.r, m.y + Math.sin(ang + 1.57) * m.r);
      ctx.lineTo(m.x - Math.cos(ang) * 90, m.y - Math.sin(ang) * 90);
      ctx.lineTo(m.x + Math.cos(ang - 1.57) * m.r, m.y + Math.sin(ang - 1.57) * m.r); ctx.fill();
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.spin);
      ctx.fillStyle = '#6b5a52'; ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, rr2 = m.r * (0.8 + 0.2 * Math.sin(k * 3)); ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); } ctx.fill();
      ctx.fillStyle = '#4a3c36'; circ(m.r * 0.3, -m.r * 0.2, m.r * 0.25); ctx.fill(); circ(-m.r * 0.35, m.r * 0.3, m.r * 0.18); ctx.fill();
      ctx.restore();
    });
    hero(W - 50, H - 44, 1.15, '#fff1b8', '#ffb703');
  };
  SCORE.meteor = g => g.total ? g.hits / g.total : 0;
  SCORETXT.meteor = g => `☄️ ${g.hits}/${g.total}`;

  // ---------------------------------------------------------------- Zeichnen (gemeinsam)
  function draw(dt) {
    if (!g) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (g.shake > 0) { g.shake -= dt; ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8); }
    DRAW[g.kind](g);
    for (let k = g.parts.length - 1; k >= 0; k--) { const p = g.parts[k]; p.t -= dt; if (p.t <= 0) { g.parts.splice(k, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c; circ(p.x, p.y, 3); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.font = '900 17px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center';
    for (let k = g.pops.length - 1; k >= 0; k--) { const p = g.pops[k]; p.t -= dt; if (p.t <= 0) { g.pops.splice(k, 1); continue; }
      p.y -= 40 * dt; ctx.globalAlpha = Math.min(1, p.t * 2); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.c; ctx.fillText(p.text, p.x, p.y); }
    ctx.globalAlpha = 1;
  }

  return {start, openHub, closeHub, best, kinds: Object.keys(DEF), defs: DEF, isOpen: () => !!g};
})();
