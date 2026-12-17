'use strict';
/* map.js – Stadtkarte erzeugen (Stadt-Grafik-Agent)
   Erzeugt das Raster (tiles), die statischen Objekte (objects) und die Bauteile jedes Gebäudes.
   Gezeichnet wird alles in render.js. Koordinaten der Bauteile sind Raster-Koordinaten (Kommazahlen),
   Höhen in Pixeln über dem Boden. */
// ==== Karte erzeugen
const N = 23, C = 11, TW = 64, TH = 32;
const iso = (gx, gy) => ({x: (gx - gy) * TW / 2, y: (gx + gy) * TH / 2});
const tiles = [];      // [gy][gx]  – t.h = Gebäudehöhe in Pixeln (für Notruf-Blasen)
const objects = [];    // statische Objekte zum Zeichnen (nach Tiefe sortiert)
const HQ_SLOTS = [[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1]]; // 7 Räume; Turm hinten (-1,-1), Landeplatz vorn (1,1)
const smokers = [];    // Schornsteine mit Rauch {x, y, z, d}
const beacons = [];    // blinkende Lichter (Antennen) {x, y, z, d, ph}
const fountains = [];  // Springbrunnen {x, y, d}
function districtOf(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return 0;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 4;
}
function rand(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mod = (a, n) => ((a % n) + n) % n;
const isRoadCol = dx => mod(dx, 4) === 2, isRoadRow = dy => mod(dy, 4) === 2;

// Farbpaletten der Viertel
const CPAL = {
  oldWall: ['#f7e6cc', '#f5cdb4', '#faefc4', '#dcefd9', '#f4d6dc', '#e9dbf3', '#d3e6f4', '#fbe0c2'],
  oldRoof: ['#d9634c', '#c4553f', '#b9684b', '#a5574a', '#d4744f'],
  brick: ['#c9715a', '#b9624d', '#d08466'],
  cont: ['#e8573f', '#2f84c9', '#f3b43a', '#39a97c', '#8e5fd8', '#eef0f2', '#e2568f', '#f07c2a'],
  whRoof: ['#5d88a8', '#c8704f', '#6f9a74', '#8b97a8', '#4f9fa8'],
  villaWall: ['#fffaf0', '#fdf1e3', '#eef6ff', '#fff3f3', '#f3fbef'],
  villaRoof: ['#3f6fb5', '#5a6372', '#c9694e', '#4d8f86', '#7b5aa6'],
  glass: [['#9fd0f2', '#5e9fd6'], ['#a9e6e2', '#4fb3b0'], ['#cfd9ea', '#8b9fc2'], ['#b9c8f5', '#6f86d6'], ['#d6ecf7', '#7cb4d8']],
  car: ['#ff6b6b', '#ffd23f', '#3a7bd5', '#ffffff', '#2ecc71', '#9b5cff', '#ff9f43', '#5f6b7a', '#e84393'],
  shirt: ['#ff6b6b', '#3a7bd5', '#ffd23f', '#2ecc71', '#9b5cff', '#ff9f43', '#ffffff', '#1fb6c9', '#e84393'],
};
const cpick = (r, a) => a[Math.floor(r() * a.length)];

function buildMap() {
  const rnd = rand(42);
  tiles.length = 0; objects.length = 0; smokers.length = 0; beacons.length = 0; fountains.length = 0;
  // 1. Flächenarten
  for (let gy = 0; gy < N; gy++) {
    tiles[gy] = [];
    for (let gx = 0; gx < N; gx++) {
      const dx = gx - C, dy = gy - C, d = districtOf(dx, dy);
      const t = {gx, gy, d, kind: 'grass'};
      const edge = Math.max(Math.abs(dx), Math.abs(dy)) === C;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) t.kind = 'hq';
      else if (d === 1 && dx >= 9) t.kind = 'water';
      else if (edge) t.kind = 'park';
      else if (isRoadCol(dx) || isRoadRow(dy)) t.kind = 'road';
      else if ((dx === -4 || dx === -3) && dy === 4) t.kind = 'plaza';
      else if (rnd() < [0.84, 0.9, 0.86, 0.9, 0.86][d]) t.kind = 'bld';
      else t.kind = 'park';
      t.edge = edge;
      tiles[gy][gx] = t;
    }
  }
  const T = (gx, gy) => (tiles[gy] && tiles[gy][gx]) || null;
  const isRoad = (gx, gy) => { const t = T(gx, gy); return !!t && t.kind === 'road'; };
  // 2. Straßen: Richtung, Bürgersteige, Zebrastreifen, Laternen
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const t = tiles[gy][gx]; if (t.kind !== 'road') continue;
    t.rc = isRoadCol(gx - C); t.rr = isRoadRow(gy - C);
    // Bürgersteig an Kanten zu Nicht-Straße: [-gx, +gx, -gy, +gy]
    t.sw = [!isRoad(gx - 1, gy), !isRoad(gx + 1, gy), !isRoad(gx, gy - 1), !isRoad(gx, gy + 1)];
    const inter = t.rc && t.rr;
    t.inter = inter;
    if (!inter) {
      // Zebrastreifen auf der Seite, die an eine Kreuzung grenzt
      t.zebra = [];
      if (t.rc) { if (isRoad(gx, gy - 1) && isRoadRow(gy - 1 - C)) t.zebra.push('-y'); if (T(gx, gy + 1) && isRoad(gx, gy + 1) && isRoadRow(gy + 1 - C)) t.zebra.push('+y'); }
      if (t.rr) { if (isRoad(gx - 1, gy) && isRoadCol(gx - 1 - C)) t.zebra.push('-x'); if (isRoad(gx + 1, gy) && isRoadCol(gx + 1 - C)) t.zebra.push('+x'); }
      // Laternen in Blockmitte
      if (t.rc && mod(gy - C, 4) === 0) {
        if (t.sw[0]) objects.push({kind: 'lamp', x: gx + 0.09, y: gy + 0.5, d: t.d, gx, gy});
        if (t.sw[1]) objects.push({kind: 'lamp', x: gx + 0.91, y: gy + 0.5, d: t.d, gx, gy});
      }
      if (t.rr && mod(gx - C, 4) === 0) {
        if (t.sw[2]) objects.push({kind: 'lamp', x: gx + 0.5, y: gy + 0.09, d: t.d, gx, gy});
        if (t.sw[3]) objects.push({kind: 'lamp', x: gx + 0.5, y: gy + 0.91, d: t.d, gx, gy});
      }
    }
  }
  // 3. Inhalte der Grundstücke
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const t = tiles[gy][gx];
    t.parts = []; t.ground = [];
    t.var = rnd();
    if (t.kind === 'bld') genBuilding(t, rnd);
    else if (t.kind === 'park') genPark(t, rnd);
    else if (t.kind === 'plaza') genPlaza(t, rnd);
    else if (t.kind === 'water') genWater(t, rnd);
    if (t.kind === 'bld' || t.kind === 'park' || t.kind === 'plaza') {
      t.parts.sort((a, b) => a.k - b.k);
      if (t.parts.length) objects.push({kind: 'tile', t, gx, gy, d: t.d});
    }
    if (t.kind === 'bld') {
      t.inset = 6;
      t.h = Math.max(14, ...t.parts.map(p => p.top || 0));
    }
  }
  // 4. Hafen: angelegte Schiffe
  objects.push({kind: 'ship', x0: C + 9.12, x1: C + 9.86, y0: C - 6.2, y1: C - 2.6, d: 1, cargo: 1, hull: '#2f4f7a'});
  objects.push({kind: 'ship', x0: C + 9.18, x1: C + 9.8, y0: C + 2.4, y1: C + 5.0, d: 1, cargo: 0, hull: '#b8423a'});
  // 5. Heldenzentrale
  objects.push({gx: C - 1, gy: C - 1, kind: 'hqmain', d: 0});
  HQ_SLOTS.forEach((s, k) => objects.push({gx: C + s[0], gy: C + s[1], kind: 'room', room: k, d: 0}));
  objects.push({gx: C + 1, gy: C + 1, kind: 'pad', d: 0});
  // Tiefe: Mitte des Objekts (x + y)
  objects.forEach(o => {
    if (o.kind === 'lamp') o.k = o.x + o.y;
    else if (o.kind === 'ship') o.k = (o.x0 + o.x1) / 2 + (o.y0 + o.y1) / 2;
    else o.k = o.gx + o.gy + 1;
  });
  objects.sort((a, b) => a.k - b.k || (a.gx || 0) - (b.gx || 0));
}

// ---- Bauteile -------------------------------------------------------------
// Jedes Bauteil: {type, k (Tiefe), top (höchster Punkt px), fp:[x0,y0,x1,y1], sh (Schattenhöhe)}
function mpart(t, p) {
  if (!p.fp) p.fp = [p.x0, p.y0, p.x1, p.y1];
  p.k = (p.fp[0] + p.fp[2]) / 2 + (p.fp[1] + p.fp[3]) / 2;
  if (p.sh === undefined) p.sh = p.top || 0;
  t.parts.push(p); return p;
}
function genBuilding(t, r) {
  const x = t.gx, y = t.gy;
  if (t.d === 0) genOld(t, r, x, y);
  else if (t.d === 1) genHarbor(t, r, x, y);
  else if (t.d === 2) genIndustry(t, r, x, y);
  else if (t.d === 3) genVilla(t, r, x, y);
  else genTower(t, r, x, y);
}
function mhouse(t, r, x0, y0, x1, y1, opt) {
  const floors = opt.floors || (2 + (r() < 0.55 ? 1 : 0) + (r() < 0.15 ? 1 : 0));
  const h = floors * 9 + 3;
  const lx = x1 - x0, ly = y1 - y0, axis = lx >= ly ? 'x' : 'y';
  const rh = Math.min(lx, ly) * 15 + 2;
  const sty = r(), style = sty < 0.3 ? 'timber' : sty < 0.5 ? 'brick' : 'plain';
  const wall = style === 'brick' ? cpick(r, CPAL.brick) : style === 'timber' ? '#fbf1df' : cpick(r, CPAL.oldWall);
  return mpart(t, {type: 'house', x0, y0, x1, y1, h, rh, axis, style, wall, roof: cpick(r, CPAL.oldRoof), floors,
    door: r() < 0.8, shop: r() < 0.3 ? cpick(r, ['#ff8a80', '#7cc6ff', '#9be29b', '#ffd36e']) : null,
    chim: r() < 0.5, top: h + rh, sh: h + rh * 0.6, ...opt});
}
function genOld(t, r, x, y) {
  t.lot = 'cobble';
  const dx = x - C, dy = y - C;
  if (dx === 4 && dy === -4) { // Kirche als Wahrzeichen
    mpart(t, {type: 'church', x0: x + 0.12, y0: y + 0.3, x1: x + 0.88, y1: y + 0.88, h: 26, top: 92, sh: 50,
      fp: [x + 0.12, y + 0.12, x + 0.88, y + 0.88]});
    return;
  }
  const m = 0.07;
  if ((dx === -4 && dy === 5) || (dx === -3 && dy === 5)) { // Häuser vor dem Marktplatz niedrig halten
    mhouse(t, r, x + m + 0.04, y + m + 0.04, x + 1 - m - 0.04, y + 1 - m - 0.04, {floors: 1}); return;
  }
  if (r() < 0.7) {
    const s = 0.44 + r() * 0.12;
    if (r() < 0.5) { mhouse(t, r, x + m, y + m, x + s - 0.01, y + 1 - m, {}); mhouse(t, r, x + s + 0.01, y + m, x + 1 - m, y + 1 - m, {}); }
    else { mhouse(t, r, x + m, y + m, x + 1 - m, y + s - 0.01, {}); mhouse(t, r, x + m, y + s + 0.01, x + 1 - m, y + 1 - m, {}); }
  } else {
    mhouse(t, r, x + m + 0.04, y + m + 0.04, x + 1 - m - 0.04, y + 1 - m - 0.04, {});
  }
}
function genHarbor(t, r, x, y) {
  t.lot = 'concrete';
  const dx = x - C, quay = dx === 8, v = r();
  if (quay && v < 0.42) { mcontainers(t, r, x, y, 0.7); mpart(t, {type: 'crane', x: x + 0.62, y: y + 0.5, top: 74, sh: 0, fp: [x + 0.4, y + 0.1, x + 0.98, y + 0.9],
    c: cpick(r, ['#f08a24', '#e0473c', '#f2b134'])}); }
  else if (quay && v < 0.75 || (!quay && v < 0.22)) mcontainers(t, r, x, y, 1);
  else if (!quay && v < 0.36) {
    const h = 30 + Math.floor(r() * 2) * 9;
    mpart(t, {type: 'office', x0: x + 0.16, y0: y + 0.16, x1: x + 0.84, y1: y + 0.84, h, wall: cpick(r, CPAL.brick), top: h + 6});
  } else {
    const h = 18 + r() * 8, axis = r() < 0.5 ? 'x' : 'y';
    mpart(t, {type: 'warehouse', x0: x + 0.08, y0: y + 0.08, x1: x + 0.92, y1: y + 0.92, h, rh: 9, axis,
      wall: cpick(r, ['#d3dde5', '#e3dccf', '#cfd8d2']), roof: cpick(r, CPAL.whRoof), top: h + 9, sh: h + 5});
  }
}
function mcontainers(t, r, x, y, fill) {
  let top = 6;
  for (let row = 0; row < 3; row++) for (let c = 0; c < 2; c++) {
    if (r() > fill) continue;
    const n = 1 + Math.floor(r() * 3), y0 = y + 0.1 + row * 0.27, x0 = x + 0.08 + c * 0.44;
    const cols = []; for (let k = 0; k < n; k++) cols.push(cpick(r, CPAL.cont));
    mpart(t, {type: 'cont', x0, y0, x1: x0 + 0.4, y1: y0 + 0.2, n, cols, top: n * 7});
    top = Math.max(top, n * 7);
  }
}
function genIndustry(t, r, x, y) {
  t.lot = 'industry';
  const v = r();
  if (v < 0.38) {
    const h = 17 + r() * 5;
    mpart(t, {type: 'hall', x0: x + 0.07, y0: y + 0.07, x1: x + 0.93, y1: y + 0.93, h, teeth: 3 + Math.floor(r() * 2),
      wall: cpick(r, ['#dcd5c9', '#d6dbe0', '#e3d2c3']), roof: cpick(r, ['#8d97a5', '#9a8f83', '#7f9ab0']), top: h + 8});
  } else if (v < 0.58) {
    const n = 2 + Math.floor(r() * 2), h = 32 + r() * 14, c = cpick(r, ['#eceae4', '#dfe6ec', '#e8dccb']);
    mpart(t, {type: 'shed', x0: x + 0.1, y0: y + 0.55, x1: x + 0.9, y1: y + 0.9, h: 14, wall: '#cfc6b8', roof: '#8a8178', top: 16});
    for (let k = 0; k < n; k++) { const cx = x + 0.25 + k * (0.5 / (n - 1)), cy = y + 0.3;
      mpart(t, {type: 'silo', cx, cy, rr: 0.15, h, c, top: h + 8, fp: [cx - 0.15, cy - 0.15, cx + 0.15, cy + 0.15]}); }
  } else if (v < 0.8) {
    const h = 22 + r() * 6;
    mpart(t, {type: 'factory', x0: x + 0.1, y0: y + 0.3, x1: x + 0.9, y1: y + 0.9, h, wall: cpick(r, CPAL.brick), roof: '#6f6761', top: h + 4});
    const cx = x + 0.3, cy = y + 0.2, ch = 62 + r() * 22;
    mpart(t, {type: 'chimney', cx, cy, rr: 0.07, h: ch, top: ch, fp: [cx - 0.07, cy - 0.07, cx + 0.07, cy + 0.07]});
    smokers.push({x: cx, y: cy, z: ch + 2, d: t.d, ph: r()});
  } else {
    for (let k = 0; k < 2; k++) { const cx = x + 0.3 + k * 0.42, cy = y + 0.3 + k * 0.38;
      mpart(t, {type: 'tank', cx, cy, rr: 0.19, h: 15, c: cpick(r, ['#f1f3f5', '#e4eef5', '#f4ead8']), top: 22, fp: [cx - 0.19, cy - 0.19, cx + 0.19, cy + 0.19]}); }
    mpart(t, {type: 'pipe', x0: x + 0.3, y0: y + 0.62, x1: x + 0.72, y1: y + 0.68, top: 8, sh: 0});
  }
  if (r() < 0.45) t.ground.push({type: 'truck', x: x + 0.15 + r() * 0.5, y: y + 0.85, c: cpick(r, CPAL.car)});
}
function genVilla(t, r, x, y) {
  t.lot = 'lawn';
  // Hecken: hinten und links/rechts (vorn Einfahrt)
  const hc = '#4fa65a';
  mpart(t, {type: 'hedge', x0: x + 0.04, y0: y + 0.04, x1: x + 0.96, y1: y + 0.1, h: 5, top: 5, sh: 4});
  mpart(t, {type: 'hedge', x0: x + 0.04, y0: y + 0.1, x1: x + 0.1, y1: y + 0.96, h: 5, top: 5, sh: 4});
  t.ground.push({type: 'fence', x0: x + 0.1, x1: x + 0.62, y: y + 0.95});
  t.ground.push({type: 'drive', x0: x + 0.68, y0: y + 0.55, x1: x + 0.92, y1: y + 1});
  const modern = r() < 0.4, h = modern ? 16 : 13 + r() * 4;
  const x0 = x + 0.16 + r() * 0.06, y0 = y + 0.16, x1 = x0 + 0.48 + r() * 0.08, y1 = y0 + 0.4 + r() * 0.06;
  if (modern) {
    mpart(t, {type: 'modern', x0, y0, x1, y1, h, wall: cpick(r, CPAL.villaWall), accent: cpick(r, ['#c9a27a', '#8fa3b8', '#b5c99a']), top: h + 12, sh: h + 8});
  } else {
    mpart(t, {type: 'villa', x0, y0, x1, y1, h, wall: cpick(r, CPAL.villaWall), roof: cpick(r, CPAL.villaRoof), top: h + 13, sh: h + 6});
  }
  if (r() < 0.6) t.ground.push({type: 'pool', x0: x + 0.18, y0: y + 0.66, x1: x + 0.56, y1: y + 0.88});
  else t.ground.push({type: 'bed', x: x + 0.35, y: y + 0.78, c: cpick(r, ['#ff8fab', '#ffd166', '#c792ea'])});
  mpart(t, {type: 'tree', x: x + 0.8, y: y + 0.25, s: 0.8 + r() * 0.3, sp: cpick(r, ['round', 'cherry', 'pine', 'round']), top: 26, sh: 0, fp: [x + 0.8, y + 0.25, x + 0.8, y + 0.25]});
}
function genTower(t, r, x, y) {
  t.lot = 'plaza';
  const g = cpick(r, CPAL.glass), m = 0.12 + r() * 0.08, h = 58 + r() * 72;
  const p = {type: 'tower', x0: x + m, y0: y + m, x1: x + 1 - m, y1: y + 1 - m, h, g, top: h, sh: h};
  const v = r();
  if (v < 0.35 && h > 80) { p.tier = {m: 0.12, h: 18 + r() * 20}; p.top += p.tier.h; }
  p.roof = r() < 0.3 ? 'heli' : r() < 0.55 ? 'garden' : 'ac';
  if (r() < 0.5) { p.ant = 16 + r() * 16; }
  mpart(t, p);
  const tm = p.tier ? p.tier.m : 0;
  p.ax = p.roof === 'heli' ? p.x1 - tm - 0.07 : (p.x0 + p.x1) / 2; p.ay = p.roof === 'heli' ? p.y0 + tm + 0.07 : (p.y0 + p.y1) / 2;
  if (p.ant) beacons.push({x: p.ax, y: p.ay, z: p.top + p.ant, d: t.d, ph: r() * 6});
  if (r() < 0.6) mpart(t, {type: 'tree', x: x + 0.9, y: y + 0.9, s: 0.55, sp: 'round', top: 14, sh: 0, fp: [x + 0.9, y + 0.9, x + 0.9, y + 0.9]});
}
function genPark(t, r) {
  const x = t.gx, y = t.gy, sp = t.d === 2 ? ['pine', 'pine', 'round', 'bush'] : t.d === 3 ? ['round', 'cherry', 'birch', 'round'] : t.d === 4 ? ['round', 'birch', 'pine'] : ['round', 'round', 'cherry', 'pine', 'birch'];
  if (t.edge) {
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) { const px = x + 0.15 + r() * 0.7, py = y + 0.15 + r() * 0.7;
      mpart(t, {type: 'tree', x: px, y: py, s: 0.7 + r() * 0.5, sp: cpick(r, sp.concat(['bush'])), top: 26, sh: 0, fp: [px, py, px, py]}); }
    if (r() < 0.3) t.ground.push({type: 'bed', x: x + 0.3 + r() * 0.4, y: y + 0.3 + r() * 0.4, c: cpick(r, ['#ff8fab', '#ffd166', '#c792ea', '#ffffff'])});
    return;
  }
  t.lot = 'park';
  const v = r();
  t.ground.push({type: 'path', dir: r() < 0.5 ? 'x' : 'y', curve: r() < 0.5});
  if (v < 0.25) t.ground.push({type: 'pond', x: x + 0.62, y: y + 0.35});
  else t.ground.push({type: 'bed', x: x + 0.7, y: y + 0.3, c: cpick(r, ['#ff8fab', '#ffd166', '#c792ea'])});
  const spots = [[0.22, 0.22], [0.25, 0.75], [0.78, 0.78], [0.72, 0.2], [0.5, 0.18]];
  const n = 2 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) { const s = spots[k], px = x + s[0] + (r() - 0.5) * 0.08, py = y + s[1] + (r() - 0.5) * 0.08;
    if (v < 0.25 && s[0] > 0.6 && s[1] < 0.5) continue;
    mpart(t, {type: 'tree', x: px, y: py, s: 0.75 + r() * 0.4, sp: cpick(r, sp), top: 26, sh: 0, fp: [px, py, px, py]}); }
  mpart(t, {type: 'bench', x: x + 0.56, y: y + 0.62, axis: 'x', top: 4, sh: 0, fp: [x + 0.48, y + 0.6, x + 0.64, y + 0.64]});
  t.h = 20;
}
function genPlaza(t, r) {
  const x = t.gx, y = t.gy;
  t.lot = 'market';
  if (x - C === -3) { // zweite Markthälfte: Stände, Bäume, Bank
    [[0.25, 0.3, '#ff9f43'], [0.55, 0.22, '#9b5cff'], [0.3, 0.68, '#ff6b6b']].forEach(s => mpart(t, {type: 'stall', x: x + s[0], y: y + s[1], c: s[2], top: 12, fp: [x + s[0] - 0.08, y + s[1] - 0.08, x + s[0] + 0.08, y + s[1] + 0.08]}));
    mpart(t, {type: 'tree', x: x + 0.8, y: y + 0.75, s: 0.85, sp: 'cherry', top: 24, sh: 0, fp: [x + 0.8, y + 0.75, x + 0.8, y + 0.75]});
    mpart(t, {type: 'tree', x: x + 0.82, y: y + 0.2, s: 0.7, sp: 'round', top: 24, sh: 0, fp: [x + 0.82, y + 0.2, x + 0.82, y + 0.2]});
    mpart(t, {type: 'bench', x: x + 0.6, y: y + 0.6, axis: 'x', top: 4, sh: 0, fp: [x + 0.52, y + 0.58, x + 0.68, y + 0.62]});
    t.h = 18; return;
  }
  mpart(t, {type: 'fountain', x: x + 0.5, y: y + 0.5, top: 16, sh: 0, fp: [x + 0.32, y + 0.32, x + 0.68, y + 0.68]});
  fountains.push({x: x + 0.5, y: y + 0.5, d: t.d});
  mpart(t, {type: 'stall', x: x + 0.12, y: y + 0.2, c: '#ff6b6b', top: 12, fp: [x + 0.08, y + 0.14, x + 0.26, y + 0.3]});
  mpart(t, {type: 'stall', x: x + 0.2, y: y + 0.86, c: '#3a9bd5', top: 12, fp: [x + 0.12, y + 0.78, x + 0.3, y + 0.94]});
  mpart(t, {type: 'stall', x: x + 0.84, y: y + 0.18, c: '#2ecc71', top: 12, fp: [x + 0.76, y + 0.1, x + 0.94, y + 0.26]});
  mpart(t, {type: 'tree', x: x + 0.86, y: y + 0.84, s: 0.8, sp: 'round', top: 24, sh: 0, fp: [x + 0.86, y + 0.84, x + 0.86, y + 0.84]});
  mpart(t, {type: 'bench', x: x + 0.5, y: y + 0.84, axis: 'x', top: 4, sh: 0, fp: [x + 0.42, y + 0.82, x + 0.58, y + 0.86]});
  t.h = 18;
}
function genWater(t, r) {
  const dx = t.gx - C, dy = t.gy - C;
  const land = tiles[t.gy][t.gx - 1];
  // Stege an einigen Kai-Stellen (nicht dort, wo Schiffe liegen)
  if (dx === 9 && land && land.kind !== 'water' && (dy === -8 || dy === 0 || dy === 7 || dy === -1)) t.pier = true;
}

// Autos, Fußgänger und Boote
const cars = [], peds = [], boats = [];
function spawnCars() {
  const rnd = rand(7);
  cars.length = 0; peds.length = 0; boats.length = 0;
  const lines = [-10, -6, -2, 2, 6, 10].map(v => C + v);
  for (let k = 0; k < 34; k++) {
    const axis = rnd() < 0.5 ? 'x' : 'y', line = lines[Math.floor(rnd() * lines.length)];
    const tv = rnd();
    cars.push({axis, line, pos: rnd() * N, v: (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.7), c: cpick(rnd, CPAL.car),
      type: tv < 0.1 ? 'bus' : tv < 0.22 ? 'van' : tv < 0.3 ? 'taxi' : 'car'});
  }
  for (let k = 0; k < 60; k++) {
    const axis = rnd() < 0.5 ? 'x' : 'y', line = lines[Math.floor(rnd() * lines.length)];
    peds.push({axis, line, off: rnd() < 0.5 ? 0.065 : 0.935, pos: rnd() * N, v: (rnd() < 0.5 ? -1 : 1) * (0.18 + rnd() * 0.14),
      c: cpick(rnd, CPAL.shirt), p: cpick(rnd, ['#3d4a66', '#2b3a55', '#6b5a48', '#44526e']), skin: cpick(rnd, ['#f2c9a0', '#d9a578', '#a8714a', '#f7d9bd']), ph: rnd() * 6});
  }
  boats.push({x: C + 10.45, pos: C - 4, v: 0.35, type: 'tug', c: '#e85d4a'});
  boats.push({x: C + 10.55, pos: C + 6, v: -0.25, type: 'ferry', c: '#ffffff'});
  boats.push({x: C + 10.35, pos: C + 1, v: 0.5, type: 'sail', c: '#ffffff'});
}
