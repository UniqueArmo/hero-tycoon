'use strict';
/* ui.js – Startbildschirm, Vollbild, HUD, Menüs, Helden-Profil, Einstellungen, Eingabe (UI-Agent) */
const UI_VERSION = '4.0';

// ==== Hilfen: Speicher, Einstellungen, Haptik, Ton
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const Settings = Object.assign({sound: true, music: true, haptics: true}, store.get('ht_settings', {}));
const snd = () => (typeof Sound !== 'undefined' ? Sound : window.Sound) || null;
function applySound() {
  const So = snd(); if (!So) return;
  try { So.setMuted?.(!Settings.sound); So.setMusic?.(Settings.music); } catch (e) {}
}
function saveSettings() { store.set('ht_settings', Settings); applySound(); }
function buzz(ms) { if (Settings.haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }
function click() { buzz(8); try { snd()?.play?.('click'); } catch (e) {} }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const pct = (a, b) => Math.max(0, Math.min(100, b ? a / b * 100 : 100));
const safe = (fn, d) => { try { return fn(); } catch (e) { return d; } };

// ==== Plattform & Vollbild
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
const canFullscreen = () => { const el = document.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen); };
function enterFullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req || fsElement()) { lockLandscape(); return; }
  try {
    const p = req.call(el, {navigationUI: 'hide'});
    if (p && p.then) p.then(lockLandscape, () => {}); else setTimeout(lockLandscape, 300);
  } catch (e) {}
}
function exitFullscreen() { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex && fsElement()) try { const p = ex.call(document); p && p.catch && p.catch(() => {}); } catch (e) {} }
function lockLandscape() { try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); p && p.catch && p.catch(() => {}); } catch (e) {} }
function toggleFullscreen() {
  if (fsElement()) { exitFullscreen(); return; }
  if (canFullscreen()) enterFullscreen();
  else if (isIOS && !isStandalone()) showIOSGuide(false);
  else toast(isStandalone() ? '⛶ Läuft bereits im Vollbild' : '⛶ Vollbild wird hier nicht unterstützt');
}
['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => { setTimeout(resize, 80); if ($('setFs')) refreshSettings(); }));

// ==== Startbildschirm
let started = false;
function initStart() {
  const heroes = $('startHeroes');
  if (heroes && typeof portraitSVG === 'function') heroes.innerHTML = [0, 1, 2, 3, 4].map(i => `<div class="sh" style="--d:${i * 0.25}s">${portraitSVG(i, !(S.heroes[i] && S.heroes[i].own))}</div>`).join('');
  if (S.total > 0) {
    $('startStats').innerHTML = `<span>⭐ ${fmt(S.pts)}</span><span>👥 ${fmt(S.rescued)} gerettet</span><span>🏅 ${esc(rankName())}</span>`;
    $('playBtn').innerHTML = '▶ Weiterspielen';
  }
  $('verTag').textContent = 'Version ' + UI_VERSION;
  // Hinweis „Als App installieren“ nur dort, wo es Sinn hat
  $('installBtn').classList.toggle('hidden', !(isIOS && !isStandalone()));
  $('playBtn').onclick = () => {
    click();
    if (isIOS && !isStandalone() && !store.get('ht_iosHint', false)) { showIOSGuide(true); return; }
    enterGame();
  };
  $('installBtn').onclick = () => { click(); showIOSGuide(true); };
  $('guideClose').onclick = () => { click(); store.set('ht_iosHint', true); hideIOSGuide(); if (!started && $('iosGuide').dataset.fromStart === '1') enterGame(); };
  $('guideOk').onclick = () => { click(); store.set('ht_iosHint', true); hideIOSGuide(); };
}
function enterGame() {
  if (!canFullscreen() || isStandalone()) lockLandscape(); else enterFullscreen();
  applySound();
  try { snd()?.unlock?.(); snd()?.resume?.(); } catch (e) {}
  started = true;
  const st = $('start');
  st.classList.add('leave');
  setTimeout(() => { st.classList.add('hidden'); }, 520);
  document.body.classList.add('playing');
  Game.emit('start', {});
  setTimeout(resize, 120);
}
function showIOSGuide(fromStart) {
  const g = $('iosGuide');
  g.dataset.fromStart = fromStart ? '1' : '0';
  $('guideClose').textContent = fromStart && !started ? 'Trotzdem im Browser spielen' : 'Schließen';
  $('guideOk').classList.toggle('hidden', !!(fromStart && !started));
  g.classList.remove('hidden');
  if (started) $('start').classList.add('guideOnly');
  if (started) $('start').classList.remove('hidden', 'leave');
}
function hideIOSGuide() {
  $('iosGuide').classList.add('hidden');
  if (started) { $('start').classList.add('hidden'); $('start').classList.remove('guideOnly'); }
}

// ==== Menü-Panel
let tab = null;
const TABS = {
  rooms: ['🏗️', 'Räume der Zentrale', 'Baue aus, um mehr Menschen zu retten'],
  heroes: ['🦸', 'Helden', 'Rekrutieren, trainieren, Profile ansehen'],
  gear: ['🧰', 'Ausrüstung', 'Schaltet neue Notrufe & Boni frei'],
  city: ['🗺️', 'Stadt & Viertel', 'Deine Stadt wächst mit dir'],
};
function openTab(t) {
  if (tab === t) { closePanel(); return; }
  click();
  tab = t; $('panel').classList.remove('closed'); document.body.classList.add('panel-open');
  document.querySelectorAll('#dock button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  const T = TABS[t] || ['', t, ''];
  $('panelIcon').textContent = T[0]; $('panelTitle').textContent = T[1]; $('panelSub').textContent = T[2];
  $('list').scrollTop = 0;
  render();
}
function closePanel() {
  if (tab) click();
  tab = null; $('panel').classList.add('closed'); document.body.classList.remove('panel-open');
  document.querySelectorAll('#dock button').forEach(b => b.classList.remove('active'));
}
let rowRefs = [], statusRefs = [];
/* Karte im Menü. o = {icon, bg, title, tag, sub, lock, prog:[l,max], btnSmall, btnBig, state, cost, onBuy, onRow} */
function card(o) {
  const el = document.createElement('div');
  el.className = 'row' + (o.lock ? ' locked' : '') + (o.state === 'done' ? ' maxed' : '') + (o.onRow ? ' tappable' : '');
  const prog = o.prog ? `<div class="bar"><i style="width:${pct(o.prog[0], o.prog[1])}%"></i></div>` : '';
  el.innerHTML = `<div class="ico" style="background:${o.bg || 'rgba(255,255,255,.07)'}">${o.icon}${o.lv ? `<span class="lv">${o.lv}</span>` : ''}</div>
    <div class="mid"><div class="ttl"><b>${o.title}</b>${o.tag ? `<em>${o.tag}</em>` : ''}</div>
      ${o.sub ? `<small>${o.sub}</small>` : ''}${o.lock ? `<small class="why">🔒 ${o.lock}</small>` : ''}${prog}</div>
    ${o.btnBig != null ? `<button class="btn ${o.state || ''}"><small>${o.btnSmall || ''}</small><b>${o.btnBig}</b></button>` : ''}`;
  const btn = el.querySelector('.btn');
  if (btn && o.onBuy) btn.onclick = ev => { ev.stopPropagation(); if (btn.classList.contains('done')) return; o.onBuy(); };
  if (o.onRow) el.onclick = () => { click(); o.onRow(); };
  $('list').appendChild(el);
  if (btn && o.cost && o.state !== 'done' && !o.lock) rowRefs.push({btn, cost: o.cost});
  return {el, btn};
}
function section(t) { const d = document.createElement('div'); d.className = 'section'; d.textContent = t; $('list').appendChild(d); }
function info(html) { const d = document.createElement('div'); d.className = 'info'; d.innerHTML = html; $('list').appendChild(d); }
const change = (a, b) => `<span class="was">${a}</span><span class="arr">→</span><span class="up">${b}</span>`;
const STATUS = {idle: ['🟢', 'Bereit'], out: ['✈️', 'Unterwegs'], work: ['🦸', 'Im Einsatz'], back: ['↩️', 'Rückflug']};
function heroStatus(i) {
  const h = rt[i]; if (!h) return '';
  const s = STATUS[h.st] || ['•', h.st];
  const inc = h.inc && TYPES[h.inc.type] ? ` · ${TYPES[h.inc.type].icon} ${TYPES[h.inc.type].name}` : '';
  return `${s[0]} ${s[1]}${h.st === 'idle' ? '' : inc}`;
}
const nextLockedHero = () => HEROES.findIndex((_, i) => !S.heroes[i].own);

function render() {
  if (!tab) return;
  const list = $('list'), sc = list.scrollTop;
  list.innerHTML = ''; rowRefs = []; statusRefs = [];
  if (tab === 'rooms') {
    const tot = ROOMS.reduce((a, r) => a + S.rooms[r.id], 0), max = ROOMS.reduce((a, r) => a + r.max, 0);
    info(`<div class="sum"><span>🏢 Ausbau der Zentrale</span><b>${tot}/${max}</b></div><div class="bar big"><i style="width:${pct(tot, max)}%"></i></div>`);
    ROOMS.forEach(r => {
      const l = S.rooms[r.id], mx = l >= r.max;
      const sub = mx ? `<span class="up">${r.eff(l)}</span>` : l ? change(r.eff(l), r.eff(l + 1)) : `Neu: <span class="up">${r.eff(1)}</span>`;
      card({icon: r.icon, lv: l ? 'Lv ' + l : 'neu', bg: `linear-gradient(145deg,${shade(r.color, -0.1)},${shade(r.color, -0.45)})`,
        title: r.name, tag: `Stufe ${l}/${r.max}`, sub, prog: [l, r.max],
        btnSmall: mx ? 'Maximal' : (l ? 'Ausbauen' : 'Bauen'), btnBig: mx ? '✓' : fmt(roomCost(r)) + ' ⭐', state: mx ? 'done' : '',
        cost: () => roomCost(r), onBuy: () => buyRoom(r)});
    });
  } else if (tab === 'heroes') {
    const cap = capacity(), own = ownedCount();
    info(`<div class="sum"><span>🛏️ Heldenplätze im Quartier</span><b>${own}/${cap}</b></div><div class="bar big"><i style="width:${pct(own, cap)}%"></i></div>`);
    HEROES.forEach((H0, i) => {
      const st = S.heroes[i];
      if (!st.own) return;
      const mx = st.lvl >= 20;
      const r = card({icon: portraitSVG(i), lv: 'Lv ' + st.lvl, title: esc(H0.name), tag: esc(H0.power),
        sub: `<span class="stat" data-h="${i}">${heroStatus(i)}</span>`, prog: [st.lvl, 20],
        btnSmall: mx ? 'Maximal' : 'Trainieren', btnBig: mx ? '✓' : fmt(trainCost(i)) + ' ⭐', state: mx ? 'done' : '',
        cost: () => trainCost(i), onBuy: () => train(i), onRow: () => heroProfile(i)});
      statusRefs.push({el: r.el.querySelector('.stat'), i});
    });
    const n = nextLockedHero();
    if (n >= 0) {
      section('Neue Helden');
      const full = own >= cap, H0 = HEROES[n];
      card({icon: portraitSVG(n), title: esc(H0.name), tag: esc(H0.power), sub: full ? '' : 'Will deinem Team beitreten!',
        lock: full ? `Kein Platz – Quartier auf Stufe ${S.rooms.quartier + 1} ausbauen` : '',
        btnSmall: 'Rekrutieren', btnBig: fmt(RECRUIT[n]) + ' ⭐', state: full ? 'off' : '',
        cost: full ? null : () => RECRUIT[n], onBuy: () => recruit(n), onRow: () => heroProfile(n)});
      for (let k = n + 1; k < Math.min(HEROES.length, n + 3); k++)
        card({icon: portraitSVG(k, true), title: '???', tag: 'Geheim', lock: `Erst ${esc(HEROES[k - 1].name)} rekrutieren`, btnSmall: '', btnBig: '🔒', state: 'off'});
      const rest = HEROES.length - Math.min(HEROES.length, n + 3);
      if (rest > 0) info(`Noch ${rest} weitere geheime Helden warten …`);
    }
  } else if (tab === 'gear') {
    const ws = R('werkstatt'), have = GEAR.filter(g => S.gear[g.id]).length;
    info(`<div class="sum"><span>🔧 Werkstatt Stufe ${ws} · Ausrüstung</span><b>${have}/${GEAR.length}</b></div><div class="bar big"><i style="width:${pct(have, GEAR.length)}%"></i></div>`);
    GEAR.forEach(g => {
      const own = S.gear[g.id], need = ws < g.ws;
      const sub = g.type != null && TYPES[g.type] ? `Neue Notrufe: <span class="up">${TYPES[g.type].icon} ${TYPES[g.type].name}</span>` : `<span class="up">${g.desc || ''}</span>`;
      card({icon: g.icon, bg: own ? 'linear-gradient(145deg,#1f8f66,#0f5a43)' : need ? 'rgba(255,255,255,.05)' : 'linear-gradient(145deg,#4a3cb0,#2a2270)',
        title: g.name, tag: own ? 'Vorhanden' : `Werkstatt ${g.ws}`, sub, lock: need && !own ? `Benötigt Werkstatt Stufe ${g.ws} (jetzt ${ws})` : '',
        btnSmall: own ? 'Vorhanden' : need ? 'Gesperrt' : 'Kaufen', btnBig: own ? '✓' : fmt(g.cost) + ' ⭐', state: own ? 'done' : need ? 'off' : '',
        cost: () => g.cost, onBuy: () => buyGear(g)});
    });
  } else if (tab === 'city') {
    const nx = RANKS.find(r => S.rescued < r[0]), cur = RANKS.filter(r => S.rescued >= r[0]).pop();
    const st = document.createElement('div'); st.className = 'stats';
    st.innerHTML = `<div class="rankHead"><span>🏅</span><div><b>${esc(rankName())}</b><small>${nx ? `Nächster Rang: ${esc(nx[1])} bei ${fmt(nx[0])} 👥` : 'Höchster Rang erreicht!'}</small></div></div>
      <div class="bar big"><i style="width:${nx ? pct(S.rescued - cur[0], nx[0] - cur[0]) : 100}%"></i></div>
      <div class="grid"><span>👥 Gerettet</span><b>${fmt(S.rescued)}</b><span>✅ Notrufe gelöst</span><b>${fmt(S.solved)}</b>
      <span>⭐ Gesamt verdient</span><b>${fmt(S.total)}</b><span>📈 Pro Minute</span><b>${fmt(rate())}</b></div>`;
    $('list').appendChild(st);
    section('Viertel');
    DISTRICTS.forEach((D, k) => {
      const own = S.districts[k];
      card({icon: '🏙️', bg: `linear-gradient(145deg,${D.roof},${shade(D.wall2 || D.wall, -0.35)})`, title: D.name, tag: `×${D.mult} ⭐`,
        sub: k === 0 ? 'Startviertel' : own ? '<span class="up">Unter deinem Schutz</span>' : `Notrufe hier bringen <span class="up">×${D.mult} ⭐</span> und es gibt mehr Einsätze`,
        btnSmall: own ? 'Geschützt' : 'Freischalten', btnBig: own ? '✓' : fmt(D.cost) + ' ⭐', state: own ? 'done' : '',
        cost: () => D.cost, onBuy: () => buyDistrict(k)});
    });
    section('Notruf-Arten');
    TYPES.forEach((T, k) => {
      const u = typeUnlocked(k), g = GEAR.find(x => x.type === k);
      card({icon: T.icon, title: T.name, tag: u ? `${T.ppl} 👥` : '', sub: u ? `${T.ppl} Menschen · ${fmt(T.rew * ptsMult())} ⭐ Grundwert` : '',
        lock: u ? '' : g ? `Benötigt ${g.icon} ${g.name}` : 'Noch keine Ausrüstung dafür', btnBig: u ? '✓' : '🔒', state: u ? 'done' : 'off'});
    });
  }
  list.scrollTop = sc;
  updateUI(true);
}

// ==== HUD
let lastUi = 0, shownPts = null, ptsHist = [], rankSeen = false;
function rate() {
  const n = ptsHist.length; if (n < 2) return 0;
  const a = ptsHist[0], b = ptsHist[n - 1]; const dt = (b[0] - a[0]) / 60000;
  return dt > 0.05 ? (b[1] - a[1]) / dt : 0;
}
function updateUI(force) {
  const now = performance.now();
  if (!force && now - lastUi < 150) return;
  lastUi = now;
  $('rescued').textContent = fmt(S.rescued);
  const rk = rankName(); if ($('rank').textContent !== rk) { $('rank').textContent = rk; if (rankSeen && started) { toast(`🏅 Neuer Rang: ${rk}!`); buzz([20, 40, 20]); } }
  rankSeen = true;
  const nx = RANKS.find(r => S.rescued < r[0]), cur = RANKS.filter(r => S.rescued >= r[0]).pop();
  $('rankBar').style.width = (nx ? pct(S.rescued - cur[0], nx[0] - cur[0]) : 100) + '%';
  const idle = rt.filter((r, i) => S.heroes[i].own && r.st === 'idle').length;
  $('ready').textContent = `${idle}/${ownedCount()}`;
  $('readyPill').classList.toggle('none', idle === 0);
  rowRefs.forEach(r => {
    const c = r.cost(), ok = S.pts >= c;
    r.btn.classList.toggle('off', !ok);
    r.btn.style.setProperty('--p', ok ? '0%' : pct(S.pts, c).toFixed(1) + '%');
  });
  // Heldenstatus live (ohne neu aufzubauen)
  statusRefs.forEach(s => { const t = heroStatus(s.i); if (s.el.innerHTML !== t) s.el.innerHTML = t; });
  // Hinweis-Punkte
  const can = {
    rooms: ROOMS.some(r => S.rooms[r.id] < r.max && S.pts >= roomCost(r)),
    heroes: HEROES.some((_, i) => !S.heroes[i].own && ownedCount() < capacity() && S.pts >= RECRUIT[i] && (i === 0 || S.heroes[i - 1].own)),
    gear: GEAR.some(g => !S.gear[g.id] && R('werkstatt') >= g.ws && S.pts >= g.cost),
    city: DISTRICTS.some((D, k) => !S.districts[k] && S.pts >= D.cost),
  };
  document.querySelectorAll('#dock button').forEach(b => {
    let d = b.querySelector('.dot'); const on = can[b.dataset.tab];
    if (on && !d) { d = document.createElement('i'); d.className = 'dot'; b.appendChild(d); } else if (!on && d) d.remove();
  });
  // Rate
  if (!ptsHist.length || now - ptsHist[ptsHist.length - 1][0] > 1000) {
    ptsHist.push([now, S.total]); while (ptsHist.length > 61) ptsHist.shift();
    const r = rate(); $('ptsRate').textContent = r >= 1 ? `+${fmt(r)}/Min` : '';
  }
}
// Punkte sanft hochzählen + kleine Animationen
function hudFrame(dt) {
  if (shownPts == null) shownPts = S.pts;
  const diff = S.pts - shownPts;
  if (Math.abs(diff) > 0.01) {
    if (diff < 0) shownPts = S.pts; // Ausgaben sofort
    else { shownPts += diff * Math.min(1, dt * 7); if (S.pts - shownPts < 0.5) shownPts = S.pts; }
    const t = fmt(shownPts); if ($('pts').textContent !== t) $('pts').textContent = t;
  }
}
let lastPtsSeen = null;
function watchGains() {
  if (lastPtsSeen == null) { lastPtsSeen = S.pts; return; }
  const d = S.pts - lastPtsSeen; lastPtsSeen = S.pts;
  if (d > 0.5 && started) {
    const p = $('ptsPill'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump');
    const f = document.createElement('div'); f.className = 'gain'; f.textContent = '+' + fmt(d);
    p.appendChild(f); setTimeout(() => f.remove(), 1100);
  } else if (d < -0.5) { const p = $('ptsPill'); p.classList.remove('spend'); void p.offsetWidth; p.classList.add('spend'); }
}

// ==== Toast & Modal
let toastT = 0;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.remove('hidden'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; toastT = 2.6; }
function modal(html, cls) { const c = $('modalCard'); c.className = 'card scroll' + (cls ? ' ' + cls : ''); c.innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); $('modalCard').className = 'card'; }

// ==== Helden-Profil
function heroProfile(i) {
  const H0 = HEROES[i], st = S.heroes[i];
  if (!H0) return;
  const owned = st.own, mx = st.lvl >= 20;
  const fly = safe(() => flySpeed(i), 0), work = safe(() => TYPES[0].work / workTime(0, i), 1);
  let fly2 = fly, work2 = work;
  if (owned && !mx) { st.lvl++; fly2 = safe(() => flySpeed(i), fly); work2 = safe(() => TYPES[0].work / workTime(0, i), work); st.lvl--; }
  const f1 = v => v.toFixed(1).replace('.', ',');
  const val = (a, b, f = String) => owned && !mx && Math.abs(b - a) > 0.001 ? `${f(a)} <span class="arr">→</span> <span class="up">${f(b)}</span>` : f(a);
  const full = ownedCount() >= capacity(), canRecruit = !owned && i === nextLockedHero();
  const out = owned && rt[i] && rt[i].st !== 'idle';
  modal(`<div class="prof" style="--c1:${H0.c1};--c2:${H0.c2}">
      <div class="pic">${portraitSVG(i, !owned && !canRecruit)}<span class="plv">${owned ? 'Lv ' + st.lvl : 'Neu'}</span></div>
      <div class="pinfo">
        <h3>${esc(H0.name)}</h3><div class="power">⚡ Kraft: <b>${esc(H0.power)}</b></div>
        ${owned ? `<div class="pstat">${heroStatus(i)}</div>` : ''}
        <div class="grid">
          <span>Level</span><b>${owned ? val(st.lvl, st.lvl + 1) + ' / 20' : '1 / 20'}</b>
          <span>✈️ Flugtempo</span><b>${val(fly, fly2, f1)} Felder/s</b>
          <span>🦸 Einsatztempo</span><b>${val(work, work2, v => '×' + f1(v))}</b>
        </div>
        ${owned ? `<div class="bar big"><i style="width:${pct(st.lvl, 20)}%"></i></div>` : ''}
        <div class="btnrow">
          ${out ? '<button id="pShow">📍 Zeigen</button>' : ''}
          <button id="pClose">Schließen</button>
          ${owned ? (mx ? '<button class="primary" disabled>✓ Maximal</button>' : `<button class="primary" id="pBuy">🏋️ Trainieren · ${fmt(trainCost(i))} ⭐</button>`)
            : canRecruit ? `<button class="primary ${full ? 'dis' : ''}" id="pBuy">${full ? '🛏️ Kein Platz' : `Rekrutieren · ${fmt(RECRUIT[i])} ⭐`}</button>` : ''}
        </div>
      </div></div>`, 'wide');
  $('pClose').onclick = () => { click(); closeModal(); };
  if ($('pShow')) $('pShow').onclick = () => { click(); closeModal(); const h = rt[i], p = iso(h.x, h.y); focusWorld(p.x, p.y - 20, Math.max(zoom, 1.2)); };
  if ($('pBuy')) $('pBuy').onclick = () => {
    const before = owned ? st.lvl : st.own;
    if (owned) train(i); else recruit(i);
    if ((owned ? st.lvl : st.own) !== before) { buzz(20); heroProfile(i); }
  };
}

// ==== Einstellungen
function settingsModal() {
  modal(`<h3>⚙️ Einstellungen</h3>
    <div class="setlist">
      <button class="set" id="setSound"><span>🔊 Soundeffekte</span><i class="sw"></i></button>
      <button class="set" id="setMusic"><span>🎵 Musik</span><i class="sw"></i></button>
      <button class="set" id="setHap"><span>📳 Vibration</span><i class="sw"></i></button>
      <button class="set" id="setFs"><span>⛶ Vollbild</span><em></em></button>
      ${isIOS && !isStandalone() ? '<button class="set wide" id="setApp"><span>📲 Als App installieren</span><em>Anleitung</em></button>' : ''}
      <button class="set danger" id="setReset"><span>🗑️ Spielstand zurücksetzen</span><em>›</em></button>
    </div>
    <div class="ver">Hero Tycoon – Heldenzentrale · Version ${UI_VERSION}</div>
    <div class="btnrow"><button class="primary" id="setOk">Fertig</button></div>`, 'settings');
  refreshSettings();
  $('setSound').onclick = () => { Settings.sound = !Settings.sound; saveSettings(); click(); refreshSettings(); };
  $('setMusic').onclick = () => { Settings.music = !Settings.music; saveSettings(); click(); refreshSettings(); };
  $('setHap').onclick = () => { Settings.haptics = !Settings.haptics; saveSettings(); buzz(30); refreshSettings(); };
  $('setFs').onclick = () => { click(); toggleFullscreen(); setTimeout(refreshSettings, 400); };
  if ($('setApp')) $('setApp').onclick = () => { click(); closeModal(); showIOSGuide(false); };
  $('setReset').onclick = () => { click(); resetModal(); };
  $('setOk').onclick = () => { click(); closeModal(); };
}
function refreshSettings() {
  if (!$('setSound')) return;
  $('setSound').classList.toggle('on', Settings.sound);
  $('setMusic').classList.toggle('on', Settings.music);
  $('setHap').classList.toggle('on', Settings.haptics);
  $('setFs').querySelector('em').textContent = fsElement() || isStandalone() ? 'Aktiv ✓' : canFullscreen() ? 'Einschalten' : isIOS ? 'Über Home-Bildschirm' : 'Nicht verfügbar';
}
function resetModal() {
  modal(`<h3>🗑️ Spielstand zurücksetzen?</h3><p>Alle Heldenpunkte, Räume, Helden und Viertel gehen verloren.<br><b style="color:#ff8a95">Das kann nicht rückgängig gemacht werden.</b></p>
    <div class="btnrow"><button id="rNo">Abbrechen</button><button class="danger" id="rYes">Endgültig löschen</button></div>`);
  $('rNo').onclick = () => { click(); settingsModal(); };
  $('rYes').onclick = () => {
    buzz([30, 50, 30]);
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    S = fresh(); save();
    location.reload();
  };
}

// ==== Kamera: Ziehen mit Trägheit, Pinch-Zoom um die Fingermitte, Doppeltipp, Zurückzentrieren
const ZMIN = 0.4, ZMAX = 2.2;
const ptrs = new Map();
let gesture = null, vel = {x: 0, y: 0}, camAnim = null, lastTapInfo = {t: 0, x: 0, y: 0};
const toWorld = (x, y) => ({x: (x - W / 2) / zoom + cam.x, y: (y - H / 2) / zoom + cam.y});
function setCamFor(world, sx, sy) { cam.x = world.x - (sx - W / 2) / zoom; cam.y = world.y - (sy - H / 2) / zoom; clampCam(); }
function panelW() { return document.body.classList.contains('panel-open') ? $('panel').getBoundingClientRect().width : 0; }
function focusWorld(wx, wy, z) {
  const tz = clamp(z || zoom, ZMIN, ZMAX);
  camAnim = {t: 0, dur: 0.55, fx: cam.x, fy: cam.y, fz: zoom, tx: wx + panelW() / 2 / tz, ty: wy, tz};
  vel.x = vel.y = 0;
}
function homeZoom() { return clamp(W / 620, 0.5, 1.6); }
function centerHQ() { const c = iso(C + 0.5, C + 0.5); focusWorld(c.x, c.y, homeZoom()); }
function zoomAt(sx, sy, tz) {
  // Doppeltipp: Punkt unter dem Finger bleibt stehen
  tz = clamp(tz, ZMIN, ZMAX);
  const w = toWorld(sx, sy);
  camAnim = {t: 0, dur: 0.35, fx: cam.x, fy: cam.y, fz: zoom, tz, anchor: {w, sx, sy}};
}
const ease = t => 1 - Math.pow(1 - t, 3);
function camFrame(dt) {
  if (camAnim) {
    const a = camAnim; a.t += dt; const k = ease(Math.min(1, a.t / a.dur));
    zoom = a.fz + (a.tz - a.fz) * k;
    if (a.anchor) setCamFor(a.anchor.w, a.anchor.sx, a.anchor.sy);
    else { cam.x = a.fx + (a.tx - a.fx) * k; cam.y = a.fy + (a.ty - a.fy) * k; clampCam(); }
    if (a.t >= a.dur) camAnim = null;
  } else if (!ptrs.size && (Math.abs(vel.x) + Math.abs(vel.y)) > 4) {
    const bx = cam.x, by = cam.y;
    cam.x += vel.x * dt; cam.y += vel.y * dt; clampCam();
    if (Math.abs(cam.x - (bx + vel.x * dt)) > 0.01) vel.x = 0;
    if (Math.abs(cam.y - (by + vel.y * dt)) > 0.01) vel.y = 0;
    const f = Math.exp(-dt * 5); vel.x *= f; vel.y *= f;
  }
}
cvs.addEventListener('pointerdown', e => {
  try { cvs.setPointerCapture(e.pointerId); } catch (er) {}
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  camAnim = null; vel.x = vel.y = 0;
  if (ptrs.size === 1) gesture = {sx: e.clientX, sy: e.clientY, moved: 0, lt: performance.now()};
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    gesture = {pinch: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom, world: toWorld(mx, my), moved: 99};
  }
});
cvs.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const prev = ptrs.get(e.pointerId);
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (!gesture) return;
  if (ptrs.size === 1 && !gesture.pinch) {
    gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy));
    if (gesture.moved < 6) return;
    const dx = (e.clientX - prev.x) / zoom, dy = (e.clientY - prev.y) / zoom;
    cam.x -= dx; cam.y -= dy; clampCam();
    const now = performance.now(), dts = Math.max(0.008, (now - gesture.lt) / 1000); gesture.lt = now;
    vel.x = vel.x * 0.6 + (-dx / dts) * 0.4; vel.y = vel.y * 0.6 + (-dy / dts) * 0.4;
  } else if (ptrs.size >= 2 && gesture.pinch) {
    const [a, b] = [...ptrs.values()];
    zoom = clamp(gesture.zoom * Math.hypot(a.x - b.x, a.y - b.y) / gesture.pinch, ZMIN, ZMAX);
    setCamFor(gesture.world, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (gesture && !gesture.pinch && gesture.moved < 10 && ptrs.size === 0) { vel.x = vel.y = 0; handleTap(e.clientX, e.clientY); }
  if (gesture && !gesture.pinch && performance.now() - gesture.lt > 90) vel.x = vel.y = 0; // Finger stand still → kein Nachgleiten
  if (ptrs.size === 1 && gesture && gesture.pinch) { const p = [...ptrs.values()][0]; gesture = {sx: p.x, sy: p.y, moved: 99, lt: performance.now()}; vel.x = vel.y = 0; }
  if (ptrs.size === 0) gesture = null;
}
cvs.addEventListener('pointerup', endPtr);
cvs.addEventListener('pointercancel', endPtr);
cvs.addEventListener('wheel', e => {
  e.preventDefault(); camAnim = null;
  const w = toWorld(e.clientX, e.clientY);
  zoom = clamp(zoom * (e.deltaY < 0 ? 1.1 : 0.9), ZMIN, ZMAX);
  setCamFor(w, e.clientX, e.clientY);
}, {passive: false});
function handleTap(x, y) {
  if (tap(x, y)) { lastTapInfo.t = 0; return; }
  const now = performance.now();
  if (now - lastTapInfo.t < 330 && Math.hypot(x - lastTapInfo.x, y - lastTapInfo.y) < 45) {
    lastTapInfo.t = 0; buzz(10);
    zoomAt(x, y, zoom < Math.min(ZMAX - 0.05, homeZoom() * 1.3) ? Math.min(ZMAX, zoom * 1.7) : homeZoom());
  } else lastTapInfo = {t: now, x, y};
}

/* Tippen auf die Karte. Gibt true zurück, wenn etwas getroffen wurde. */
function tap(x, y) {
  if (Game.tapHandlers.some(fn => fn(x, y))) return true;
  // Notruf antippen
  let best = null, bd = 1e9;
  bubbles.forEach(b => { const d = Math.hypot(x - b.x, y - b.y); if (d < b.r && d < bd) { bd = d; best = b; } });
  if (best) { if (dispatch(best.inc, true)) buzz(12); return true; }
  // Held in der Luft / im Einsatz antippen → Profil
  let hb = -1, hd = 1e9;
  rt.forEach((h, i) => {
    if (!S.heroes[i].own || h.st === 'idle') return;
    const p = iso(h.x, h.y), s = toScreen(p.x, p.y), d = Math.min(Math.hypot(x - s.x, y - s.y), Math.hypot(x - s.x, y - (s.y - 26 * zoom)));
    if (d < 22 + 14 * zoom && d < hd) { hd = d; hb = i; }
  });
  if (hb >= 0) { click(); heroProfile(hb); return true; }
  // Gesperrtes Viertel
  const lk = lockLabels.find(l => Math.abs(x - l.x) < l.w / 2 && Math.abs(y - l.y) < 16);
  if (lk) {
    const D = DISTRICTS[lk.k]; click();
    modal(`<h3>🏙️ ${D.name}</h3><p>Schütze ein neues Viertel. Notrufe hier bringen <b>×${D.mult} ⭐</b> und es gibt mehr Einsätze.</p>
      <div class="btnrow"><button id="mNo">Später</button><button class="primary ${S.pts < D.cost ? 'dis' : ''}" id="mYes">Freischalten · ${fmt(D.cost)} ⭐</button></div>`);
    $('mNo').onclick = () => { click(); closeModal(); }; $('mYes').onclick = () => { buyDistrict(lk.k); closeModal(); };
    return true;
  }
  // Zentrale → Räume
  if (hqScreen && Math.hypot(x - hqScreen.x, y - hqScreen.y) < 70 * zoom) { if (tab !== 'rooms') openTab('rooms'); return true; }
  return false;
}

// ==== Reaktionen auf Spielereignisse
Game.on('buy', e => {
  if (e.kind === 'room') toast(`${e.room.icon} ${e.room.name} ${e.level === 1 ? 'gebaut' : 'auf Stufe ' + e.level}!`);
  if (e.kind === 'recruit') toast(`🦸 ${HEROES[e.hero].name} ist dem Team beigetreten!`);
  if (e.kind === 'train') toast(`🏋️ ${HEROES[e.hero].name} ist jetzt Level ${e.level}!`);
  if (e.kind === 'gear') { const g = e.gear; toast(g.type != null && TYPES[g.type] ? `${g.icon} Neue Notrufe: ${TYPES[g.type].icon} ${TYPES[g.type].name}` : `${g.icon} ${g.name} ausgerüstet!`); }
  if (e.kind === 'district') toast(`🏙️ ${DISTRICTS[e.district].name} steht jetzt unter deinem Schutz!`);
  buzz(18);
  render();
});
Game.on('poor', () => { toast('⭐ Nicht genug Heldenpunkte'); buzz([10, 30, 10]); const p = $('ptsPill'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); });
Game.on('nohero', e => toast(e.recruit ? '🛏️ Kein Platz – baue zuerst das Quartier aus' : e.full ? '🛏️ Alle im Einsatz – baue das Quartier aus!' : '🦸 Alle im Einsatz – rekrutiere neue Helden!'));

// ==== eigene Bild-Schleife (Kamera-Trägheit, Zähler)
let uiLast = performance.now();
function uiFrame(now) {
  const dt = Math.min(0.1, (now - uiLast) / 1000); uiLast = now;
  camFrame(dt); hudFrame(dt); watchGains();
  requestAnimationFrame(uiFrame);
}
requestAnimationFrame(uiFrame);

// ==== Bedienelemente verdrahten
document.querySelectorAll('#dock button').forEach(b => b.onclick = () => openTab(b.dataset.tab));
$('close').onclick = closePanel;
$('btnHome').onclick = () => { click(); centerHQ(); };
$('btnSettings').onclick = () => { click(); settingsModal(); };
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('modal').classList.contains('hidden')) closeModal(); else closePanel(); } });
addEventListener('resize', () => setTimeout(resize, 60));
addEventListener('orientationchange', () => setTimeout(resize, 250));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else { catchUp((performance.now() - lastFrame) / 1000); lastFrame = performance.now(); } });
addEventListener('pagehide', save);
// Kein Zoomen/Gummiband/Markieren (iOS)
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.scroll')) e.preventDefault(); }, {passive: false});
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('selectstart', e => e.preventDefault());
addEventListener('load', applySound);

// ==== Service Worker (Offline & „als App“ starten)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

initStart();

Game.on('prestige', () => { try { render(); updateUI(true); } catch (e) {} });
