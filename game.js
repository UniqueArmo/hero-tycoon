/* Hero Tycoon – Heldenzentrale (v2: Stadt-Karte)
   Notrufe in der Stadt → Helden losschicken → Heldenpunkte ⭐ → Räume, Ausrüstung, Helden, Viertel. */
'use strict';

// ================================================================ Daten
const RECRUIT = [0, 40, 250, 1500, 8000, 40000, 2e5, 1e6, 5e6, 2.5e7];

const ROOMS = [
  {id:'quartier',   name:'Quartier',         icon:'🛏️', color:'#7c5cff', base:40,  g:3.2, max:10, eff:l => `${1 + l} Heldenplätze`},
  {id:'werkstatt',  name:'Werkstatt',        icon:'🔧', color:'#e0762f', base:60,  g:4.5, max:5,  eff:l => `Ausrüstung bis Stufe ${l}`},
  {id:'training',   name:'Trainingsraum',    icon:'🏋️', color:'#ff5a7a', base:80,  g:2.7, max:10, eff:l => `+${l * 25} % Einsatztempo`},
  {id:'leitstelle', name:'Leitstelle',       icon:'📡', color:'#1fb6c9', base:150, g:3.4, max:10, eff:l => l ? `Schickt alle ${fmtS(7 / l)} automatisch Helden` : 'Schickt Helden automatisch los'},
  {id:'hangar',     name:'Hangar',           icon:'🚀', color:'#3a7bd5', base:200, g:2.8, max:10, eff:l => `+${l * 20} % Fluggeschwindigkeit`},
  {id:'funkturm',   name:'Funkturm',         icon:'📻', color:'#2ecc71', base:250, g:3.0, max:10, eff:l => `+${l * 35} % mehr Notrufe`},
  {id:'labor',      name:'Labor',            icon:'🧪', color:'#d4af37', base:400, g:3.0, max:10, eff:l => `+${l * 30} % Heldenpunkte`},
];
const TYPES = [
  {name:'Katze im Baum',        icon:'🐱', rew:3,    work:2,  ppl:1},
  {name:'Verkehrsunfall',       icon:'🚗', rew:8,    work:3,  ppl:2},
  {name:'Einbruch',             icon:'🦹', rew:20,   work:4,  ppl:3},
  {name:'Hausbrand',            icon:'🔥', rew:55,   work:6,  ppl:5},
  {name:'Überflutung',          icon:'🌊', rew:160,  work:8,  ppl:8},
  {name:'Schurkenangriff',      icon:'👾', rew:500,  work:10, ppl:15},
  {name:'Meteoriteneinschlag',  icon:'☄️', rew:1800, work:14, ppl:40},
];
const GEAR = [
  {id:'aid',    name:'Erste-Hilfe-Koffer',  icon:'🩹', cost:30,    ws:1, type:1},
  {id:'rope',   name:'Fesselseil',          icon:'🪢', cost:180,   ws:1, type:2},
  {id:'suit',   name:'Löschanzug',          icon:'🧯', cost:900,   ws:2, type:3},
  {id:'jet',    name:'Jetpacks',            icon:'🎒', cost:2500,  ws:2, desc:'Alle Helden fliegen 50 % schneller'},
  {id:'boat',   name:'Rettungsboot',        icon:'🛟', cost:5000,  ws:3, type:4},
  {id:'radio',  name:'Funkhelme',           icon:'🎧', cost:15000, ws:3, desc:'+50 % Heldenpunkte'},
  {id:'shield', name:'Energieschild',       icon:'💠', cost:30000, ws:4, type:5},
  {id:'grav',   name:'Gravitationsstrahler',icon:'🌀', cost:2e5,   ws:5, type:6},
];
const DISTRICTS = [
  {name:'Altstadt',        cost:0,   mult:1,  wall:'#f3dcc0', wall2:'#e2bf9a', roof:'#d9634c'},
  {name:'Hafen',           cost:2e3, mult:2,  wall:'#b8cad6', wall2:'#93aabb', roof:'#4f7a99'},
  {name:'Industriegebiet', cost:2e4, mult:4,  wall:'#c9c1b4', wall2:'#a79e90', roof:'#7d756b'},
  {name:'Villenviertel',   cost:2e5, mult:8,  wall:'#fff7ea', wall2:'#e9dcc6', roof:'#3f6fb5'},
  {name:'Hochhausviertel', cost:2e6, mult:16, wall:'#b6d3f0', wall2:'#86aed6', roof:'#e8f0f9'},
];
const RANKS = [[0,'Nachbarschaftshelfer'],[50,'Stadtretter'],[500,'Heldenteam'],[5000,'Legenden der Stadt'],[50000,'Beschützer der Welt']];
const SAVE_KEY = 'herotycoon_v2';

// ================================================================ Zustand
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

// ================================================================ Werte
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

// ================================================================ Zahlen
const UNITS = ['', 'Tsd', 'Mio', 'Mrd', 'Bio', 'Brd', 'Trio'];
function fmt(n) {
  if (n < 1000) return Math.floor(n).toLocaleString('de-DE');
  if (n < 1e5) return Math.floor(n).toLocaleString('de-DE');
  const e = Math.min(Math.floor(Math.log10(n) / 3), UNITS.length - 1), v = n / Math.pow(10, 3 * e);
  return v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0).replace('.', ',') + ' ' + UNITS[e];
}
function fmtS(s) { return s < 10 ? s.toFixed(1).replace('.', ',') + ' s' : Math.round(s) + ' s'; }

// ================================================================ Karte erzeugen
const N = 23, C = 11, TW = 64, TH = 32;
const iso = (gx, gy) => ({x: (gx - gy) * TW / 2, y: (gx + gy) * TH / 2});
const tiles = [];      // [gy][gx]
const objects = [];    // statische Objekte zum Zeichnen
const HQ_SLOTS = [[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1]]; // 7 Räume; Turm hinten (-1,-1), Landeplatz vorn (1,1)
function districtOf(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return 0;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 4;
}
function rand(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mod = (a, n) => ((a % n) + n) % n;
function buildMap() {
  const rnd = rand(42);
  for (let gy = 0; gy < N; gy++) {
    tiles[gy] = [];
    for (let gx = 0; gx < N; gx++) {
      const dx = gx - C, dy = gy - C, d = districtOf(dx, dy);
      const t = {gx, gy, d, kind: 'grass'};
      const edge = Math.max(Math.abs(dx), Math.abs(dy)) === C;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) t.kind = 'hq';
      else if (d === 1 && dx >= 9) t.kind = 'water';
      else if (edge) t.kind = 'park';
      else if (mod(dx, 4) === 2 || mod(dy, 4) === 2) t.kind = 'road';
      else if (rnd() < (d === 3 ? 0.9 : 0.8)) t.kind = 'bld';
      else t.kind = 'park';
      if (t.kind === 'bld') {
        const r = rnd();
        t.h = [18 + r * 18, 16 + r * 8, 18 + r * 12, 13 + r * 5, 48 + r * 70][d];
        t.inset = [7, 4, 5, 13, 9][d];
        t.var = rnd();
      }
      if (t.kind === 'park') t.trees = [[0.3 + rnd() * 0.15, 0.3 + rnd() * 0.15], [0.62 + rnd() * 0.1, 0.55 + rnd() * 0.15]].slice(0, rnd() < 0.5 ? 1 : 2);
      tiles[gy][gx] = t;
      if (t.kind === 'bld' || t.kind === 'park') objects.push(t);
    }
  }
  objects.push({gx: C - 1, gy: C - 1, kind: 'hqmain'});
  HQ_SLOTS.forEach((s, k) => objects.push({gx: C + s[0], gy: C + s[1], kind: 'room', room: k}));
  objects.push({gx: C + 1, gy: C + 1, kind: 'pad'});
  objects.sort((a, b) => (a.gx + a.gy) - (b.gx + b.gy) || a.gx - b.gx);
}

// Autos auf den Straßen
const cars = [];
function spawnCars() {
  const rnd = rand(7), cols = ['#ff5d6c', '#ffd23f', '#3a7bd5', '#ffffff', '#2ecc71', '#9b5cff'];
  for (let k = 0; k < 26; k++) {
    const axis = rnd() < 0.5 ? 'x' : 'y', line = C + 2 + 4 * (Math.floor(rnd() * 5) - 2) + (rnd() < 0.5 ? 0 : -4);
    cars.push({axis, line, pos: rnd() * N, v: (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 0.8), c: cols[Math.floor(rnd() * cols.length)]});
  }
}

// ================================================================ Laufzeit (Helden & Notrufe)
const HQ_POS = {x: C - 0.5, y: C - 0.5};
let rt = HEROES.map(() => ({st: 'idle', x: HQ_POS.x, y: HQ_POS.y, fx: 0, fy: 0, tx: 0, ty: 0, t: 0, dur: 0, inc: null}));
let incidents = [], spawnT = 2, autoT = 0, missedT = 0;
const pops = [], parts = [];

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
  incidents.push({gx: t.gx, gy: t.gy, d: t.d, type, life: 40, maxLife: 40, hero: -1, born: performance.now()});
}
function freeHero() { for (let i = 0; i < HEROES.length; i++) if (S.heroes[i].own && rt[i].st === 'idle') return i; return -1; }
function dispatch(inc, manual) {
  if (inc.hero >= 0) return false;
  const i = freeHero();
  if (i < 0) { if (manual) toast(ownedCount() < capacity() ? '🦸 Alle im Einsatz – rekrutiere neue Helden!' : '🛏️ Alle im Einsatz – baue das Quartier aus!'); return false; }
  const h = rt[i];
  inc.hero = i;
  Object.assign(h, {st: 'out', fx: HQ_POS.x, fy: HQ_POS.y, tx: inc.gx + 0.5, ty: inc.gy + 0.5, t: 0, inc});
  h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
  if (S.tut === 0) S.tut = 1;
  return true;
}
function tick(dt, visual) {
  // Notrufe erzeugen
  spawnT -= dt;
  while (spawnT <= 0) { spawnIncident(); spawnT += spawnEvery() * (0.6 + Math.random() * 0.8); }
  // Notrufe verfallen
  for (let k = incidents.length - 1; k >= 0; k--) {
    const inc = incidents[k];
    if (inc.hero < 0) { inc.life -= dt; if (inc.life <= 0) { incidents.splice(k, 1); missedT++; } }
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
      }
    } else if (h.st === 'work' && h.t >= h.dur) {
      const inc = h.inc, v = reward(inc);
      S.pts += v; S.total += v; S.rescued += TYPES[inc.type].ppl; S.solved++;
      incidents = incidents.filter(x => x !== inc);
      if (visual) { const p = iso(inc.gx + 0.5, inc.gy + 0.5); pops.push({wx: p.x, wy: p.y - 40, text: '+' + fmt(v) + ' ⭐', t: 1.3}); burstAt(p.x, p.y - 30, HEROES[i].c1, 14); }
      Object.assign(h, {st: 'back', fx: h.x, fy: h.y, tx: HQ_POS.x, ty: HQ_POS.y, t: 0, inc: null});
      h.dur = Math.hypot(h.tx - h.fx, h.ty - h.fy) / flySpeed(i) + 0.3;
      if (S.tut === 1) S.tut = 2;
    }
  });
}
function burstAt(x, y, c, n) {
  for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 90;
    parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 50, t: 0.6 + Math.random() * 0.4, c}); }
}

// ================================================================ Kamera & Zeichnen
const cvs = document.getElementById('map'), ctx = cvs.getContext('2d');
let W = 0, H = 0, dpr = 1, zoom = 1, cam = {x: 0, y: 0}, time = 0;
const bubbles = []; // Trefferflächen für Notrufe (Bildschirm)
let hqScreen = null, lockLabels = [];

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
  if (!resize.done) { const c = iso(C + 0.5, C + 0.5); cam = {x: c.x, y: c.y}; zoom = clamp(W / 620, 0.5, 1.6); resize.done = true; }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function clampCam() {
  const minX = -N * TW / 2, maxX = N * TW / 2, maxY = N * TH;
  cam.x = clamp(cam.x, minX + 100, maxX - 100); cam.y = clamp(cam.y, 80, maxY - 60);
}
const toScreen = (wx, wy) => ({x: (wx - cam.x) * zoom + W / 2, y: (wy - cam.y) * zoom + H / 2});

const colCache = {};
function col(c, locked) {
  if (!locked) return c;
  const k = c + 'L'; if (colCache[k]) return colCache[k];
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255, grey = (r + g + b) / 3;
  const mix = (v) => Math.round((v * 0.25 + grey * 0.25 + 95 * 0.5));
  return colCache[k] = `rgb(${mix(r)},${mix(g)},${mix(b) + 15})`;
}
function diamond(gx, gy, inset, lift) {
  const a = iso(gx, gy), b = iso(gx + 1, gy), c2 = iso(gx + 1, gy + 1), d = iso(gx, gy + 1);
  const cx = (a.x + c2.x) / 2, cy = (a.y + c2.y) / 2, f = 1 - inset / (TW / 2);
  const p = q => ({x: cx + (q.x - cx) * f, y: cy + (q.y - cy) * f - (lift || 0)});
  return [p(a), p(b), p(c2), p(d)];
}
function poly(pts, fill) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
function box(gx, gy, inset, h, left, right, top) {
  const g = diamond(gx, gy, inset, 0), t = diamond(gx, gy, inset, h);
  poly([g[3], g[2], t[2], t[3]], left);
  poly([g[2], g[1], t[1], t[2]], right);
  poly(t, top);
  return t;
}
function windows(gx, gy, inset, h, color, step) {
  const g = diamond(gx, gy, inset, 0);
  ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.setLineDash([4, 4]);
  for (let y = 7; y < h - 4; y += step) {
    ctx.beginPath();
    ctx.moveTo(g[3].x + (g[2].x - g[3].x) * 0.15, g[3].y + (g[2].y - g[3].y) * 0.15 - y);
    ctx.lineTo(g[3].x + (g[2].x - g[3].x) * 0.85, g[3].y + (g[2].y - g[3].y) * 0.85 - y);
    ctx.moveTo(g[2].x + (g[1].x - g[2].x) * 0.15, g[2].y + (g[1].y - g[2].y) * 0.15 - y);
    ctx.lineTo(g[2].x + (g[1].x - g[2].x) * 0.85, g[2].y + (g[1].y - g[2].y) * 0.85 - y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
function tree(wx, wy, locked, s) {
  ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(wx, wy, 8 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col('#7a5232', locked); ctx.fillRect(wx - 1.5, wy - 10 * s, 3, 10 * s);
  ctx.fillStyle = col('#3f9b4a', locked); ctx.beginPath(); ctx.arc(wx, wy - 15 * s, 8 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col('#5cbf5e', locked); ctx.beginPath(); ctx.arc(wx - 2.5 * s, wy - 17 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
}

function draw(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#9ed9f0'); bg.addColorStop(1, '#bfe8d0');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (W / 2 - cam.x * zoom), dpr * (H / 2 - cam.y * zoom));

  // Boden
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const t = tiles[gy][gx], L = !S.districts[t.d], d = diamond(gx, gy, 0, 0);
    let c = '#8fd07a';
    if (t.kind === 'road') c = '#5d6472';
    else if (t.kind === 'water') c = '#4fb3e8';
    else if (t.kind === 'hq') c = '#c9cfe6';
    else if (t.d === 3) c = '#9ddb84';
    else if (t.d === 2) c = '#b4c59a';
    poly(d, col(c, L));
    if (t.kind === 'water') {
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; const p = iso(gx + 0.5, gy + 0.5), o = Math.sin(time * 2 + gx + gy) * 4;
      ctx.beginPath(); ctx.moveTo(p.x - 10 + o, p.y); ctx.lineTo(p.x + 2 + o, p.y); ctx.stroke();
    }
    if (t.kind === 'road') {
      const p = iso(gx + 0.5, gy + 0.5), dx = gx - C, dy = gy - C;
      ctx.strokeStyle = col('#e8e8e8', L); ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
      ctx.beginPath();
      if (mod(dx, 4) === 2 && mod(dy, 4) !== 2) { ctx.moveTo(p.x - 12, p.y - 6); ctx.lineTo(p.x + 12, p.y + 6); }
      else if (mod(dy, 4) === 2 && mod(dx, 4) !== 2) { ctx.moveTo(p.x + 12, p.y - 6); ctx.lineTo(p.x - 12, p.y + 6); }
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // Autos
  cars.forEach(c => {
    c.pos += c.v * dt;
    if (c.pos < 0) c.pos += N; if (c.pos > N) c.pos -= N;
    const gx = c.axis === 'x' ? c.pos : c.line + 0.5 + (c.v > 0 ? 0.18 : -0.18), gy = c.axis === 'x' ? c.line + 0.5 + (c.v > 0 ? -0.18 : 0.18) : c.pos;
    const t = tiles[Math.floor(gy)] && tiles[Math.floor(gy)][Math.floor(gx)];
    if (!t || t.kind !== 'road') return;
    const p = iso(gx, gy), L = !S.districts[t.d];
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col(c.c, L); ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 5.5, 3.2, c.axis === 'x' ? 0.46 : -0.46, 0, Math.PI * 2); ctx.fill();
  });

  // Objekte (Gebäude, Bäume, Zentrale)
  objects.forEach(o => {
    const t = tiles[o.gy][o.gx], L = !S.districts[t.d];
    if (o.kind === 'park') { o.trees.forEach(tr => { const p = iso(o.gx + tr[0], o.gy + tr[1]); tree(p.x, p.y, L, 1); }); return; }
    if (o.kind === 'bld') drawBuilding(o, L);
    else if (o.kind === 'hqmain') drawHQMain();
    else if (o.kind === 'room') drawRoom(o);
    else if (o.kind === 'pad') { const d = diamond(o.gx, o.gy, 8, 1); poly(d, '#4b5170'); const p = iso(o.gx + 0.5, o.gy + 0.5);
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y - 1, 12, 6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.font = '900 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('H', p.x, p.y + 2); }
  });

  // Gesperrte Viertel: Schleier
  ctx.fillStyle = 'rgba(40,46,80,.18)';
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) if (!S.districts[tiles[gy][gx].d]) poly(diamond(gx, gy, 0, 0), 'rgba(40,46,80,.16)');

  // Helden (fliegend)
  rt.forEach((h, i) => {
    if (!S.heroes[i].own || h.st === 'idle') return;
    const g = iso(h.x, h.y), alt = h.st === 'work' ? 46 + Math.sin(time * 3 + i) * 3 : 38 + Math.sin(time * 6 + i) * 2;
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, 7, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    heroSprite(g.x, g.y - alt, i, h);
  });

  // Partikel
  for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.t -= dt; if (p.t <= 0) { parts.splice(k, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;

  // ---- Bildschirm-Ebene: Notrufe, Schilder, Zahlen
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bubbles.length = 0; lockLabels = [];
  const hq = iso(C + 0.5, C + 0.5); hqScreen = toScreen(hq.x, hq.y - 20);
  incidents.forEach(inc => {
    const t = tiles[inc.gy][inc.gx], p = iso(inc.gx + 0.5, inc.gy + 0.5);
    const s = toScreen(p.x, p.y - (t.h || 20) - 14);
    const bob = inc.hero < 0 ? Math.sin(time * 5 + inc.gx) * 3 : 0, r = 17;
    const x = s.x, y = s.y - r + bob;
    // Rauch/Warnung am Gebäude
    ctx.fillStyle = 'rgba(255,93,108,.25)'; ctx.beginPath(); ctx.ellipse(toScreen(p.x, p.y).x, toScreen(p.x, p.y).y, 26 * zoom, 13 * zoom, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x, y + 2, r + 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = inc.hero >= 0 ? '#ffffff' : (inc.life < 10 && Math.sin(time * 12) > 0 ? '#ffd0d4' : '#ffffff');
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 6, y + r - 3); ctx.lineTo(x, y + r + 7); ctx.lineTo(x + 6, y + r - 3); ctx.fill();
    // Ring: verbleibende Zeit bzw. Fortschritt
    let frac, rc;
    if (inc.hero >= 0) { const h = rt[inc.hero]; frac = h.st === 'work' ? h.t / h.dur : 0; rc = HEROES[inc.hero].c2; }
    else { frac = inc.life / inc.maxLife; rc = inc.life < 10 ? '#ff5d6c' : '#ffb02e'; }
    ctx.strokeStyle = rc; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, r - 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(TYPES[inc.type].icon, x, y + 1);
    if (inc.hero < 0) bubbles.push({x, y, r: r + 8, inc});
  });
  // Tutorial-Hinweis
  if (S.tut === 0 && incidents.length) {
    const b = bubbles[0];
    if (b) { ctx.font = '26px sans-serif'; ctx.fillText('👆', b.x + 10, b.y + 32 + Math.sin(time * 6) * 4);
      label(b.x, b.y - 34, 'Tippe auf den Notruf!', '#7c5cff'); }
  }
  // Viertel-Schilder
  DISTRICTS.forEach((D, k) => {
    if (S.districts[k]) return;
    const c = [[C, C], [C + 8, C], [C, C + 8], [C - 8, C], [C, C - 8]][k], p = iso(c[0] + 0.5, c[1] + 0.5), s = toScreen(p.x, p.y - 30);
    const w = label(s.x, s.y, `🔒 ${D.name} · ${fmt(D.cost)} ⭐`, S.pts >= D.cost ? '#159a66' : 'rgba(12,17,40,.85)');
    lockLabels.push({x: s.x, y: s.y, w, k});
  });
  // Zahlen
  ctx.font = '900 15px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center';
  for (let k = pops.length - 1; k >= 0; k--) { const p = pops[k]; p.t -= dt; if (p.t <= 0) { pops.splice(k, 1); continue; }
    p.wy -= 30 * dt; const s = toScreen(p.wx, p.wy); ctx.globalAlpha = Math.min(1, p.t * 1.5);
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.strokeText(p.text, s.x, s.y); ctx.fillStyle = '#ffd23f'; ctx.fillText(p.text, s.x, s.y); }
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
}
function label(x, y, text, bg) {
  ctx.font = '800 12px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 12, w, 24, 12) : ctx.rect(x - w / 2, y - 12, w, 24); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y + 1);
  return w;
}
function drawBuilding(o, L) {
  const D = DISTRICTS[o.d], v = o.var;
  if (o.d === 3) { // Villa mit Garten + Pool
    poly(diamond(o.gx, o.gy, 3, 0), col('#a8e08f', L));
    if (v > 0.5) { const p = diamond(o.gx, o.gy, 3, 0); poly([p[1], {x: (p[1].x + p[2].x) / 2, y: (p[1].y + p[2].y) / 2}, {x: (p[0].x + p[2].x) / 2 + 4, y: (p[0].y + p[2].y) / 2}, {x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2}], col('#5bc8f0', L)); }
  }
  const t = box(o.gx, o.gy, o.inset, o.h, col(D.wall, L), col(D.wall2, L), col(D.roof, L));
  if (o.d === 4) windows(o.gx, o.gy, o.inset, o.h, col('#e8f4ff', L), 7);
  else windows(o.gx, o.gy, o.inset, o.h, col(o.d === 0 ? '#7d5a44' : '#5a6b7d', L) + (L ? '' : ''), o.d === 1 ? 100 : 9);
  if (o.d === 0 && v > 0.4) { // Dachgarten / Schornstein
    const c = {x: (t[0].x + t[2].x) / 2, y: (t[0].y + t[2].y) / 2};
    ctx.fillStyle = col('#8a3d30', L); ctx.fillRect(c.x + 4, c.y - 10, 5, 9);
  }
  if (o.d === 2 && v > 0.35) { // Schornstein + Rauch
    const c = {x: (t[0].x + t[2].x) / 2 + 6, y: (t[0].y + t[2].y) / 2};
    ctx.fillStyle = col('#6b625a', L); ctx.fillRect(c.x - 3, c.y - 22, 6, 22);
    if (!L) for (let k = 0; k < 3; k++) { const ph = (time * 0.5 + k / 3 + v) % 1; ctx.fillStyle = `rgba(230,230,230,${0.5 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(c.x + ph * 10, c.y - 26 - ph * 22, 4 + ph * 6, 0, Math.PI * 2); ctx.fill(); }
  }
  if (o.d === 1 && v > 0.7) { // Kran
    const c = {x: (t[0].x + t[2].x) / 2, y: (t[0].y + t[2].y) / 2};
    ctx.strokeStyle = col('#ffb02e', L); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, c.y - 30); ctx.lineTo(c.x + 22, c.y - 30); ctx.stroke();
  }
}
function drawHQMain() {
  const lvl = Object.values(S.rooms).reduce((a, b) => a + b, 0);
  const h = 46 + Math.min(lvl, 40) * 1.2;
  const t = box(C - 1, C - 1, 6, h, '#4b5bb3', '#36438f', '#6a7bd6');
  windows(C - 1, C - 1, 6, h, 'rgba(160,240,255,.7)', 8);
  const c = {x: (t[0].x + t[2].x) / 2, y: (t[0].y + t[2].y) / 2};
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 13, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a1d44'; ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', c.x, c.y + 0.5);
  ctx.strokeStyle = '#cfd6ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(c.x + 14, c.y - 2); ctx.lineTo(c.x + 14, c.y - 22); ctx.stroke();
  ctx.fillStyle = Math.sin(time * 4) > 0 ? '#ff4d6d' : '#5a1020'; ctx.beginPath(); ctx.arc(c.x + 14, c.y - 23, 2.4, 0, Math.PI * 2); ctx.fill();
  const idle = rt.filter((r, i) => S.heroes[i].own && r.st === 'idle').length;
  if (idle) { ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(c.x - 16, c.y - 14, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#062'; ctx.font = '900 9px sans-serif'; ctx.fillText(idle, c.x - 16, c.y - 13.5); }
  ctx.textBaseline = 'alphabetic';
}
function drawRoom(o) {
  const R0 = ROOMS[o.room], l = S.rooms[R0.id];
  if (!l) {
    poly(diamond(o.gx, o.gy, 6, 0), '#b8a58a');
    const p = iso(o.gx + 0.5, o.gy + 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); poly(diamond(o.gx, o.gy, 9, 0), 'rgba(0,0,0,0)');
    ctx.beginPath(); const d = diamond(o.gx, o.gy, 9, 0); ctx.moveTo(d[0].x, d[0].y); d.forEach(q => ctx.lineTo(q.x, q.y)); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#fff'; ctx.font = '900 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', p.x, p.y); ctx.textBaseline = 'alphabetic';
    return;
  }
  const h = 12 + l * 3;
  const t = box(o.gx, o.gy, 7, h, shade(R0.color, -0.05), shade(R0.color, -0.3), shade(R0.color, 0.25));
  const c = {x: (t[0].x + t[2].x) / 2, y: (t[0].y + t[2].y) / 2};
  ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(R0.icon, c.x, c.y - 3); ctx.textBaseline = 'alphabetic';
}
function heroSprite(x, y, i, h) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1.5, 1.5); x = 0; y = 0;
  const H0 = HEROES[i], dir = h.tx >= h.fx ? 1 : -1;
  const g = ctx.createRadialGradient(x, y, 0, x, y, 16); g.addColorStop(0, H0.c2 + 'aa'); g.addColorStop(1, H0.c2 + '00');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fill();
  // Umhang
  ctx.fillStyle = shade(H0.c2, -0.2); ctx.beginPath(); ctx.moveTo(x - 3 * dir, y - 4); ctx.quadraticCurveTo(x - 14 * dir, y - 2 + Math.sin(time * 14) * 2, x - 13 * dir, y + 6); ctx.lineTo(x, y + 4); ctx.fill();
  // Körper
  ctx.fillStyle = H0.c1; ctx.beginPath(); ctx.ellipse(x, y + 2, 5, 6.5, dir * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = H0.skin; ctx.beginPath(); ctx.arc(x + 2 * dir, y - 6, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = H0.hc; ctx.beginPath(); ctx.arc(x + 2 * dir, y - 7.5, 4, Math.PI, 0); ctx.fill();
  if (H0.mask) { ctx.fillStyle = H0.mask; ctx.fillRect(x + 2 * dir - 3.5, y - 7, 7, 2); }
  ctx.restore();
}

// ================================================================ UI
const $ = id => document.getElementById(id);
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

// ================================================================ Kaufen
function pay(c) { if (S.pts < c) { toast('⭐ Nicht genug Heldenpunkte'); return false; } S.pts -= c; return true; }
function buyRoom(r) {
  if (S.rooms[r.id] >= r.max || !pay(roomCost(r))) return;
  S.rooms[r.id]++;
  const slot = HQ_SLOTS[ROOMS.indexOf(r)], p = iso(C + slot[0] + 0.5, C + slot[1] + 0.5);
  burstAt(p.x, p.y - 20, r.color, 26);
  toast(`${r.icon} ${r.name} ${S.rooms[r.id] === 1 ? 'gebaut' : 'auf Stufe ' + S.rooms[r.id]}!`);
  render(); save();
}
function recruit(i) {
  if (ownedCount() >= capacity()) { toast('🛏️ Kein Platz – baue zuerst das Quartier aus'); return; }
  if (!pay(RECRUIT[i])) return;
  S.heroes[i].own = true;
  toast(`🦸 ${HEROES[i].name} ist dem Team beigetreten!`);
  const p = iso(HQ_POS.x, HQ_POS.y); burstAt(p.x, p.y - 60, HEROES[i].c1, 30);
  render(); save();
}
function train(i) { if (S.heroes[i].lvl >= 20 || !pay(trainCost(i))) return; S.heroes[i].lvl++; render(); save(); }
function buyGear(g) {
  if (S.gear[g.id] || R('werkstatt') < g.ws || !pay(g.cost)) return;
  S.gear[g.id] = true;
  toast(g.type ? `${g.icon} Neue Notrufe: ${TYPES[g.type].icon} ${TYPES[g.type].name}` : `${g.icon} ${g.name} ausgerüstet!`);
  render(); save();
}
function buyDistrict(k) {
  if (S.districts[k] || !pay(DISTRICTS[k].cost)) return;
  S.districts[k] = true;
  toast(`🏙️ ${DISTRICTS[k].name} steht jetzt unter deinem Schutz!`);
  render(); save();
}

// ================================================================ Eingabe (Ziehen, Zoomen, Tippen)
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

// ================================================================ Start
function catchUp(sec) {
  sec = Math.min(sec, 8 * 3600);
  if (sec < 2) return 0;
  const before = S.pts;
  const step = sec > 600 ? 1 : 0.25;
  for (let t = 0; t < sec; t += step) tick(step, false);
  return S.pts - before;
}
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  time += dt;
  tick(dt, true);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  draw(dt);
  updateUI(false);
  requestAnimationFrame(frame);
}

load();
buildMap(); spawnCars(); resize();
if (R('leitstelle') > 0) {
  const away = (Date.now() - S.last) / 1000;
  if (away > 60) {
    const got = catchUp(away);
    if (got > 0) setTimeout(() => { modal(`<h3>Willkommen zurück! 🦸</h3><p>Deine Leitstelle hat die Helden weiter losgeschickt.<br>Verdient: <b style="color:#ffcf4a;font-size:20px">${fmt(got)} ⭐</b></p><div class="btnrow"><button class="primary" id="mOk">Super!</button></div>`); $('mOk').onclick = closeModal; }, 300);
    rt.forEach(h => { h.st = 'idle'; h.x = HQ_POS.x; h.y = HQ_POS.y; h.inc = null; }); incidents = [];
  }
}
spawnIncident();
setInterval(save, 5000);
requestAnimationFrame(frame);
