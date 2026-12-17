'use strict';
/* logic.js – Spielzustand, Notrufe, Helden, Käufe (Gameplay-Agent) */
// ==== Zustand
function fresh() {
  return {
    pts: 0, total: 0, rescued: 0, solved: 0,
    rooms: Object.fromEntries(ROOMS.map(r => [r.id, r.id === 'quartier' ? 1 : 0])),
    gear: {}, heroes: HEROES.map((_, i) => ({own: i === 0, lvl: 1})),
    districts: [true, false, false, false, false], tut: 0, last: Date.now(),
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
  } catch (e) {}
}
function save() { S.last = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }

// ==== Werte
const R = id => S.rooms[id];
const capacity   = () => 1 + R('quartier');
const ownedCount = () => S.heroes.filter(h => h.own).length;
const roomCost   = r => r.base * Math.pow(r.g, S.rooms[r.id]);
const trainCost  = i => (15 + RECRUIT[i] * 0.3) * Math.pow(1.8, S.heroes[i].lvl - 1);
const typeUnlocked = t => t === 0 || GEAR.some(g => g.type === t && S.gear[g.id]);
const ptsMult    = () => (1 + 0.3 * R('labor')) * (S.gear.radio ? 1.5 : 1);
const flySpeed   = i => 2.4 * (1 + 0.2 * R('hangar')) * (S.gear.jet ? 1.5 : 1) * (1 + 0.1 * (S.heroes[i].lvl - 1));
const workTime   = (t, i) => TYPES[t].work / ((1 + 0.25 * R('training')) * (1 + 0.15 * (S.heroes[i].lvl - 1)));
const reward     = inc => TYPES[inc.type].rew * DISTRICTS[inc.d].mult * ptsMult();
const unlockedDistricts = () => S.districts.filter(Boolean).length;
const spawnEvery = () => 5 / (1 + 0.35 * R('funkturm')) / (1 + 0.3 * (unlockedDistricts() - 1));
const maxIncidents = () => 3 + R('funkturm') + 2 * (unlockedDistricts() - 1);
const rankName = () => RANKS.filter(r => S.rescued >= r[0]).pop()[1];

// ==== Laufzeit (Helden & Notrufe)
const HQ_POS = {x: C - 0.5, y: C - 0.5};
let rt = HEROES.map(() => ({st: 'idle', x: HQ_POS.x, y: HQ_POS.y, fx: 0, fy: 0, tx: 0, ty: 0, t: 0, dur: 0, inc: null}));
let incidents = [], spawnT = 2, autoT = 0, missedT = 0;

function spawnIncident() {
  if (incidents.length >= maxIncidents()) return;
  const cand = [];
  for (const row of tiles) for (const t of row)
    if (t.kind === 'bld' && S.districts[t.d] && !incidents.some(i => i.gx === t.gx && i.gy === t.gy)) cand.push(t);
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
function freeHero() { for (let i = 0; i < HEROES.length; i++) if (S.heroes[i].own && rt[i].st === 'idle') return i; return -1; }
function dispatch(inc, manual) {
  if (inc.hero >= 0) return false;
  const i = freeHero();
  if (i < 0) { if (manual) Game.emit('nohero', {full: ownedCount() >= capacity()}); return false; }
  const h = rt[i];
  inc.hero = i;
  Object.assign(h, {st: 'out', fx: HQ_POS.x, fy: HQ_POS.y, tx: inc.gx + 0.5, ty: inc.gy + 0.5, t: 0, inc});
  h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
  if (S.tut === 0) S.tut = 1;
  Game.emit('dispatch', {inc, hero: i, manual});
  return true;
}
function tick(dt, visual) {
  // Notrufe erzeugen
  spawnT -= dt;
  while (spawnT <= 0) { spawnIncident(); spawnT += spawnEvery() * (0.6 + Math.random() * 0.8); }
  // Notrufe verfallen
  for (let k = incidents.length - 1; k >= 0; k--) {
    const inc = incidents[k];
    if (inc.hero < 0) { inc.life -= dt; if (inc.life <= 0) { incidents.splice(k, 1); missedT++; if (visual) Game.emit('missed', {inc}); } }
  }
  // Leitstelle
  if (R('leitstelle') > 0) {
    autoT += dt;
    const every = 7 / R('leitstelle');
    while (autoT >= every) {
      autoT -= every;
      const open = incidents.filter(i => i.hero < 0).sort((a, b) => a.life - b.life);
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
        h.st = 'work'; h.t = 0; h.dur = workTime(h.inc.type, i);
        if (visual) Game.emit('arrive', {inc: h.inc, hero: i});
      }
    } else if (h.st === 'work' && h.t >= h.dur) {
      const inc = h.inc, v = reward(inc);
      S.pts += v; S.total += v; S.rescued += TYPES[inc.type].ppl; S.solved++;
      incidents = incidents.filter(x => x !== inc);
      if (visual) Game.emit('solved', {inc, hero: i, value: v});
      Object.assign(h, {st: 'back', fx: h.x, fy: h.y, tx: HQ_POS.x, ty: HQ_POS.y, t: 0, inc: null});
      h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
      if (S.tut === 1) S.tut = 2;
    }
  });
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

