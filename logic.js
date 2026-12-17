'use strict';
/* logic.js – Spielzustand, Notrufe, Großeinsätze, Schurken, Helden, Käufe (Gameplay-Agent) */
// ==== Zustand
function fresh() {
  return {
    pts: 0, total: 0, rescued: 0, solved: 0,
    rooms: Object.fromEntries(ROOMS.map(r => [r.id, r.id === 'quartier' ? 1 : 0])),
    gear: {}, heroes: HEROES.map((_, i) => ({own: i === 0, lvl: 1})),
    districts: [true, false, false, false, false], tut: 0, last: Date.now(),
    // ab Version 3 (Gameplay-Ausbau) – alte Spielstände bekommen diese Standardwerte
    stats: {byType: TYPES.map(() => 0), big: 0, boss: 0, taps: 0, quests: 0},
    quests: [], qn: 0, qSwap: 0, // aktive Aufträge, Zähler erzeugter Aufträge, letzter Tausch (ms)
    ach: {},                     // erreichte Erfolge {id: true}
    rankIdx: -1,                 // höchster belohnter Rang (-1 = noch nicht gesetzt)
    era: 0, fame: 0, eraTotal: 0, // Neue Ära: Anzahl, Ruhm (dauerhaft), ⭐ in dieser Ära
    bossLvl: 0,                  // besiegte Schurken (macht neue stärker & wertvoller)
  };
}
let S = fresh();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!d) return;
    const f = fresh();
    S = Object.assign(f, d);
    S.rooms = Object.assign(f.rooms, d.rooms);
    S.heroes = HEROES.map((_, i) => Object.assign({own: false, lvl: 1}, d.heroes && d.heroes[i]));
    S.stats = Object.assign(fresh().stats, d.stats);
    S.stats.byType = TYPES.map((_, k) => (d.stats && d.stats.byType && d.stats.byType[k]) || 0);
    if (!Array.isArray(S.quests)) S.quests = [];
    if (!S.ach || typeof S.ach !== 'object') S.ach = {};
    if (d.eraTotal == null) S.eraTotal = S.total || 0;
  } catch (e) {}
  if (S.rankIdx < 0) S.rankIdx = rankIndex(); // alter Spielstand: bisherige Ränge ohne Nachzahlung
}
function save() { S.last = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }

// ==== Werte
const R = id => S.rooms[id];
const capacity   = () => 1 + R('quartier');
const ownedCount = () => S.heroes.filter(h => h.own).length;
const roomCost   = r => r.base * Math.pow(r.g, S.rooms[r.id]);
const trainCost  = i => (15 + RECRUIT[i] * 0.3) * Math.pow(1.8, S.heroes[i].lvl - 1);
const typeUnlocked = t => t === 0 || GEAR.some(g => g.type === t && S.gear[g.id]);
// Dauer-Bonus aus Erfolgen (+2 % je Erfolg), Rängen (+4 % je Rang) und Ruhm aus Neuen Ären (+10 % je Ruhm)
const achCount   = () => Object.keys(S.ach).length;
const bonusMult  = () => (1 + 0.02 * achCount() + 0.04 * Math.max(0, S.rankIdx)) * (1 + ERA.fameBonus * S.fame);
const ptsMult    = () => (1 + 0.3 * R('labor')) * (S.gear.radio ? 1.5 : 1) * bonusMult();
const flySpeed   = i => 2.4 * (1 + 0.2 * R('hangar')) * (S.gear.jet ? 1.5 : 1) * (1 + 0.1 * (S.heroes[i].lvl - 1));
const heroPower  = i => (1 + 0.25 * R('training')) * (1 + 0.15 * (S.heroes[i].lvl - 1));
const workTime   = (t, i) => TYPES[t].work / heroPower(i);
const reward     = inc => inc.big ? BIG[inc.bi].rew * DISTRICTS[inc.d].mult * ptsMult() : TYPES[inc.type].rew * DISTRICTS[inc.d].mult * ptsMult();
const unlockedDistricts = () => S.districts.filter(Boolean).length;
const spawnEvery = () => 5 / (1 + 0.35 * R('funkturm')) / (1 + 0.3 * (unlockedDistricts() - 1));
const maxIncidents = () => 3 + R('funkturm') + 2 * (unlockedDistricts() - 1);
const rankIndex  = () => { let k = 0; RANKS.forEach((r, j) => { if (S.rescued >= r[0]) k = j; }); return k; };
const rankName   = () => RANKS[rankIndex()][1];
// „Grundwert“: was ein typischer guter Notruf gerade bringt – Maßstab für Auftrags-, Erfolgs- und Boss-Belohnungen
function unitValue() {
  let t = 0; TYPES.forEach((_, k) => { if (typeUnlocked(k)) t = k; });
  let m = 1; DISTRICTS.forEach((D, k) => { if (S.districts[k]) m = Math.max(m, D.mult); });
  return TYPES[Math.max(0, t - 1)].rew * Math.sqrt(m) * ptsMult();
}
function earn(v) { S.pts += v; S.total += v; S.eraTotal += v; }

// ==== Laufzeit (Helden & Notrufe)
const HQ_POS = {x: C - 0.5, y: C - 0.5};
let rt = HEROES.map(() => ({st: 'idle', x: HQ_POS.x, y: HQ_POS.y, fx: 0, fy: 0, tx: 0, ty: 0, t: 0, dur: 0, inc: null}));
let incidents = [], spawnT = 2, autoT = 0, missedT = 0;
let boss = null;               // aktiver Schurke (siehe ARCHITEKTUR.md) oder null
let bigT = 40, bossT = 100, chaosT = 0;

function freeTiles(dPref) {
  const cand = [];
  for (const row of tiles) for (const t of row)
    if (t.kind === 'bld' && S.districts[t.d] && (dPref == null || t.d === dPref) && !incidents.some(i => i.gx === t.gx && i.gy === t.gy)) cand.push(t);
  return cand;
}
function spawnIncident(dPref) {
  if (incidents.length >= maxIncidents() + (dPref != null ? 2 : 0)) return;
  const cand = freeTiles(dPref);
  if (!cand.length) return;
  const t = cand[Math.floor(Math.random() * cand.length)];
  const types = TYPES.map((_, k) => k).filter(typeUnlocked);
  const w = types.map(k => 1 + k * 0.6), sum = w.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum, type = types[0];
  for (let k = 0; k < types.length; k++) { r -= w[k]; if (r <= 0) { type = types[k]; break; } }
  const inc = {gx: t.gx, gy: t.gy, d: t.d, type, life: 40, maxLife: 40, hero: -1, born: performance.now()};
  incidents.push(inc);
  Game.emit('spawn', {inc});
}
// Großeinsatz: braucht inc.need Helden gleichzeitig
const bigReady = () => ownedCount() >= 2 && S.solved >= 12;
function bigChoices() { return BIG.map((_, k) => k).filter(k => typeUnlocked(BIG[k].req) && BIG[k].need <= Math.max(2, ownedCount())); }
function spawnBig() {
  const ks = bigChoices(); if (!ks.length) return null;
  const cand = freeTiles(); if (!cand.length) return null;
  // neuere (stärkere) Arten bevorzugen, ältere bleiben möglich
  const w = ks.map((_, j) => 1 + j * 1.5), sum = w.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum, bi = ks[0];
  for (let j = 0; j < ks.length; j++) { r -= w[j]; if (r <= 0) { bi = ks[j]; break; } }
  // bevorzugt im wertvollsten Viertel
  const best = Math.max(...cand.map(t => t.d)), pool = Math.random() < 0.6 ? cand.filter(t => t.d === best) : cand;
  const t = pool[Math.floor(Math.random() * pool.length)], B = BIG[bi];
  const need = Math.min(B.need, Math.max(2, ownedCount()));
  const inc = {gx: t.gx, gy: t.gy, d: t.d, type: B.req, big: true, bi, need, team: [], prog: 0,
    life: 70, maxLife: 70, hero: -1, born: performance.now()};
  incidents.push(inc);
  Game.emit('bigSpawn', {inc});
  return inc;
}
const needsHero = inc => inc.big ? inc.team.length < inc.need : inc.hero < 0;
function freeHero() { for (let i = 0; i < HEROES.length; i++) if (S.heroes[i].own && rt[i].st === 'idle') return i; return -1; }
function sendHero(i, tx, ty, target) {
  const h = rt[i];
  Object.assign(h, {st: 'out', fx: h.x, fy: h.y, tx, ty, t: 0, inc: target});
  if (h.fx == null || isNaN(h.fx)) { h.fx = HQ_POS.x; h.fy = HQ_POS.y; }
  h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
}
function goHome(i) {
  const h = rt[i];
  Object.assign(h, {st: 'back', fx: h.x, fy: h.y, tx: HQ_POS.x, ty: HQ_POS.y, t: 0, inc: null});
  h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
}
function dispatch(inc, manual) {
  if (!needsHero(inc)) return false;
  const i = freeHero();
  if (i < 0) { if (manual) Game.emit('nohero', {full: ownedCount() >= capacity()}); return false; }
  if (inc.big) { inc.team.push(i); if (inc.hero < 0) inc.hero = i; } else inc.hero = i;
  const k = inc.big ? inc.team.length - 1 : 0, off = inc.big ? [[0, 0], [-0.35, 0.25], [0.3, -0.3]][k % 3] : [0, 0];
  sendHero(i, inc.gx + 0.5 + off[0], inc.gy + 0.5 + off[1], inc);
  if (S.tut === 0) S.tut = 1;
  Game.emit('dispatch', {inc, hero: i, manual});
  if (inc.big) Game.emit('bigJoin', {inc, hero: i, n: inc.team.length});
  return true;
}
// ==== Schurken-Bosse
const bossReady = () => ownedCount() >= 2 && S.solved >= 35;
const teamPower = () => S.heroes.reduce((a, h, i) => a + (h.own ? heroPower(i) : 0), 0);
function spawnBoss() {
  const ds = S.districts.map((u, k) => u ? k : -1).filter(k => k >= 0);
  const d = Math.random() < 0.6 ? ds[ds.length - 1] : ds[Math.floor(Math.random() * ds.length)];
  const cand = []; for (const row of tiles) for (const t of row) if (t.d === d && (t.kind === 'road' || t.kind === 'bld') && Math.hypot(t.gx - C, t.gy - C) > 2.5) cand.push(t);
  if (!cand.length) return null;
  const t = cand[Math.floor(Math.random() * cand.length)], v = (S.bossLvl + Math.floor(Math.random() * 2)) % VILLAINS.length;
  const lvl = S.bossLvl + 1, hp = 20 * teamPower() * (1 + 0.06 * Math.min(S.bossLvl, 25));
  boss = {boss: true, v, name: VILLAINS[v].name, lvl, d, type: 5, x: t.gx + 0.5, y: t.gy + 0.5, gx: t.gx, gy: t.gy, tx: t.gx + 0.5, ty: t.gy + 0.5,
    hx: t.gx + 0.5, hy: t.gy + 0.5, hp, max: hp, life: 80, maxLife: 80, team: [], hitT: 0, born: performance.now(),
    value: unitValue() * (30 + 4 * Math.min(S.bossLvl, 30))};
  chaosT = 6;
  Game.emit('bossSpawn', {boss});
  return boss;
}
// Boss antippen: Schaden durch den Tipp + (falls frei) nächsten Helden losschicken
function tapBoss() {
  if (!boss) return false;
  const dmg = boss.max * 0.012;
  boss.hp -= dmg; boss.hitT = 0.15; S.stats.taps++;
  Game.emit('bossHit', {boss, dmg, tap: true});
  const i = freeHero();
  if (i >= 0) {
    boss.team.push(i);
    sendHero(i, boss.x + (Math.random() - 0.5) * 0.6, boss.y + (Math.random() - 0.5) * 0.6, boss);
    Game.emit('dispatch', {inc: boss, hero: i, manual: true, boss: true});
  }
  if (boss.hp <= 0) bossDown();
  return true;
}
function bossDown() {
  const b = boss; if (!b) return;
  const v = b.value;
  earn(v); S.rescued += 20 * b.lvl; S.stats.boss++; S.bossLvl++;
  boss = null; bossT = 150 + Math.random() * 90;
  b.team.forEach(i => { if (rt[i].inc === b) goHome(i); });
  Game.emit('bossDefeated', {boss: b, value: v});
}
function bossEscape() {
  const b = boss; boss = null; bossT = 120 + Math.random() * 60;
  b.team.forEach(i => { if (rt[i].inc === b) goHome(i); });
  Game.emit('bossEscaped', {boss: b});
}
function tickBoss(dt, visual) {
  if (!boss) {
    if (!visual || !bossReady()) return;
    bossT -= dt; if (bossT <= 0) { if (!spawnBoss()) bossT = 30; }
    return;
  }
  const b = boss;
  b.life -= dt; b.hitT = Math.max(0, b.hitT - dt);
  // langsam durch das Viertel ziehen
  const dx = b.tx - b.x, dy = b.ty - b.y, dd = Math.hypot(dx, dy);
  if (dd < 0.05) { b.tx = clamp(b.hx + (Math.random() - 0.5) * 4, 1, N - 2); b.ty = clamp(b.hy + (Math.random() - 0.5) * 4, 1, N - 2);
    const tt = tiles[Math.floor(b.ty)][Math.floor(b.tx)]; if (!tt || tt.d !== b.d || tt.kind === 'hq') { b.tx = b.hx; b.ty = b.hy; } }
  else { const s = Math.min(dd, 0.35 * dt); b.x += dx / dd * s; b.y += dy / dd * s; }
  b.gx = Math.floor(b.x); b.gy = Math.floor(b.y);
  // Chaos: zusätzliche Notrufe im Viertel
  chaosT -= dt; if (chaosT <= 0) { chaosT = 9; spawnIncident(b.d); }
  // Helden kämpfen
  let dmg = 0;
  b.team.forEach(i => { if (rt[i].inc === b && rt[i].st === 'work') dmg += heroPower(i) * dt; });
  b.hp -= dmg;
  if (b.hp <= 0) bossDown();
  else if (b.life <= 0) bossEscape();
}

function finishBig(inc) {
  const B = BIG[inc.bi], v = reward(inc);
  earn(v); S.rescued += B.ppl; S.solved++; S.stats.big++;
  incidents = incidents.filter(x => x !== inc);
  Game.emit('solved', {inc, hero: inc.team[0], value: v, big: true});
  Game.emit('bigSolved', {inc, value: v, team: inc.team.slice()});
  inc.team.forEach(i => { if (rt[i].inc === inc) goHome(i); });
}
function tick(dt, visual) {
  // Notrufe erzeugen
  spawnT -= dt;
  while (spawnT <= 0) { spawnIncident(); spawnT += spawnEvery() * (0.6 + Math.random() * 0.8); }
  // Großeinsätze (nur im laufenden Spiel)
  if (visual && bigReady()) {
    bigT -= dt;
    const maxBig = S.districts[3] ? 2 : 1;
    if (bigT <= 0) { if (incidents.filter(i => i.big).length < maxBig) spawnBig(); bigT = (60 + Math.random() * 50) / (1 + 0.1 * (unlockedDistricts() - 1)); }
  }
  // Notrufe verfallen (Großeinsätze, solange das Team nicht vollständig ist)
  for (let k = incidents.length - 1; k >= 0; k--) {
    const inc = incidents[k];
    if (needsHero(inc)) {
      inc.life -= dt;
      if (inc.life <= 0) {
        incidents.splice(k, 1); missedT++;
        if (inc.big) inc.team.forEach(i => { if (rt[i].inc === inc) goHome(i); });
        if (visual) { Game.emit('missed', {inc}); if (inc.big) Game.emit('bigFailed', {inc}); }
      }
    }
  }
  // Leitstelle
  if (R('leitstelle') > 0) {
    autoT += dt;
    const every = 7 / R('leitstelle');
    while (autoT >= every) {
      autoT -= every;
      const open = incidents.filter(needsHero).sort((a, b) => a.life - b.life);
      if (!open.length || !dispatch(open[0], false)) { autoT = Math.min(autoT, every); break; }
    }
  }
  // Helden bewegen
  rt.forEach((h, i) => {
    if (h.st === 'idle') return;
    h.t += dt;
    if (h.st === 'out' || h.st === 'back') {
      const f = Math.min(1, h.t / h.dur);
      h.x = h.fx + (h.tx - h.fx) * f; h.y = h.fy + (h.ty - h.fy) * f;
      if (f >= 1) {
        if (h.st === 'back') { h.st = 'idle'; return; }
        h.st = 'work'; h.t = 0;
        if (h.inc.boss) { h.dur = 1; h.ang = Math.random() * 6.28; }
        else if (h.inc.big) { h.dur = 1; h.t = h.inc.prog;
          if (h.inc.team.every(j => rt[j].st === 'work' && rt[j].inc === h.inc) && h.inc.team.length >= h.inc.need && visual) Game.emit('bigStart', {inc: h.inc}); }
        else h.dur = workTime(h.inc.type, i);
        if (visual) Game.emit('arrive', {inc: h.inc, hero: i});
      }
    } else if (h.st === 'work') {
      const inc = h.inc;
      if (inc.boss) { // um den Schurken kreisen
        h.ang = (h.ang || 0) + dt * 1.6; h.t = 1 - Math.max(0, inc.hp) / inc.max;
        const ox = inc.x + Math.cos(h.ang) * 0.7, oy = inc.y + Math.sin(h.ang) * 0.7, f = Math.min(1, dt * 4);
        h.x += (ox - h.x) * f; h.y += (oy - h.y) * f;
      } else if (inc.big) h.t = inc.prog;
      else if (h.t >= h.dur) {
        const v = reward(inc);
        earn(v); S.rescued += TYPES[inc.type].ppl; S.solved++; S.stats.byType[inc.type]++;
        incidents = incidents.filter(x => x !== inc);
        if (visual) Game.emit('solved', {inc, hero: i, value: v});
        goHome(i);
        if (S.tut === 1) S.tut = 2;
      }
    }
  });
  // Großeinsätze: Fortschritt, sobald das ganze Team vor Ort ist
  for (const inc of incidents.slice()) {
    if (!inc.big || inc.team.length < inc.need) continue;
    const here = inc.team.filter(j => rt[j].st === 'work' && rt[j].inc === inc);
    if (here.length < inc.need) continue;
    const pw = here.reduce((a, j) => a + heroPower(j), 0) / here.length;
    inc.prog += dt * pw / BIG[inc.bi].work;
    if (inc.prog >= 1) finishBig(inc);
  }
  tickBoss(dt, visual);
  if (typeof featTick === 'function') featTick(dt, visual);
}
// ==== Neue Ära (Prestige)
const eraFameGain = () => Math.floor(2 * Math.sqrt(S.eraTotal / ERA.fameDiv));
const canNewEra   = () => S.eraTotal >= ERA.minTotal && eraFameGain() > 0;
function newEra() {
  if (!canNewEra()) return false;
  const gain = eraFameGain(), keep = {
    total: S.total, rescued: S.rescued, solved: S.solved, stats: S.stats, quests: [], qn: S.qn, ach: S.ach,
    rankIdx: S.rankIdx, era: S.era + 1, fame: S.fame + gain, bossLvl: Math.floor(S.bossLvl / 2), tut: 2,
  };
  S = Object.assign(fresh(), keep);
  rt.forEach(h => Object.assign(h, {st: 'idle', x: HQ_POS.x, y: HQ_POS.y, t: 0, dur: 0, inc: null}));
  incidents = []; boss = null; bigT = 40; bossT = 100; spawnT = 1;
  save();
  Game.emit('prestige', {era: S.era, fame: S.fame, gain});
  return true;
}
// ==== Kaufen
function pay(c) { if (S.pts < c) { Game.emit('poor', {cost: c}); return false; } S.pts -= c; return true; }
function buyRoom(r) {
  if (S.rooms[r.id] >= r.max || !pay(roomCost(r))) return;
  S.rooms[r.id]++;
  Game.emit('buy', {kind: 'room', room: r, level: S.rooms[r.id]}); save();
}
function recruit(i) {
  if (ownedCount() >= capacity()) { Game.emit('nohero', {full: true, recruit: true}); return; }
  if (!pay(RECRUIT[i])) return;
  S.heroes[i].own = true;
  Game.emit('buy', {kind: 'recruit', hero: i}); save();
}
function train(i) { if (S.heroes[i].lvl >= 20 || !pay(trainCost(i))) return; S.heroes[i].lvl++; Game.emit('buy', {kind: 'train', hero: i, level: S.heroes[i].lvl}); save(); }
function buyGear(g) {
  if (S.gear[g.id] || R('werkstatt') < g.ws || !pay(g.cost)) return;
  S.gear[g.id] = true;
  Game.emit('buy', {kind: 'gear', gear: g}); save();
}
function buyDistrict(k) {
  if (S.districts[k] || !pay(DISTRICTS[k].cost)) return;
  S.districts[k] = true;
  Game.emit('buy', {kind: 'district', district: k}); save();
}
