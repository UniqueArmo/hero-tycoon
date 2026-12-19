'use strict';
/* logic.js – Spielzustand, Notrufe, Großeinsätze, Schurken, Helden, Käufe (Gameplay-Agent) */
// ==== Zustand
function fresh() {
  return {
    pts: 0, total: 0, rescued: 0, solved: 0,
    rooms: Object.fromEntries(ROOMS.map(r => [r.id, r.id === 'quartier' ? 1 : 0])),
    gear: {}, heroes: HEROES.map((_, i) => ({own: i === 0, lvl: 1, sk: 0})),
    districts: DISTRICTS.map((_, k) => k === 0), tut: 0, last: Date.now(),
    // ab Version 3 (Gameplay-Ausbau) – alte Spielstände bekommen diese Standardwerte
    stats: {byType: TYPES.map(() => 0), big: 0, boss: 0, taps: 0, quests: 0, cheers: 0},
    quests: [], qn: 0, qSwap: 0, // aktive Aufträge, Zähler erzeugter Aufträge, letzter Tausch (ms)
    ach: {},                     // erreichte Erfolge {id: true}
    rankIdx: -1,                 // höchster belohnter Rang (-1 = noch nicht gesetzt)
    era: 0, fame: 0, eraTotal: 0, // Neue Ära: Anzahl, Ruhm (dauerhaft), ⭐ in dieser Ära
    bossLvl: 0,                  // besiegte Schurken (macht neue stärker & wertvoller)
    // ab Version 4.1
    happy: DISTRICTS.map(() => HAPPY.start), // Zufriedenheit je Viertel (0–100)
  };
}
let S = fresh();

// ==== Speichern & Laden – der Spielstand ist heilig (siehe ARCHITEKTUR.md)
// SaveGuard.blocked = true  → save() schreibt NICHTS mehr (z. B. weil der gespeicherte Stand nicht gelesen werden konnte,
// oder weil gerade ein Import/Wiederherstellen/Zurücksetzen läuft und die Seite neu lädt).
const SaveGuard = {blocked: false, reason: '', rescueKey: '', loaded: false, backedUp: false};
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function blockSaving(reason) { SaveGuard.blocked = true; SaveGuard.reason = reason; }
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
function rescueRaw(raw) {
  const k = SAVE_KEY + '_rescue_' + stamp();
  if (lsSet(k, raw)) SaveGuard.rescueKey = k;
}
// Prüft einen gespeicherten Stand (Text) – gibt das Objekt zurück oder null
function parseSave(raw) {
  try { const d = JSON.parse(raw); return d && typeof d === 'object' && !Array.isArray(d) && (typeof d.pts === 'number' || typeof d.total === 'number') ? d : null; } catch (e) { return null; }
}
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : (isFinite(+v) && v !== null && v !== '' ? +v : d));
// Alten (oder neuen) Stand ergänzend in einen frischen Stand mischen – nichts geht verloren, fehlende Felder bekommen Standardwerte
function mergeSave(d) {
  const f = fresh(), out = Object.assign(f, d);
  ['pts', 'total', 'rescued', 'solved', 'tut', 'last', 'qn', 'qSwap', 'rankIdx', 'era', 'fame', 'eraTotal', 'bossLvl']
    .forEach(k => { out[k] = num(d[k], fresh()[k]); });
  out.rooms = Object.assign(fresh().rooms, d.rooms && typeof d.rooms === 'object' ? d.rooms : {});
  ROOMS.forEach(r => { out.rooms[r.id] = clamp(Math.floor(num(out.rooms[r.id], 0)), 0, r.max); });
  out.gear = Object.assign({}, d.gear && typeof d.gear === 'object' ? d.gear : {});
  out.heroes = HEROES.map((_, i) => {
    const h = Object.assign({own: i === 0, lvl: 1, sk: 0}, Array.isArray(d.heroes) && d.heroes[i] ? d.heroes[i] : {});
    h.lvl = clamp(Math.floor(num(h.lvl, 1)), 1, 20); h.sk = clamp(Math.floor(num(h.sk, 0)), 0, 2); h.own = !!h.own; return h;
  });
  if (!out.heroes.some(h => h.own)) out.heroes[0].own = true;
  out.districts = DISTRICTS.map((_, k) => k === 0 || !!(Array.isArray(d.districts) && d.districts[k]));
  const st = d.stats && typeof d.stats === 'object' ? d.stats : {};
  out.stats = Object.assign(fresh().stats, st);
  out.stats.byType = TYPES.map((_, k) => num(st.byType && st.byType[k], 0));
  ['big', 'boss', 'taps', 'quests', 'cheers'].forEach(k => { out.stats[k] = num(out.stats[k], 0); });
  if (!Array.isArray(out.quests)) out.quests = [];
  out.quests = out.quests.filter(q => q && typeof q === 'object' && q.kind);
  if (!out.ach || typeof out.ach !== 'object' || Array.isArray(out.ach)) out.ach = {};
  if (d.eraTotal == null) out.eraTotal = out.total || 0;
  out.happy = DISTRICTS.map((_, k) => clamp(num(Array.isArray(d.happy) ? d.happy[k] : null, HAPPY.start), 0, 100));
  return out;
}
function load() {
  let raw;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { blockSaving('storage'); return; }
  if (raw == null || raw === '' || raw === 'null') { SaveGuard.loaded = false; return; } // noch kein Spielstand
  const d = parseSave(raw);
  if (!d) { rescueRaw(raw); blockSaving('parse'); return; }   // kaputt: Kopie sichern, NICHT überschreiben
  try { S = mergeSave(d); SaveGuard.loaded = true; }
  catch (e) { rescueRaw(raw); blockSaving('merge'); S = fresh(); return; }
  if (S.rankIdx < 0) S.rankIdx = rankIndex(); // alter Spielstand: bisherige Ränge ohne Nachzahlung
  autoBackup(raw);
}
// Einmal pro Tag bzw. pro Version eine Sicherung anlegen (die vorige wandert nach _prev)
function autoBackup(raw) {
  if (!raw || !parseSave(raw)) return;
  let info = null; try { info = JSON.parse(lsGet(BACKUP_KEY + '_info') || 'null'); } catch (e) {}
  const day = new Date().toDateString();
  if (info && info.day === day && info.ver === GAME_VERSION) return;
  const cur = lsGet(BACKUP_KEY);
  if (cur && cur !== raw) { lsSet(BACKUP_KEY + '_prev', cur); if (info) lsSet(BACKUP_KEY + '_prev_info', JSON.stringify(info)); }
  const d = parseSave(raw);
  if (lsSet(BACKUP_KEY, raw)) {
    lsSet(BACKUP_KEY + '_info', JSON.stringify({day, ver: GAME_VERSION, t: Date.now(), pts: d.pts, total: d.total, rescued: d.rescued}));
    SaveGuard.backedUp = true;
  }
}
function save() {
  if (SaveGuard.blocked) return false;
  S.last = Date.now();
  // Zusatzschutz: Ein frisch begonnener Stand überschreibt nie einen größeren, der inzwischen (z. B. per Import
  // oder in einem anderen Tab) gespeichert wurde.
  if (!SaveGuard.loaded) {
    const old = parseSave(lsGet(SAVE_KEY) || '');
    if (old && num(old.total, 0) > S.total) { blockSaving('newer'); return false; }
  }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); return true; } catch (e) { return false; }
}
// Alle Spielstand-Kopien (Sicherungen, Rettungskopien) – neueste zuerst
function listBackups() {
  const out = [];
  try {
    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k);
      if (!key || !key.startsWith(SAVE_KEY + '_') || key.endsWith('_info')) continue;
      const raw = lsGet(key), d = parseSave(raw || '');
      let t = 0; try { t = (JSON.parse(lsGet(key + '_info') || 'null') || {}).t || 0; } catch (e) {}
      out.push({key, ok: !!d, t: t || (d && d.last) || 0, pts: d ? num(d.pts, 0) : 0, total: d ? num(d.total, 0) : 0, rescued: d ? num(d.rescued, 0) : 0, size: (raw || '').length});
    }
  } catch (e) {}
  return out.sort((a, b) => b.t - a.t);
}
// Vor jeder gefährlichen Aktion: aktuellen Stand unter eigenem Namen sichern
function safetyCopy(tag) {
  if (!SaveGuard.blocked) save();
  const raw = lsGet(SAVE_KEY);
  if (raw && parseSave(raw)) { const k = SAVE_KEY + '_' + tag; lsSet(k, raw); lsSet(k + '_info', JSON.stringify({t: Date.now(), ver: GAME_VERSION})); return k; }
  return null;
}
function restoreSave(key) {
  const raw = lsGet(key); if (!raw || !parseSave(raw)) return false;
  safetyCopy('before_restore');
  blockSaving('restore');               // laufendes Spiel darf den wiederhergestellten Stand nicht überschreiben
  if (!lsSet(SAVE_KEY, raw)) { SaveGuard.blocked = false; return false; }
  return true;
}
function resetSave() {
  safetyCopy('before_reset');
  blockSaving('reset');
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  return true;
}
// Export/Import: alle Spiel-Schlüssel als Code (Base64-JSON). Auf dem iPhone haben Safari und die Home-Bildschirm-App
// getrennten Speicher – so lässt sich der Stand mitnehmen.
const b64e = s => btoa(unescape(encodeURIComponent(s)));
const b64d = s => decodeURIComponent(escape(atob(s)));
function exportCode() {
  if (!SaveGuard.blocked) save();
  const keys = {};
  SAVE_KEYS.forEach(k => { const v = lsGet(k); if (v != null) keys[k] = v; });
  if (!keys[SAVE_KEY]) keys[SAVE_KEY] = JSON.stringify(S);
  return 'HT1-' + b64e(JSON.stringify({app: 'herotycoon', v: 1, ver: GAME_VERSION, t: Date.now(), keys}));
}
function parseCode(code) {
  try {
    let c = String(code || '').replace(/\s+/g, '');
    const m = c.match(/HT1-([A-Za-z0-9+/=]+)/); if (!m) return null;
    const o = JSON.parse(b64d(m[1]));
    if (!o || o.app !== 'herotycoon' || !o.keys || typeof o.keys !== 'object') return null;
    const d = parseSave(o.keys[SAVE_KEY] || ''); if (!d) return null;
    return {o, d, info: {pts: num(d.pts, 0), total: num(d.total, 0), rescued: num(d.rescued, 0),
      heroes: Array.isArray(d.heroes) ? d.heroes.filter(h => h && h.own).length : 1,
      districts: Array.isArray(d.districts) ? d.districts.filter(Boolean).length : 1, t: o.t}};
  } catch (e) { return null; }
}
function importCode(parsed) {
  if (!parsed) return false;
  safetyCopy('before_import');
  blockSaving('import');
  let ok = true;
  Object.keys(parsed.o.keys).forEach(k => { if (SAVE_KEYS.includes(k) && typeof parsed.o.keys[k] === 'string') ok = lsSet(k, parsed.o.keys[k]) && ok; });
  return ok;
}
// „Leerer“ Stand? (z. B. erste Öffnung der Home-Bildschirm-App)
const isFreshState = () => S.total < 5 && S.solved === 0 && S.era === 0;

// ==== Werte
const R = id => S.rooms[id];
const capacity   = () => 1 + R('quartier');
const ownedCount = () => S.heroes.filter(h => h.own).length;
const roomCost   = r => r.base * Math.pow(r.g, S.rooms[r.id]);
const trainCost  = i => (15 + RECRUIT[i] * 0.3) * Math.pow(1.8, S.heroes[i].lvl - 1);
// Ausrüstung für eine Notruf-Art vorhanden? (Viertel-Notrufe brauchen zusätzlich ihr Viertel)
const typeGear   = t => t === 0 || GEAR.some(g => g.type === t && S.gear[g.id]);
const typeUnlocked = t => typeGear(t) && (TYPES[t].d == null || !!S.districts[TYPES[t].d]);
// Dauer-Bonus aus Erfolgen (+2 % je Erfolg), Rängen (+4 % je Rang) und Ruhm aus Neuen Ären (+10 % je Ruhm)
const achCount   = () => Object.keys(S.ach).length;
const bonusMult  = () => (1 + 0.02 * achCount() + 0.04 * Math.max(0, S.rankIdx)) * (1 + ERA.fameBonus * S.fame);
const ptsMult    = () => (1 + 0.3 * R('labor')) * (S.gear.radio ? 1.5 : 1) * bonusMult();
const flySpeed   = i => 2.8 * (1 + 0.2 * R('hangar')) * (S.gear.jet ? 1.5 : 1) * (1 + 0.1 * (S.heroes[i].lvl - 1));
const heroPower  = i => (1 + 0.25 * R('training')) * (1 + 0.15 * (S.heroes[i].lvl - 1));
// Fertigkeiten: Spezialist für bestimmte Notruf-Arten
const isSpecial  = (i, t) => !!(SKILLS[i] && SKILLS[i].types.includes(t));
const skillLvl   = i => (S.heroes[i] && S.heroes[i].sk) || 0;
const skillSpeed = (i, t) => isSpecial(i, t) ? SKILL_SPEED[skillLvl(i)] : 1;
const skillPts   = (i, t) => isSpecial(i, t) ? SKILL_PTS[skillLvl(i)] : 1;
const skillCost  = i => (40 + RECRUIT[i]) * (skillLvl(i) === 0 ? 6 : 400);
const skillReady = i => skillLvl(i) < 2 && S.heroes[i].lvl >= SKILL_LVL[skillLvl(i) + 1];
const workTime   = (t, i) => TYPES[t].work / heroPower(i) / skillSpeed(i, t);
// Zufriedenheit: 0 % → ×0,9 · 50 % → ×1,05 · 100 % → ×1,2 ⭐ in diesem Viertel
const happyOf    = d => (S.happy && S.happy[d] != null ? S.happy[d] : HAPPY.start);
const happyMult  = d => HAPPY.min + (HAPPY.max - HAPPY.min) * happyOf(d) / 100;
function addHappy(d, v) { if (!S.happy || d == null || S.happy[d] == null) return; S.happy[d] = clamp(S.happy[d] + v, 0, 100); }
function reward(inc) {
  const base = inc.big ? BIG[inc.bi].rew : TYPES[inc.type].rew;
  const sk = !inc.big && inc.hero >= 0 ? skillPts(inc.hero, inc.type) : 1;
  return base * DISTRICTS[inc.d].mult * ptsMult() * happyMult(inc.d) * sk;
}
const unlockedDistricts = () => S.districts.filter(Boolean).length;
const distBoost  = () => Math.min(unlockedDistricts() - 1, 6);
const spawnEvery = () => 5 / (1 + 0.35 * R('funkturm')) / (1 + 0.3 * distBoost());
const maxIncidents = () => 3 + R('funkturm') + 2 * distBoost();
const incLife    = () => 40 * (S.gear.scanner ? 1.5 : 1);
const rankIndex  = () => { let k = 0; RANKS.forEach((r, j) => { if (S.rescued >= r[0]) k = j; }); return k; };
const rankName   = () => RANKS[rankIndex()][1];
// „Grundwert“: was ein typischer guter Notruf gerade bringt – Maßstab für Auftrags-, Erfolgs- und Boss-Belohnungen
// (zweitbeste freigeschaltete Notruf-Art; für die alten 7 Arten identisch mit Version 4.0)
function unitValue() {
  const rs = TYPES.map((T, k) => typeUnlocked(k) ? T.rew : 0).filter(Boolean).sort((a, b) => b - a);
  let m = 1; DISTRICTS.forEach((D, k) => { if (S.districts[k]) m = Math.max(m, D.mult); });
  return (rs[1] || rs[0] || TYPES[0].rew) * Math.sqrt(m) * ptsMult();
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
  let cand = freeTiles(dPref);
  if (!cand.length) return;
  // Einstieg: die ersten Notrufe nah an der Zentrale (kurze Flüge = schnelle erste Heldenpunkte)
  if (S.solved < 10 && S.era === 0) { const near = cand.filter(t => Math.hypot(t.gx - C, t.gy - C) < 4.6); if (near.length) cand = near; }
  const t = cand[Math.floor(Math.random() * cand.length)];
  // Notruf-Arten: Viertel-Notrufe (TYPES[k].d) nur in ihrem Viertel – dort aber häufig
  const types = TYPES.map((_, k) => k).filter(k => typeUnlocked(k) && (TYPES[k].d == null || TYPES[k].d === t.d));
  if (!types.length) return;
  const wn = types.reduce((a, k) => a + (TYPES[k].d == null ? 1 + k * 0.6 : 0), 0);   // Summe der normalen Arten
  const w = types.map(k => TYPES[k].d != null ? Math.max(4, wn) : 1 + k * 0.6), sum = w.reduce((a, b) => a + b, 0); // Viertel-Art ≈ 50 %
  let r = Math.random() * sum, type = types[0];
  for (let k = 0; k < types.length; k++) { r -= w[k]; if (r <= 0) { type = types[k]; break; } }
  const life = incLife();
  const inc = {gx: t.gx, gy: t.gy, d: t.d, type, life, maxLife: life, hero: -1, born: performance.now()};
  incidents.push(inc);
  Game.emit('spawn', {inc});
}
// Großeinsatz: braucht inc.need Helden gleichzeitig
const bigReady = () => ownedCount() >= 2 && S.solved >= 12;
function bigChoices() { return BIG.map((_, k) => k).filter(k => typeUnlocked(BIG[k].req) && BIG[k].need <= Math.max(2, ownedCount())); }
function spawnBig() {
  const ks = bigChoices(); if (!ks.length) return null;
  const all = freeTiles(); if (!all.length) return null;
  // neuere (stärkere) Arten bevorzugen, ältere bleiben möglich
  const w = ks.map((_, j) => 1 + j * 1.5), sum = w.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum, bi = ks[0];
  for (let j = 0; j < ks.length; j++) { r -= w[j]; if (r <= 0) { bi = ks[j]; break; } }
  const B = BIG[bi], dReq = TYPES[B.req].d;
  // Viertel-Großeinsätze nur in ihrem Viertel, sonst bevorzugt im wertvollsten Viertel
  let cand = dReq != null ? all.filter(t => t.d === dReq) : all.filter(t => TYPES[B.req].d == null);
  if (!cand.length) return null;
  const bestM = Math.max(...cand.map(t => DISTRICTS[t.d].mult)), pool = dReq == null && Math.random() < 0.6 ? cand.filter(t => DISTRICTS[t.d].mult === bestM) : cand;
  const t = pool[Math.floor(Math.random() * pool.length)];
  const need = Math.min(B.need, Math.max(2, ownedCount())), life = 70 * (S.gear.scanner ? 1.3 : 1);
  const inc = {gx: t.gx, gy: t.gy, d: t.d, type: B.req, big: true, bi, need, team: [], prog: 0,
    life, maxLife: life, hero: -1, born: performance.now()};
  incidents.push(inc);
  Game.emit('bigSpawn', {inc});
  return inc;
}
const needsHero = inc => inc.big ? inc.team.length < inc.need : inc.hero < 0;
// Freier Held – bevorzugt ein Spezialist für die Notruf-Art t (mit höchster Fertigkeit)
function freeHero(t) {
  let best = -1, bs = -1;
  for (let i = 0; i < HEROES.length; i++) {
    if (!S.heroes[i].own || rt[i].st !== 'idle') continue;
    const sc = t != null && isSpecial(i, t) ? 10 + skillLvl(i) : 0;
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}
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
  const i = freeHero(inc.big ? null : inc.type);
  if (i < 0) { if (manual) Game.emit('nohero', {full: ownedCount() >= capacity()}); return false; }
  if (inc.big) { inc.team.push(i); if (inc.hero < 0) inc.hero = i; } else inc.hero = i;
  const k = inc.big ? inc.team.length - 1 : 0, off = inc.big ? [[0, 0], [-0.35, 0.25], [0.3, -0.3]][k % 3] : [0, 0];
  sendHero(i, inc.gx + 0.5 + off[0], inc.gy + 0.5 + off[1], inc);
  if (S.tut === 0) S.tut = 1;
  Game.emit('dispatch', {inc, hero: i, manual});
  if (inc.big) Game.emit('bigJoin', {inc, hero: i, n: inc.team.length});
  return true;
}
// Anfeuern: Tipp auf die Blase eines arbeitenden Helden verkürzt die Restzeit
function cheer(inc) {
  if (!inc || inc.boss) return false;
  const f = 0.08 * (S.gear.drones ? 2 : 1);
  if (inc.big) {
    if (inc.team.length < inc.need || !inc.team.every(j => rt[j].st === 'work' && rt[j].inc === inc)) return false;
    inc.prog = Math.min(0.999, inc.prog + f * 0.6);
  } else {
    if (inc.hero < 0) return false;
    const h = rt[inc.hero]; if (h.st !== 'work' || h.inc !== inc) return false;
    h.t = Math.min(h.dur - 0.02, h.t + f * h.dur);
  }
  S.stats.cheers = (S.stats.cheers || 0) + 1;
  Game.emit('cheer', {inc, hero: inc.big ? inc.team[0] : inc.hero});
  return true;
}
// ==== Schurken-Bosse
const bossReady = () => ownedCount() >= 2 && S.solved >= 35;
const teamPower = () => S.heroes.reduce((a, h, i) => a + (h.own ? heroPower(i) : 0), 0);
function spawnBoss() {
  const ds = S.districts.map((u, k) => u ? k : -1).filter(k => k >= 0);
  const top = ds.slice().sort((a, b) => DISTRICTS[b].mult - DISTRICTS[a].mult)[0]; // wertvollstes Viertel
  let d = Math.random() < 0.6 ? top : ds[Math.floor(Math.random() * ds.length)];
  if (!tiles.some(row => row.some(t => t.d === d))) d = 0; // Viertel (noch) nicht auf der Karte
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
  earn(v); S.rescued += 20 * b.lvl; S.stats.boss++; S.bossLvl++; addHappy(b.d, HAPPY.boss);
  boss = null; bossT = 150 + Math.random() * 90;
  b.team.forEach(i => { if (rt[i].inc === b) goHome(i); });
  Game.emit('bossDefeated', {boss: b, value: v});
}
function bossEscape() {
  const b = boss; boss = null; bossT = 120 + Math.random() * 60; addHappy(b.d, HAPPY.bossEscaped);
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
  earn(v); S.rescued += B.ppl; S.solved++; S.stats.big++; addHappy(inc.d, HAPPY.big);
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
    const maxBig = unlockedDistricts() >= 4 ? 2 : 1;
    if (bigT <= 0) { if (incidents.filter(i => i.big).length < maxBig) spawnBig(); bigT = (60 + Math.random() * 50) / (1 + 0.1 * distBoost()); }
  }
  // Notrufe verfallen (Großeinsätze, solange das Team nicht vollständig ist)
  for (let k = incidents.length - 1; k >= 0; k--) {
    const inc = incidents[k];
    if (needsHero(inc)) {
      inc.life -= dt;
      if (inc.life <= 0) {
        incidents.splice(k, 1); missedT++;
        if (visual) addHappy(inc.d, inc.big ? HAPPY.bigFailed : HAPPY.missed);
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
        earn(v); S.rescued += TYPES[inc.type].ppl; S.solved++; S.stats.byType[inc.type] = (S.stats.byType[inc.type] || 0) + 1;
        addHappy(inc.d, HAPPY.solved);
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
function buySkill(i) {
  if (!S.heroes[i] || !S.heroes[i].own || !skillReady(i) || !pay(skillCost(i))) return;
  S.heroes[i].sk = skillLvl(i) + 1;
  Game.emit('buy', {kind: 'skill', hero: i, level: S.heroes[i].sk}); save();
}
function buyDistrict(k) {
  if (S.districts[k] || !pay(DISTRICTS[k].cost)) return;
  S.districts[k] = true;
  Game.emit('buy', {kind: 'district', district: k}); save();
}
