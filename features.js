'use strict';
/* features.js – Schurken-Bosse (Zeichnung & Tippen), Aufträge, Erfolge, Ränge, Neue Ära (Gameplay-Agent)
   Braucht: core.js, data.js, logic.js (und zur Laufzeit render.js: toScreen, zoom, cam, W, H, time).
   Laden NACH ui.js (eigenes Overlay im DOM, CSS in features.css). */

// ======================================================================= Hilfen
function niceNum(v) {
  if (v < 10) return Math.max(1, Math.round(v));
  const e = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / e) * e;
}
const FEAT = {banner: [], bannerT: 0, chkT: 0, hitPops: [], arrows: []};

// ======================================================================= Aufträge
const QUEST_KINDS = {
  type:     {icon: q => TYPES[q.k].icon, text: q => `${TYPES[q.k].verb || ['Rette', 'Hilf bei', 'Stoppe', 'Lösche', 'Hilf bei', 'Stoppe', 'Verhindere'][q.k] || 'Löse'} ${q.goal} × ${TYPES[q.k].name}`,
             val: q => (S.stats.byType[q.k] || 0) - q.base},
  cheer:    {icon: () => '📣', text: q => `Feuere deine Helden ${q.goal}-mal an`, val: q => (S.stats.cheers || 0) - q.base},
  skill:    {icon: q => SKILLS[q.k].icon, text: q => `Fertigkeit „${SKILLS[q.k].name}“ (${HEROES[q.k].name}) auf Stufe ${q.goal}`, val: q => S.heroes[q.k].sk || 0, abs: true},
  solve:    {icon: () => '🚨', text: q => `Löse ${q.goal} Notrufe`, val: q => S.solved - q.base},
  big:      {icon: () => '🚧', text: q => q.goal > 1 ? `Schließe ${q.goal} Großeinsätze ab` : 'Schließe einen Großeinsatz ab', val: q => S.stats.big - q.base},
  boss:     {icon: () => '👊', text: () => 'Besiege einen Schurken', val: q => S.stats.boss - q.base},
  earn:     {icon: () => '⭐', text: q => `Verdiene ${fmt(q.goal)} ⭐`, val: q => S.total - q.base},
  room:     {icon: q => ROOMS[q.k].icon, text: q => q.goal === 1 ? `Baue: ${ROOMS[q.k].name}` : `Baue ${ROOMS[q.k].name} auf Stufe ${q.goal} aus`, val: q => S.rooms[ROOMS[q.k].id], abs: true},
  train:    {icon: () => '🏋️', text: q => `Trainiere ${HEROES[q.k].name} auf Stufe ${q.goal}`, val: q => S.heroes[q.k].lvl, abs: true},
  recruit:  {icon: () => '🦸', text: q => `Rekrutiere ${HEROES[q.goal - 1] ? HEROES[q.goal - 1].name : 'einen Helden'}`, val: () => ownedCount(), abs: true},
  district: {icon: q => (DISTRICTS[q.k] && DISTRICTS[q.k].icon) || '🏙️', text: q => `Schütze das Viertel ${(DISTRICTS[q.k] || DISTRICTS[q.goal - 1]).name}`,
             val: q => DISTRICTS[q.k] ? (S.districts[q.k] ? q.goal : Math.min(q.goal - 1, unlockedDistricts())) : unlockedDistricts(), abs: true},
  gear:     {icon: q => GEAR[q.k].icon, text: q => `Kaufe: ${GEAR[q.k].name}`, val: q => S.gear[GEAR[q.k].id] ? 1 : 0, abs: true},
};
const questVal = q => Math.max(0, Math.min(q.goal, QUEST_KINDS[q.kind].val(q)));
function mkQuest(kind, k, goal, rew) {
  const q = {id: ++S.qn, kind, k, goal, rew: niceNum(rew), base: 0, done: false};
  if (!QUEST_KINDS[kind].abs) q.base = QUEST_KINDS[kind].val(Object.assign({}, q, {base: 0}));
  return q;
}
function genQuest() {
  const u = unitValue(), tier = 1 + Math.floor(S.qn / 5) * 0.5, active = S.quests.map(q => q.kind);
  // feste erste Aufträge – führen durch den Anfang
  const intro = [
    () => mkQuest('type', 0, 5, 25),
    () => mkQuest('room', 1, 1, 35),
    () => mkQuest('recruit', 0, 2, 25),
  ];
  if (S.qn < intro.length && S.era === 0) return intro[S.qn]();
  const opts = [];
  const add = (w, f) => opts.push({w, f});
  const types = TYPES.map((_, k) => k).filter(typeUnlocked);
  let maxM = 1; DISTRICTS.forEach((D, k) => { if (S.districts[k]) maxM = Math.max(maxM, D.mult); });
  if (!active.includes('type')) add(3, () => { const k = types[Math.max(0, types.length - 1 - Math.floor(Math.random() * Math.min(3, types.length)))];
    const goal = Math.round(([8, 7, 6, 5, 5, 4, 3][k] || 4) * tier); return mkQuest('type', k, goal, TYPES[k].rew * Math.sqrt(maxM) * ptsMult() * goal * 0.6 + u * 2); });
  if (!active.includes('solve')) add(2, () => { const goal = Math.round(12 * tier); return mkQuest('solve', 0, goal, u * goal * 0.4); });
  if (!active.includes('big') && bigReady() && bigChoices().length) add(2, () => { const goal = Math.random() < 0.6 ? 1 : 2; return mkQuest('big', 0, goal, u * 15 * goal); });
  if (!active.includes('boss') && bossReady()) add(1.5, () => mkQuest('boss', 0, 1, u * 20));
  if (!active.includes('earn')) add(1.5, () => { const goal = niceNum(u * 45 * tier); return mkQuest('earn', 0, goal, goal * 0.2); });
  if (!active.includes('room')) {
    const rs = ROOMS.map((r, k) => k).filter(k => S.rooms[ROOMS[k].id] < ROOMS[k].max);
    if (rs.length) add(2.5, () => { const k = rs.sort((a, b) => roomCost(ROOMS[a]) - roomCost(ROOMS[b]))[Math.floor(Math.random() * Math.min(3, rs.length))];
      return mkQuest('room', k, S.rooms[ROOMS[k].id] + 1, Math.max(u * 6, roomCost(ROOMS[k]) * 0.15)); });
  }
  if (!active.includes('train') && ownedCount()) {
    // günstigster Held, der noch trainiert werden kann
    let best = -1; S.heroes.forEach((h, i) => { if (h.own && h.lvl < 20 && (best < 0 || trainCost(i) < trainCost(best))) best = i; });
    if (best >= 0) add(1.5, () => mkQuest('train', best, S.heroes[best].lvl + 1, Math.max(u * 5, trainCost(best) * 0.15)));
  }
  if (!active.includes('recruit') && ownedCount() < HEROES.length) {
    const nx = ownedCount(); add(ownedCount() < capacity() ? 2.5 : 1, () => mkQuest('recruit', nx, nx + 1, Math.max(u * 8, RECRUIT[nx] * 0.12)));
  }
  if (!active.includes('cheer') && S.solved >= 15) add(1, () => { const goal = Math.round(15 * Math.min(tier, 3)); return mkQuest('cheer', 0, goal, u * 4); });
  if (!active.includes('skill')) {
    const hs = S.heroes.map((h, i) => i).filter(i => S.heroes[i].own && skillReady(i));
    if (hs.length) add(1.5, () => { const i = hs.sort((a, b) => skillCost(a) - skillCost(b))[0]; return mkQuest('skill', i, skillLvl(i) + 1, Math.max(u * 6, skillCost(i) * 0.15)); });
  }
  if (!active.includes('district')) {
    const nx = DISTRICT_ORDER.find(k => !S.districts[k]);
    if (nx > 0 && S.eraTotal >= DISTRICTS[nx].cost * 0.15) add(1.5, () => mkQuest('district', nx, unlockedDistricts() + 1, DISTRICTS[nx].cost * 0.12));
  }
  if (!active.includes('gear')) {
    const gs = GEAR.map((g, k) => k).filter(k => !S.gear[GEAR[k].id] && GEAR[k].ws <= R('werkstatt') + 1);
    if (gs.length) add(2, () => { const k = gs[0]; return mkQuest('gear', k, 1, Math.max(u * 6, GEAR[k].cost * 0.15)); });
  }
  let sum = opts.reduce((a, o) => a + o.w, 0), r = Math.random() * sum;
  for (const o of opts) { r -= o.w; if (r <= 0) return o.f(); }
  return opts.length ? opts[0].f() : mkQuest('solve', 0, 10, u * 7);
}
function fillQuests() { while (S.quests.length < 3) S.quests.push(genQuest()); }
function claimQuest(id) {
  const k = S.quests.findIndex(q => q.id === id); if (k < 0) return;
  const q = S.quests[k]; if (!q.done) return;
  earn(q.rew); S.stats.quests++;
  S.quests.splice(k, 1); S.quests.splice(k, 0, genQuest());
  Game.emit('questClaim', {quest: q, value: q.rew}); save();
}
function swapQuest(id) {
  if (Date.now() - (S.qSwap || 0) < 120000) return;
  const k = S.quests.findIndex(q => q.id === id); if (k < 0 || S.quests[k].done) return;
  const old = S.quests.splice(k, 1)[0];
  let q = genQuest(), tries = 0; while (q.kind === old.kind && tries++ < 5) q = genQuest();
  S.quests.splice(k, 0, q); S.qSwap = Date.now(); save();
}

// ======================================================================= Erfolge & Ränge
function statVal(st) {
  switch (st) {
    case 'solved': return S.solved; case 'rescued': return S.rescued; case 'total': return S.total;
    case 'big': return S.stats.big; case 'boss': return S.stats.boss; case 'quests': return S.stats.quests; case 'era': return S.era;
    case 'heroes': return ownedCount(); case 'districts': return unlockedDistricts();
    case 'roomsBuilt': return ROOMS.filter(r => S.rooms[r.id] > 0).length;
    case 'gearOwned': return GEAR.filter(g => S.gear[g.id]).length;
    case 'maxLvl': return Math.max(...S.heroes.map(h => h.own ? h.lvl : 0));
    case 'cheers': return S.stats.cheers || 0;
    case 'maxSkill': return Math.max(...S.heroes.map(h => h.own ? h.sk || 0 : 0));
    case 'maxHappy': return Math.max(...S.districts.map((u, k) => u ? Math.round(happyOf(k)) : 0));
  }
  if (st.startsWith('type')) return S.stats.byType[+st.slice(4)] || 0;
  return 0;
}
function checkProgress() {
  // Aufträge
  fillQuests();
  S.quests.forEach(q => { if (!q.done && questVal(q) >= q.goal) { q.done = true; Game.emit('questDone', {quest: q}); banner(QUEST_KINDS[q.kind].icon(q), 'Auftrag erledigt!', QUEST_KINDS[q.kind].text(q) + ' · 📜 abholen', '#159a66'); } });
  // Erfolge
  ACHIEVEMENTS.forEach(a => {
    if (S.ach[a.id] || statVal(a.stat) < a.goal) return;
    const v = niceNum(unitValue() * a.rew);
    S.ach[a.id] = true; earn(v);
    Game.emit('achievement', {ach: a, value: v});
    banner(a.icon, 'Erfolg: ' + a.name, `+${fmt(v)} ⭐ · dauerhaft +2 % ⭐`, '#7c5cff');
  });
  // Ränge
  const ri = rankIndex();
  while (S.rankIdx < ri) {
    S.rankIdx++;
    const v = niceNum(unitValue() * 12 * S.rankIdx), rk = RANKS[S.rankIdx];
    earn(v);
    Game.emit('rankUp', {rank: S.rankIdx, name: rk[1], value: v});
    banner(rk[2] || '🎖️', 'Neuer Rang: ' + rk[1], `+${fmt(v)} ⭐ · dauerhaft +4 % ⭐`, '#d4a017');
  }
  updateQuestBadge();
}
// von logic.js tick() aufgerufen
function featTick(dt, visual) {
  if (!visual) return;
  FEAT.chkT -= dt;
  if (FEAT.chkT <= 0) { FEAT.chkT = 0.5; checkProgress(); }
}

// ======================================================================= DOM: Button, Fenster, Banner
const HAS_DOM = typeof document !== 'undefined' && document.body;
let qTab = 'quests';
function qEl(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
if (HAS_DOM) {
  const btn = qEl('button', 'q-btn', '<span class="q-ic">📜</span><span class="q-lb">Aufträge</span><i class="q-badge q-hidden">0</i>');
  btn.id = 'q-btn'; btn.onclick = () => openQuests('quests'); btn.setAttribute('aria-label', 'Aufträge');
  // in die Werkzeugleiste oben rechts (ui.js) einreihen, falls vorhanden – sonst eigener Knopf oben rechts
  const tools = document.getElementById('tools');
  if (tools) { btn.classList.add('q-intools'); tools.insertBefore(btn, tools.firstChild); } else document.body.appendChild(btn);
  const win = qEl('div', 'q-win q-hidden'); win.id = 'q-win';
  win.innerHTML = `<div class="q-card"><div class="q-head"><div class="q-tabs">
      <button data-q="quests">📜 Aufträge</button><button data-q="ach">🏆 Erfolge</button><button data-q="ranks">🎖️ Ränge</button><button data-q="era">⏳ Ära</button>
    </div><button class="q-x" id="q-x">✕</button></div><div class="q-body" id="q-body"></div></div>`;
  document.body.appendChild(win);
  win.addEventListener('click', e => { if (e.target === win) closeQuests(); });
  win.querySelector('#q-x').onclick = closeQuests;
  win.querySelectorAll('.q-tabs button').forEach(b => b.onclick = () => { qTab = b.dataset.q; renderQuests(); });
  const bn = qEl('div', 'q-banner q-hidden'); bn.id = 'q-banner'; document.body.appendChild(bn);
  // Button ausblenden, solange das Seitenpanel offen ist (sonst verdeckt er das ✕)
  setInterval(() => { const p = document.getElementById('panel'); if (!tools) btn.classList.toggle('q-hidden', !!(p && !p.classList.contains('closed'))); if (!win.classList.contains('q-hidden')) renderQuests(true); }, 400);
}
function openQuests(t) { if (!HAS_DOM) return; qTab = t || qTab; document.getElementById('q-win').classList.remove('q-hidden'); renderQuests(); }
function closeQuests() { document.getElementById('q-win').classList.add('q-hidden'); }
function updateQuestBadge() {
  if (!HAS_DOM) return;
  const n = S.quests.filter(q => q.done).length, b = document.querySelector('#q-btn .q-badge');
  b.textContent = n; b.classList.toggle('q-hidden', !n);
  document.getElementById('q-btn').classList.toggle('q-glow', n > 0);
}
function bar(f, c) { return `<div class="q-bar"><i style="width:${Math.round(clamp(f, 0, 1) * 100)}%;${c ? 'background:' + c : ''}"></i></div>`; }
let qSig = '';
function renderQuests(soft) {
  const body = document.getElementById('q-body'); if (!body) return;
  document.querySelectorAll('#q-win .q-tabs button').forEach(b => b.classList.toggle('q-on', b.dataset.q === qTab));
  let h = '';
  if (qTab === 'quests') {
    fillQuests();
    const cd = Math.max(0, 120 - (Date.now() - (S.qSwap || 0)) / 1000);
    h += `<p class="q-info">Erledige Aufträge für Extra-Heldenpunkte. Neue Aufträge kommen sofort nach.</p>`;
    S.quests.forEach(q => {
      const K = QUEST_KINDS[q.kind], v = questVal(q);
      h += `<div class="q-row${q.done ? ' q-done' : ''}"><div class="q-ico">${K.icon(q)}</div><div class="q-mid"><b>${K.text(q)}</b>
        ${bar(v / q.goal)}<small>${fmt(v)} / ${fmt(q.goal)}</small></div>
        ${q.done ? `<button class="q-claim" data-claim="${q.id}"><small>Abholen</small><b>+${fmt(q.rew)} ⭐</b></button>`
                 : `<div class="q-rew">+${fmt(q.rew)} ⭐<button class="q-swap${cd > 0 ? ' q-off' : ''}" data-swap="${q.id}">${cd > 0 ? '🔄 ' + Math.ceil(cd) + ' s' : '🔄 Tauschen'}</button></div>`}</div>`;
    });
    h += `<p class="q-info">Erledigte Aufträge insgesamt: <b>${S.stats.quests}</b></p>`;
  } else if (qTab === 'ach') {
    const n = achCount();
    h += `<p class="q-info"><b>${n}/${ACHIEVEMENTS.length}</b> Erfolge · Bonus <b class="q-g">+${n * 2} % ⭐</b> dauerhaft</p><div class="q-grid">`;
    ACHIEVEMENTS.forEach(a => {
      const got = S.ach[a.id], v = Math.min(a.goal, statVal(a.stat));
      h += `<div class="q-ach${got ? ' q-got' : ''}"><div class="q-ico">${got ? a.icon : '🔒'}</div><div class="q-mid"><b>${a.name}</b><small>${a.desc}</small>
        ${got ? '<small class="q-g">✓ erreicht</small>' : bar(v / a.goal, '#7c5cff') + `<small>${fmt(v)} / ${fmt(a.goal)}</small>`}</div></div>`;
    });
    h += '</div>';
  } else if (qTab === 'ranks') {
    const ri = rankIndex(), nx = RANKS[ri + 1];
    h += `<p class="q-info">Ränge steigen mit geretteten Menschen 👥. Jeder Rang: Belohnung + <b class="q-g">dauerhaft +4 % ⭐</b>. Aktueller Bonus: <b class="q-g">+${Math.max(0, S.rankIdx) * 4} %</b></p>`;
    if (nx) h += `<div class="q-next">Nächster Rang: <b>${nx[2]} ${nx[1]}</b>${bar((S.rescued - RANKS[ri][0]) / (nx[0] - RANKS[ri][0]), '#d4a017')}<small>${fmt(S.rescued)} / ${fmt(nx[0])} 👥</small></div>`;
    RANKS.forEach((r, k) => {
      h += `<div class="q-rank${k <= ri ? ' q-got' : ''}${k === ri ? ' q-cur' : ''}"><span class="q-ico">${k <= ri ? r[2] : '🔒'}</span><b>${r[1]}</b><small>ab ${fmt(r[0])} 👥</small></div>`;
    });
  } else if (qTab === 'era') {
    const gain = eraFameGain(), can = canNewEra();
    h += `<div class="q-era"><div class="q-era-ic">⏳</div><div><b>Neue Ära</b><p>Beginne die Heldenzentrale von vorn – mit dauerhaftem Ruhm 🌟.
      Jeder Ruhm-Punkt gibt <b class="q-g">+${Math.round(ERA.fameBonus * 100)} % ⭐</b> für immer.</p>
      <p>Du behältst: Erfolge, Ränge, Ruhm, Statistik. Zurückgesetzt werden: ⭐, Räume, Ausrüstung, Helden, Viertel.</p></div></div>
      <div class="q-stats"><span>Ära</span><b>${S.era + 1}</b><span>Ruhm</span><b>🌟 ${S.fame} (+${Math.round(S.fame * ERA.fameBonus * 100)} %)</b>
      <span>⭐ in dieser Ära</span><b>${fmt(S.eraTotal)}</b><span>Ruhm bei Neustart</span><b class="q-g">+${gain} 🌟</b></div>
      ${can ? `<button class="q-big" id="q-era-go">⏳ Neue Ära starten (+${gain} 🌟)</button>`
            : `${bar(S.eraTotal / ERA.minTotal, '#d4a017')}<p class="q-info">Verfügbar ab ${fmt(ERA.minTotal)} ⭐ in dieser Ära.</p>`}`;
  }
  // nur neu zeichnen, wenn sich etwas geändert hat (sonst flackern Buttons beim Tippen)
  if (soft && h === qSig) return;
  qSig = h; const sc = body.scrollTop; body.innerHTML = h; body.scrollTop = sc;
  body.querySelectorAll('[data-claim]').forEach(b => b.onclick = () => { claimQuest(+b.dataset.claim); renderQuests(); updateQuestBadge(); });
  body.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => { swapQuest(+b.dataset.swap); renderQuests(); });
  const eg = document.getElementById('q-era-go');
  if (eg) eg.onclick = () => {
    if (eg.dataset.sure) { if (newEra()) { closeQuests(); banner('⏳', `Ära ${S.era + 1} beginnt!`, `Ruhm 🌟 ${S.fame} · +${Math.round(S.fame * ERA.fameBonus * 100)} % ⭐ für immer`, '#d4a017'); } }
    else { eg.dataset.sure = 1; eg.textContent = '⚠️ Wirklich? Nochmal tippen'; }
  };
}
function banner(icon, title, sub, color) {
  FEAT.banner.push({icon, title, sub, color});
  if (FEAT.banner.length === 1) showBanner();
}
function showBanner() {
  if (!HAS_DOM) { FEAT.banner.length = 0; return; }
  const b = FEAT.banner[0], el = document.getElementById('q-banner'); if (!b || !el) return;
  el.innerHTML = `<div class="q-bi" style="background:${b.color}">${b.icon}</div><div><b>${b.title}</b><small>${b.sub}</small></div>`;
  el.classList.remove('q-hidden'); el.classList.remove('q-in'); void el.offsetWidth; el.classList.add('q-in');
  // viele Meldungen auf einmal (z. B. alter Spielstand) schneller durchschalten
  setTimeout(() => { el.classList.add('q-hidden'); FEAT.banner.shift(); if (FEAT.banner.length) setTimeout(showBanner, 150); }, FEAT.banner.length > 3 ? 1200 : 2600);
}
if (HAS_DOM) document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#q-banner')) openQuests('quests'); });

// ======================================================================= Schurke & Großeinsatz: Meldungen
Game.on('bigSpawn', ({inc}) => banner(BIG[inc.bi].icon, 'Großeinsatz: ' + BIG[inc.bi].name, `${DISTRICTS[inc.d].name} · ${inc.need} Helden nötig · ×10 ⭐`, '#e0762f'));
Game.on('bigFailed', ({inc}) => banner('⌛', 'Großeinsatz verpasst', BIG[inc.bi].name + ' – das Team war nicht rechtzeitig komplett', '#7a3340'));
Game.on('bossSpawn', ({boss: b}) => banner('⚠️', `${b.name} greift an!`, `${VILLAINS[b.v].title} im Viertel ${DISTRICTS[b.d].name} · Tippen & Helden schicken!`, '#c0263d'));
Game.on('bossEscaped', ({boss: b}) => banner('💨', `${b.name} ist entkommen`, 'Beim nächsten Mal mehr Helden schicken!', '#7a3340'));
Game.on('bossDefeated', ({boss: b, value}) => {
  banner('🏆', `${b.name} besiegt!`, `+${fmt(value)} ⭐ · die Stadt jubelt`, '#159a66');
  const p = iso(b.x, b.y);
  if (typeof pops !== 'undefined') pops.push({wx: p.x, wy: p.y - 70, text: '+' + fmt(value) + ' ⭐', t: 2.2});
  if (typeof burstAt === 'function') { burstAt(p.x, p.y - 40, VILLAINS[b.v].c2, 40); burstAt(p.x, p.y - 40, '#ffd23f', 30); }
});
Game.on('bossHit', ({boss: b, dmg, tap}) => { if (tap) FEAT.hitPops.push({x: b.x, y: b.y, t: 0.8, ox: (Math.random() - 0.5) * 30, text: '💥'}); });

// ======================================================================= Schurke zeichnen (Welt)
function drawVillain(c, x, y, V, flash, t) {
  c.save(); c.translate(x, y);
  // Aura
  const au = c.createRadialGradient(0, 0, 4, 0, 0, 40);
  au.addColorStop(0, V.c2 + '88'); au.addColorStop(1, V.c2 + '00');
  c.fillStyle = au; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill();
  const eyes = (ex, ey, sp, r) => {
    c.fillStyle = V.eye; c.shadowColor = V.eye; c.shadowBlur = 8;
    c.beginPath(); c.ellipse(ex - sp, ey, r, r * 0.6, 0.25, 0, Math.PI * 2); c.ellipse(ex + sp, ey, r, r * 0.6, -0.25, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
  };
  const wob = Math.sin(t * 3);
  switch (V.shape) {
    case 'robot': {
      c.fillStyle = shade(V.c1, -0.3); c.fillRect(-9, 10, 6, 12); c.fillRect(3, 10, 6, 12);
      c.fillStyle = V.c1; rrect(c, -15, -10, 30, 24, 6); c.fill();
      c.fillStyle = shade(V.c1, 0.2); rrect(c, -11, -6, 22, 8, 3); c.fill();
      c.fillStyle = V.c2; c.beginPath(); c.arc(0, 6, 4, 0, Math.PI * 2); c.fill();
      // Arme mit Klauen
      c.strokeStyle = shade(V.c1, -0.2); c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-15, -4); c.lineTo(-24, 6 + wob * 3); c.moveTo(15, -4); c.lineTo(24, 6 - wob * 3); c.stroke();
      c.strokeStyle = V.c2; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(-24, 6 + wob * 3); c.lineTo(-28, 12 + wob * 3); c.moveTo(-24, 6 + wob * 3); c.lineTo(-21, 13 + wob * 3);
      c.moveTo(24, 6 - wob * 3); c.lineTo(28, 12 - wob * 3); c.moveTo(24, 6 - wob * 3); c.lineTo(21, 13 - wob * 3); c.stroke();
      // Kopf
      c.fillStyle = shade(V.c1, -0.1); rrect(c, -10, -28, 20, 17, 4); c.fill();
      c.fillStyle = '#1b1b2a'; rrect(c, -8, -23, 16, 6, 3); c.fill();
      c.fillStyle = V.eye; c.shadowColor = V.eye; c.shadowBlur = 8; c.fillRect(-6 + Math.sin(t * 2) * 4, -22, 5, 4); c.shadowBlur = 0;
      c.strokeStyle = shade(V.c1, -0.3); c.lineWidth = 2; c.beginPath(); c.moveTo(0, -28); c.lineTo(0, -36); c.stroke();
      c.fillStyle = Math.sin(t * 8) > 0 ? '#ff3d3d' : '#6a1010'; c.beginPath(); c.arc(0, -37, 2.5, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'witch': {
      for (let k = 0; k < 4; k++) { c.fillStyle = V.c2 + '55'; c.beginPath(); c.arc(Math.sin(t * 2 + k * 1.6) * 16, 18 + Math.cos(t * 2 + k) * 3, 8, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = V.c1; c.beginPath(); c.moveTo(0, -18); c.quadraticCurveTo(-20, 4, -17 + wob * 2, 20); c.lineTo(17 - wob * 2, 20); c.quadraticCurveTo(20, 4, 0, -18); c.fill();
      c.fillStyle = '#d9c7f2'; c.beginPath(); c.arc(0, -19, 8, 0, Math.PI * 2); c.fill();
      eyes(0, -19, 3.4, 2);
      c.fillStyle = shade(V.c1, -0.35); c.beginPath(); c.ellipse(0, -25, 15, 3.5, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(-9, -26); c.quadraticCurveTo(0, -40, 9 + wob * 3, -50); c.quadraticCurveTo(4, -36, 9, -26); c.fill();
      c.fillStyle = V.c2; c.fillRect(-9, -29, 18, 3);
      // Zauberstab
      c.strokeStyle = '#6b4a2b'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(14, -4); c.lineTo(24, -18); c.stroke();
      c.fillStyle = V.eye; c.shadowColor = V.eye; c.shadowBlur = 10; c.beginPath(); c.arc(24, -19, 3 + Math.abs(wob), 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
      break;
    }
    case 'kraken': {
      c.strokeStyle = V.c2; c.lineCap = 'round';
      for (let k = 0; k < 6; k++) {
        const a = -0.9 + k * 0.36, ph = t * 3 + k;
        c.lineWidth = 5 - k % 2;
        c.beginPath(); c.moveTo(Math.sin(a) * 10, 6);
        c.bezierCurveTo(Math.sin(a) * 22, 16 + Math.sin(ph) * 5, Math.sin(a) * 30 + Math.cos(ph) * 6, 22, Math.sin(a) * 34 + Math.sin(ph) * 5, 12 + Math.cos(ph) * 6);
        c.stroke();
      }
      const g = c.createRadialGradient(-5, -16, 3, 0, -8, 22); g.addColorStop(0, shade(V.c1, 0.3)); g.addColorStop(1, V.c1);
      c.fillStyle = g; c.beginPath(); c.ellipse(0, -8, 18, 21 + wob, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = shade(V.c1, -0.25); [[-8, -20], [7, -24], [10, -10]].forEach(s => { c.beginPath(); c.arc(s[0], s[1], 2.5, 0, Math.PI * 2); c.fill(); });
      eyes(0, -4, 7, 4);
      c.fillStyle = '#111'; c.beginPath(); c.arc(-7, -4, 1.6, 0, Math.PI * 2); c.arc(7, -4, 1.6, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'storm': {
      c.fillStyle = shade(V.c1, -0.3); c.beginPath(); c.moveTo(-6, -14); c.quadraticCurveTo(-26, 4, -22 + wob * 3, 22); c.lineTo(22 - wob * 3, 22); c.quadraticCurveTo(26, 4, 6, -14); c.fill();
      c.fillStyle = V.c1; rrect(c, -11, -14, 22, 30, 7); c.fill();
      c.fillStyle = V.c2; c.beginPath(); c.moveTo(2, -10); c.lineTo(-4, 2); c.lineTo(1, 2); c.lineTo(-2, 12); c.lineTo(6, -1); c.lineTo(1, -1); c.closePath(); c.fill();
      c.fillStyle = '#e9c3a0'; c.beginPath(); c.arc(0, -22, 8, 0, Math.PI * 2); c.fill();
      c.fillStyle = V.c2; c.beginPath(); c.moveTo(-8, -20); c.lineTo(8, -20); c.lineTo(3, -8); c.lineTo(0, -3); c.lineTo(-3, -8); c.closePath(); c.fill();
      c.fillStyle = '#4a4f66'; c.beginPath(); c.arc(0, -25, 9, Math.PI, 0); c.fill();
      c.beginPath(); c.moveTo(-8, -28); c.lineTo(-15, -38); c.lineTo(-5, -31); c.moveTo(8, -28); c.lineTo(15, -38); c.lineTo(5, -31); c.fill();
      eyes(0, -22, 3.5, 1.8);
      if (Math.sin(t * 5) > 0.7) { c.strokeStyle = V.eye; c.lineWidth = 2; c.beginPath(); c.moveTo(18, -30); c.lineTo(24, -20); c.lineTo(20, -18); c.lineTo(28, -6); c.stroke(); }
      break;
    }
    case 'slime': {
      const sq = 1 + Math.sin(t * 4) * 0.08;
      const g = c.createRadialGradient(-6, -12, 3, 0, -4, 26); g.addColorStop(0, V.c2); g.addColorStop(1, V.c1);
      c.fillStyle = g; c.beginPath(); c.moveTo(-22 * sq, 18);
      c.bezierCurveTo(-26 * sq, -8, -12, -26 / sq, 0, -26 / sq); c.bezierCurveTo(12, -26 / sq, 26 * sq, -8, 22 * sq, 18);
      c.quadraticCurveTo(14, 13, 8, 19); c.quadraticCurveTo(0, 14, -8, 19); c.quadraticCurveTo(-14, 13, -22 * sq, 18); c.fill();
      c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(-9, -14, 4, 6, -0.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(-7, -6, 5, 0, Math.PI * 2); c.arc(7, -6, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#1b2a10'; c.beginPath(); c.arc(-6 + wob, -5, 2.4, 0, Math.PI * 2); c.arc(8 + wob, -5, 2.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#1b2a10'; c.lineWidth = 2; c.beginPath(); c.arc(0, 4, 6, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(-9, -24 / sq); c.lineTo(-10, -34 / sq); c.lineTo(-4, -29 / sq); c.lineTo(0, -37 / sq); c.lineTo(4, -29 / sq); c.lineTo(10, -34 / sq); c.lineTo(9, -24 / sq); c.closePath(); c.fill();
      break;
    }
    default: { // shadow
      for (let k = 0; k < 5; k++) { c.fillStyle = 'rgba(20,10,30,.35)'; c.beginPath(); c.arc(Math.sin(t * 1.5 + k * 1.3) * 18, 14 + Math.cos(t * 2 + k) * 4, 9, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = V.c1; c.beginPath(); c.moveTo(0, -38); c.quadraticCurveTo(-22, -24, -20 + wob * 2, 20); c.lineTo(20 - wob * 2, 20); c.quadraticCurveTo(22, -24, 0, -38); c.fill();
      c.fillStyle = '#0a0a14'; c.beginPath(); c.ellipse(0, -20, 9, 10, 0, 0, Math.PI * 2); c.fill();
      eyes(0, -21, 4, 2.6);
      c.strokeStyle = V.c2; c.lineWidth = 1.5; c.globalAlpha = 0.7;
      c.beginPath(); c.moveTo(-14, 0); c.quadraticCurveTo(0, 8, 14, 0); c.stroke(); c.globalAlpha = 1;
    }
  }
  if (flash > 0) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(255,255,255,${flash * 4})`; c.fillRect(-45, -55, 90, 85); c.globalCompositeOperation = 'source-over'; }
  c.restore();
}
Game.on('drawWorld', ({ctx: c}) => {
  if (!boss) return;
  const b = boss, V = VILLAINS[b.v], p = iso(b.x, b.y), alt = 26 + Math.sin(time * 2) * 3;
  // Schatten & Warnring am Boden
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(p.x, p.y, 22, 11, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = V.c2; c.globalAlpha = 0.5 + 0.3 * Math.sin(time * 5); c.lineWidth = 2.5;
  c.beginPath(); c.ellipse(p.x, p.y, 32, 16, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
  const sh = b.hitT > 0 ? (Math.random() - 0.5) * 4 : 0;
  c.save(); c.translate(p.x + sh, p.y - alt); c.scale(1.35, 1.35);
  drawVillain(c, 0, 0, V, b.hitT, time);
  c.restore();
  // Energiestrahlen der kämpfenden Helden
  b.team.forEach(i => {
    const h = rt[i]; if (h.inc !== b || h.st !== 'work') return;
    const q = iso(h.x, h.y);
    c.strokeStyle = HEROES[i].c2; c.globalAlpha = 0.55 + 0.35 * Math.sin(time * 20 + i); c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(q.x, q.y - 40); c.lineTo(p.x + (Math.random() - 0.5) * 8, p.y - alt + (Math.random() - 0.5) * 8); c.stroke();
    c.globalAlpha = 1;
  });
});

// ======================================================================= Bildschirm: Boss-Leiste, Pfeile, Tippen
function edgeArrow(c, sx, sy, color, icon, target, urgent) {
  const A = typeof safeArea === 'function' ? safeArea() : {top: 60, right: 0, dockR: 0, dockTop: H};
  const m = 24, L = m, Rr = W - A.right - m, T = A.top + 18, B = H - m;
  if (sx > L && sx < Rr && sy > T && sy < B) return;
  const cx = (L + Rr) / 2, cy = (T + B) / 2, dx = sx - cx, dy = sy - cy;
  const k = Math.min((Rr - cx) / Math.abs(dx || 1e-6), (B - cy) / Math.abs(dy || 1e-6));
  let ax = clamp(cx + dx * k, L, Rr), ay = clamp(cy + dy * k, T, B);
  if (ax < A.dockR && ay > A.dockTop - 20) { if (A.dockTop - 22 - ay > A.dockR + 20 - ax || A.dockR + 20 > Rr) ay = A.dockTop - 22; else ax = A.dockR + 20; }
  // nicht übereinander: etwas verschieben, wenn schon ein Pfeil da ist
  const side = ax <= L + 0.5 || ax >= Rr - 0.5;
  for (let n = 0; n < 8 && FEAT.arrows.some(o => Math.hypot(o.x - ax, o.y - ay) < 34); n++) {
    if (side) ay = clamp(ay + (ay < cy ? 36 : -36), T, B); else ax = clamp(ax + (ax < cx ? 36 : -36), L, Rr);
  }
  const a = Math.atan2(sy - ay, sx - ax);
  const pu = 1 + (urgent ? 0.14 : 0.08) * Math.sin(time * (urgent ? 10 : 6)), R0 = (target.small ? 14 : 17) * pu;
  c.save(); c.translate(ax, ay);
  c.fillStyle = color; c.beginPath(); c.arc(0, 0, R0, 0, Math.PI * 2); c.fill();
  c.rotate(a); c.beginPath(); c.moveTo(R0 + 8, 0); c.lineTo(R0 - 2, -7); c.lineTo(R0 - 2, 7); c.closePath(); c.fill(); c.rotate(-a);
  c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, R0, 0, Math.PI * 2); c.stroke();
  c.font = (target.small ? 13 : 16) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(icon, 0, 1);
  c.restore();
  FEAT.arrows.push({x: ax, y: ay, target});
}
Game.on('drawScreen', ({ctx: c, dt}) => {
  FEAT.arrows.length = 0;
  // Pfeile zu Großeinsätzen außerhalb des Bildschirms
  incidents.forEach(inc => { if (inc.big && inc.team.length < inc.need && !inc._vis) { const p = iso(inc.gx + 0.5, inc.gy + 0.5), s = toScreen(p.x, p.y - 40);
    edgeArrow(c, s.x, s.y, '#e0762f', BIG[inc.bi].icon, {x: inc.gx + 0.5, y: inc.gy + 0.5}); } });
  // Pfeile zu normalen offenen Notrufen außerhalb (höchstens 4, die dringendsten)
  incidents.filter(inc => !inc.big && inc.hero < 0 && inc._vis === false).sort((a, b) => a.life - b.life).slice(0, 4).forEach(inc => {
    const p = iso(inc.gx + 0.5, inc.gy + 0.5), s = toScreen(p.x, p.y - 30), urgent = inc.life < 12;
    edgeArrow(c, s.x, s.y, urgent ? '#e2414f' : 'rgba(40,52,110,.92)', TYPES[inc.type].icon, {x: inc.gx + 0.5, y: inc.gy + 0.5, small: true}, urgent);
  });
  if (boss) {
    const b = boss, V = VILLAINS[b.v], p = iso(b.x, b.y), s = toScreen(p.x, p.y - 26 * 1.35 - 8);
    b.sx = s.x; b.sy = s.y; b.sr = Math.max(34, 44 * zoom);
    // Lebensleiste + Name + Zeit
    const w = 120, x0 = clamp(s.x, 80, W - 80) - w / 2, y0 = clamp(s.y - 58 * zoom - 22, 96, H - 60), bx = x0 + w / 2;
    c.fillStyle = 'rgba(12,17,40,.88)'; rrect(c, x0 - 6, y0 - 17, w + 12, 33, 9); c.fill();
    c.font = '800 10.5px -apple-system,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; c.fillText(`👾 ${b.name} · Stufe ${b.lvl}`, bx, y0 - 8);
    c.fillStyle = 'rgba(255,255,255,.15)'; rrect(c, x0, y0 + 1, w, 9, 4.5); c.fill();
    const f = Math.max(0, b.hp / b.max);
    c.fillStyle = f > 0.5 ? '#ff5d6c' : f > 0.25 ? '#ff8a3d' : '#ffd23f'; rrect(c, x0, y0 + 1, Math.max(4, w * f), 9, 4.5); c.fill();
    // Zeit-Ring links
    c.strokeStyle = b.life < 15 ? '#ff5d6c' : '#9aa6d1'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(x0 - 18, y0 - 1, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (b.life / b.maxLife)); c.stroke();
    c.font = '800 8px sans-serif'; c.fillStyle = '#fff'; c.fillText(Math.ceil(b.life), x0 - 18, y0 - 0.5);
    // Hinweis
    if (S.stats.boss === 0 || b.team.length === 0) {
      c.font = '24px sans-serif'; c.fillText('👆', s.x + 18, s.y + 34 + Math.sin(time * 8) * 4);
      label(bx, y0 - 32, b.team.length ? 'Weiter tippen!' : 'Antippen: angreifen & Helden schicken!', '#c0263d');
    }
    // Treffer-Effekte
    for (let k = FEAT.hitPops.length - 1; k >= 0; k--) {
      const hp = FEAT.hitPops[k]; hp.t -= dt; if (hp.t <= 0) { FEAT.hitPops.splice(k, 1); continue; }
      c.globalAlpha = Math.min(1, hp.t * 2); c.font = `${18 + (0.8 - hp.t) * 20}px sans-serif`;
      c.fillText(hp.text, s.x + hp.ox, s.y - (0.8 - hp.t) * 40); c.globalAlpha = 1;
    }
    edgeArrow(c, s.x, s.y + 20, '#c0263d', '👾', {x: b.x, y: b.y});
  }
  c.textBaseline = 'alphabetic';
});
Game.tapHandlers.push((x, y) => {
  // Pfeil am Rand: Kamera hinbewegen
  for (const a of FEAT.arrows) if (Math.hypot(x - a.x, y - a.y) < 26) { const p = iso(a.target.x, a.target.y);
    if (typeof focusWorld === 'function') focusWorld(p.x, p.y - 30); else { cam.x = p.x; cam.y = p.y - 20; } return true; }
  if (boss && boss.sx != null && Math.hypot(x - boss.sx, y - boss.sy) < boss.sr) { tapBoss(); return true; }
  return false;
});
