'use strict';
/* ui.js – HUD, Menüs, Eingabe (UI-Agent) */
// ==== UI
let tab = null;
function openTab(t) {
  if (tab === t) { closePanel(); return; }
  tab = t; $('panel').classList.remove('closed');
  document.querySelectorAll('#dock button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $('panelTitle').textContent = {rooms:'Räume der Zentrale', heroes:'Helden', gear:'Ausrüstung', city:'Stadt & Viertel'}[t];
  render();
}
function closePanel() { tab = null; $('panel').classList.add('closed'); document.querySelectorAll('#dock button').forEach(b => b.classList.remove('active')); }
let rowRefs = [];
function row(icon, title, sub, btnSmall, btnBig, state, onClick, iconBg) {
  const el = document.createElement('div');
  el.className = 'row';
  el.innerHTML = `<div class="ico" style="background:${iconBg || 'rgba(255,255,255,.06)'}">${icon}</div>
    <div class="mid"><b>${title}</b><small>${sub}</small></div>
    <button class="btn ${state || ''}"><small>${btnSmall}</small><b>${btnBig}</b></button>`;
  const btn = el.querySelector('.btn');
  if (onClick) btn.onclick = () => { onClick(); };
  $('list').appendChild(el);
  return {el, btn};
}
function section(t) { const d = document.createElement('div'); d.className = 'section'; d.textContent = t; $('list').appendChild(d); }
function info(html) { const d = document.createElement('div'); d.className = 'info'; d.innerHTML = html; $('list').appendChild(d); }

function render() {
  if (!tab) return;
  const list = $('list'), sc = list.scrollTop;
  list.innerHTML = ''; rowRefs = [];
  if (tab === 'rooms') {
    info('Jeder Raum macht deine Zentrale stärker – und ist auf der Karte zu sehen.');
    ROOMS.forEach(r => {
      const l = S.rooms[r.id], max = l >= r.max, c = roomCost(r);
      const sub = max ? r.eff(l) : (l ? `${r.eff(l)} <span class="up">→ ${r.eff(l + 1)}</span>` : `<span class="up">${r.eff(1)}</span>`);
      const ref = row(`${r.icon}<span class="lv">${l ? 'Lv ' + l : 'neu'}</span>`, r.name, sub, max ? 'Maximal' : (l ? 'Ausbauen' : 'Bauen'), max ? '✓' : fmt(c) + ' ⭐',
        max ? 'done' : '', () => buyRoom(r), shade(r.color, -0.35));
      if (!max) rowRefs.push({btn: ref.btn, cost: () => roomCost(r)});
    });
  } else if (tab === 'heroes') {
    info(`Heldenplätze im Quartier: <b style="color:#fff">${ownedCount()}/${capacity()}</b>. Training macht Helden schneller.`);
    let shownLocked = false;
    HEROES.forEach((H0, i) => {
      const st = S.heroes[i];
      if (st.own) {
        const s = rt[i].st, status = {idle:'🟢 Bereit', out:'✈️ Unterwegs', work:'🦸 Im Einsatz', back:'↩️ Rückflug'}[s];
        const ref = row(`${portraitSVG(i)}<span class="lv">Lv ${st.lvl}</span>`, H0.name, `${H0.power} · ${status}`, st.lvl >= 20 ? 'Maximal' : 'Trainieren',
          st.lvl >= 20 ? '✓' : fmt(trainCost(i)) + ' ⭐', st.lvl >= 20 ? 'done' : '', () => train(i));
        if (st.lvl < 20) rowRefs.push({btn: ref.btn, cost: () => trainCost(i)});
      } else if (!shownLocked) {
        shownLocked = true;
        const full = ownedCount() >= capacity();
        const ref = row(portraitSVG(i), H0.name, full ? '🛏️ Kein Platz – Quartier ausbauen' : `${H0.power} · will dem Team beitreten`, 'Rekrutieren', fmt(RECRUIT[i]) + ' ⭐', full ? 'off' : '', () => recruit(i));
        if (!full) rowRefs.push({btn: ref.btn, cost: () => RECRUIT[i]});
      }
    });
    if (ownedCount() < HEROES.length - 1) info(`Noch ${HEROES.length - ownedCount() - 1} geheime Helden warten …`);
  } else if (tab === 'gear') {
    info(`Neue Ausrüstung schaltet neue Notrufe frei – größere Einsätze, mehr ⭐. Werkstatt: <b style="color:#fff">Stufe ${R('werkstatt')}</b>`);
    GEAR.forEach(g => {
      const own = S.gear[g.id], need = R('werkstatt') < g.ws;
      const sub = g.type ? `Schaltet frei: ${TYPES[g.type].icon} ${TYPES[g.type].name}` : g.desc;
      const ref = row(g.icon, g.name, need && !own ? `🔧 Benötigt Werkstatt Stufe ${g.ws}<br>${sub}` : sub, own ? 'Vorhanden' : need ? 'Gesperrt' : 'Kaufen', own ? '✓' : fmt(g.cost) + ' ⭐',
        own ? 'done' : need ? 'off' : '', () => buyGear(g));
      if (!own && !need) rowRefs.push({btn: ref.btn, cost: () => g.cost});
    });
  } else if (tab === 'city') {
    const st = document.createElement('div'); st.className = 'stats';
    st.innerHTML = `<span>Rang</span><b>${rankName()}</b><span>Gerettete Menschen</span><b>${fmt(S.rescued)}</b>
      <span>Gelöste Notrufe</span><b>${fmt(S.solved)}</b><span>Heldenpunkte gesamt</span><b>${fmt(S.total)} ⭐</b>`;
    $('list').appendChild(st);
    section('Viertel');
    DISTRICTS.forEach((D, k) => {
      const own = S.districts[k];
      const ref = row('🏙️', D.name, k === 0 ? 'Startviertel' : `Notrufe hier bringen ×${D.mult} ⭐`, own ? 'Geschützt' : 'Freischalten', own ? '✓' : fmt(D.cost) + ' ⭐',
        own ? 'done' : '', () => buyDistrict(k), `linear-gradient(135deg,${D.wall},${D.roof})`);
      if (!own) rowRefs.push({btn: ref.btn, cost: () => D.cost});
    });
    section('Notrufe');
    TYPES.forEach((T, k) => { const u = typeUnlocked(k);
      row(T.icon, T.name, u ? `${T.ppl} Menschen · ${fmt(T.rew * ptsMult())} ⭐ Grundwert` : 'Noch keine Ausrüstung dafür', '', u ? '✓' : '🔒', u ? 'done' : 'off'); });
  }
  list.scrollTop = sc;
  updateUI(true);
}
let lastUi = 0, lastPanel = '';
function updateUI(force) {
  const now = performance.now();
  if (!force && now - lastUi < 150) return;
  lastUi = now;
  $('pts').textContent = fmt(S.pts);
  $('rescued').textContent = fmt(S.rescued);
  $('rank').textContent = rankName();
  const idle = rt.filter((r, i) => S.heroes[i].own && r.st === 'idle').length;
  $('ready').textContent = `${idle}/${ownedCount()}`;
  rowRefs.forEach(r => r.btn.classList.toggle('off', S.pts < r.cost()));
  // Heldenstatus live
  if (tab === 'heroes') { const sig = rt.map(r => r.st).join(); if (sig !== lastPanel) { lastPanel = sig; render(); } }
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
}
let toastT = 0;
function toast(m) { $('toast').textContent = m; $('toast').classList.remove('hidden'); toastT = 2.6; }
function modal(html) { $('modalCard').innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); }


// Reaktionen auf Spielereignisse
Game.on('buy', e => {
  if (e.kind === 'room') toast(`${e.room.icon} ${e.room.name} ${e.level === 1 ? 'gebaut' : 'auf Stufe ' + e.level}!`);
  if (e.kind === 'recruit') toast(`🦸 ${HEROES[e.hero].name} ist dem Team beigetreten!`);
  if (e.kind === 'gear') { const g = e.gear; toast(g.type ? `${g.icon} Neue Notrufe: ${TYPES[g.type].icon} ${TYPES[g.type].name}` : `${g.icon} ${g.name} ausgerüstet!`); }
  if (e.kind === 'district') toast(`🏙️ ${DISTRICTS[e.district].name} steht jetzt unter deinem Schutz!`);
  render();
});
Game.on('poor', () => toast('⭐ Nicht genug Heldenpunkte'));
Game.on('nohero', e => toast(e.recruit ? '🛏️ Kein Platz – baue zuerst das Quartier aus' : e.full ? '🛏️ Alle im Einsatz – baue das Quartier aus!' : '🦸 Alle im Einsatz – rekrutiere neue Helden!'));
// ==== Eingabe (Ziehen, Zoomen, Tippen)
const ptrs = new Map();
let gesture = null;
cvs.addEventListener('pointerdown', e => {
  cvs.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (ptrs.size === 1) gesture = {sx: e.clientX, sy: e.clientY, moved: 0, t: performance.now(), cam: {...cam}};
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; gesture = {pinch: Math.hypot(a.x - b.x, a.y - b.y), zoom, moved: 99}; }
});
cvs.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const prev = ptrs.get(e.pointerId);
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (!gesture) return;
  if (ptrs.size === 1 && !gesture.pinch) {
    gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy));
    cam.x -= (e.clientX - prev.x) / zoom; cam.y -= (e.clientY - prev.y) / zoom; clampCam();
  } else if (ptrs.size === 2 && gesture.pinch) {
    const [a, b] = [...ptrs.values()];
    zoom = clamp(gesture.zoom * Math.hypot(a.x - b.x, a.y - b.y) / gesture.pinch, 0.4, 2.2);
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (gesture && !gesture.pinch && gesture.moved < 10 && ptrs.size === 0) tap(e.clientX, e.clientY);
  if (ptrs.size === 0) gesture = null;
}
cvs.addEventListener('pointerup', endPtr);
cvs.addEventListener('pointercancel', endPtr);
cvs.addEventListener('wheel', e => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.4, 2.2); }, {passive: false});

function tap(x, y) {
  if (Game.tapHandlers.some(fn => fn(x, y))) return;
  // Notruf antippen
  let best = null, bd = 1e9;
  bubbles.forEach(b => { const d = Math.hypot(x - b.x, y - b.y); if (d < b.r && d < bd) { bd = d; best = b; } });
  if (best) { dispatch(best.inc, true); return; }
  // Gesperrtes Viertel
  const lk = lockLabels.find(l => Math.abs(x - l.x) < l.w / 2 && Math.abs(y - l.y) < 16);
  if (lk) {
    const D = DISTRICTS[lk.k];
    modal(`<h3>🏙️ ${D.name}</h3><p>Schütze ein neues Viertel. Notrufe hier bringen <b>×${D.mult} ⭐</b> und es gibt mehr Einsätze.</p>
      <div class="btnrow"><button id="mNo">Später</button><button class="primary" id="mYes">${fmt(D.cost)} ⭐</button></div>`);
    $('mNo').onclick = closeModal; $('mYes').onclick = () => { buyDistrict(lk.k); closeModal(); };
    return;
  }
  // Zentrale → Räume
  if (hqScreen && Math.hypot(x - hqScreen.x, y - hqScreen.y) < 70 * zoom) { if (tab !== 'rooms') openTab('rooms'); }
}
document.querySelectorAll('#dock button').forEach(b => b.onclick = () => openTab(b.dataset.tab));
$('close').onclick = closePanel;
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
addEventListener('resize', () => setTimeout(resize, 60));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else { catchUp((performance.now() - lastFrame) / 1000); lastFrame = performance.now(); } });
addEventListener('pagehide', save);
document.addEventListener('gesturestart', e => e.preventDefault());

