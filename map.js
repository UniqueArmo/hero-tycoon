'use strict';
/* map.js – Stadtkarte erzeugen (Stadt-Grafik-Agent)
   Erzeugt das Raster (tiles), die statischen Objekte (objects) und die Bauteile jedes Gebäudes.
   Gezeichnet wird alles in render.js. Koordinaten der Bauteile sind Raster-Koordinaten (Kommazahlen),
   Höhen in Pixeln über dem Boden. */
// ==== Karte erzeugen
// Version 4.1: größere Insel (37×37). Innen wie bisher die 5 alten Viertel, in den vier Ecken des äußeren
// Rings die neuen Viertel 5 Strandpromenade (rechts), 6 Flughafen (unten), 7 Uni-Campus (oben), 8 Raumfahrtzentrum (links).
const N = 37, C = 18, TW = 64, TH = 32;
const iso = (gx, gy) => ({x: (gx - gy) * TW / 2, y: (gx + gy) * TH / 2});
const tiles = [];      // [gy][gx]  – t.h = Gebäudehöhe in Pixeln (für Notruf-Blasen)
const objects = [];    // statische Objekte zum Zeichnen (nach Tiefe sortiert)
const HQ_SLOTS = [[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1]]; // 7 Räume; Turm hinten (-1,-1), Landeplatz vorn (1,1)
const smokers = [];    // Schornsteine mit Rauch {x, y, z, d}
const beacons = [];    // blinkende Lichter (Antennen) {x, y, z, d, ph}
const fountains = [];  // Springbrunnen {x, y, d}
const waterTiles = []; // alle Wasserfelder (für Wellen)
const bigGround = [];  // große Bodenflächen über mehrere Felder (Stadion) {type, x0, y0, x1, y1, d}
// Mittelpunkte der Viertel (Raster) – für Schilder, Effekte beim Freischalten usw.
const DISTRICT_CENTER = [[C, C], [C + 9, C], [C, C + 9], [C - 9, C], [C, C - 9], [C + 11, C - 11], [C + 12, C + 11], [C - 11, C - 11], [C - 11, C + 11]];
// Ersatzdaten, falls data.js die neuen Viertel noch nicht kennt (nur für Schilder/Farben – nie für Gameplay)
const DISTRICT_FALLBACK = [{name: 'Altstadt'}, {name: 'Hafen'}, {name: 'Industriegebiet'}, {name: 'Villenviertel'}, {name: 'Hochhausviertel'},
  {name: 'Strandpromenade', cost: 2e9}, {name: 'Flughafen', cost: 8e10}, {name: 'Uni-Campus', cost: 3e12}, {name: 'Raumfahrtzentrum', cost: 1e14}];
const NDIST = 9;
function districtInfo(k) { return (typeof DISTRICTS !== 'undefined' && DISTRICTS[k]) || DISTRICT_FALLBACK[k] || {name: '?', cost: 0}; }
function districtOpen(k) { return !!(typeof S !== 'undefined' && S && S.districts && S.districts[k]); }
function districtOf(dx, dy) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) <= 5) return 0;
  if (ax >= 7 && ay >= 7) return dx > 0 ? (dy < 0 ? 5 : 6) : (dy < 0 ? 7 : 8);
  if (ax >= ay) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 4;
}
function rand(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mod = (a, n) => ((a % n) + n) % n;
const isRoadCol = dx => mod(dx, 4) === 2, isRoadRow = dy => mod(dy, 4) === 2;
// Block (3×3 Felder zwischen den Straßen) in den äußeren Vierteln: Index 0 (innen) … 2 (außen) und Lage im Block
const blk = a => { const b = Math.abs(a); return b >= 7 && b <= 17 && mod(b - 7, 4) < 3 ? Math.floor((b - 7) / 4) : -1; };
const blkRange = a => { const i = blk(a); return a > 0 ? [7 + 4 * i, 9 + 4 * i] : [-9 - 4 * i, -7 - 4 * i]; };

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
  beach: ['#ffd6e0', '#c9f0ff', '#fff1b8', '#d8f5d0', '#ffe0c2', '#e6dcff', '#ffffff'],
  shade: ['#ff6b6b', '#3a9bd5', '#ffd23f', '#2ecc71', '#ff9f43', '#e84393', '#1fb6c9'],
};
const cpick = (r, a) => a[Math.floor(r() * a.length)];

// Flächenart der neuen Viertel (5–8)
function outerKind(d, dx, dy, edge) {
  const road = isRoadCol(dx) || isRoadRow(dy);
  if (d === 5) { // Strandpromenade: Hotels | Promenade (dx 10) | Sand (11–13) | Meer
    if (dx >= 11) return dx === 11 && (dy === -8 || dy === -12 || dy === -16) ? 'bld' : 'beach';
    if (edge) return 'park';
    return road ? 'road' : 'bld';
  }
  if (d === 6) { // Flughafen
    if (dy <= 9) { if (edge) return 'park'; return road ? 'road' : 'bld'; }
    if (dx === 18) return 'grass';
    if (dy <= 13) { if ((dx === 7 && (dy === 11 || dy === 13)) || (dx >= 16 && dy <= 12)) return 'bld'; return 'apron'; }
    if (dy === 14) return 'apron';
    if (dy <= 16) return 'runway';
    return 'grass';
  }
  if (d === 7) { // Uni-Campus
    if (edge) return 'park';
    if (road) return 'road';
    const b = blk(dx) + ',' + blk(dy);
    if (b === '0,1') return 'quad';
    if (b === '1,1') return 'field';
    return 'bld';
  }
  // Raumfahrtzentrum
  const bx = blk(dx), by = blk(dy);
  if (bx === 2 && by === 2) return 'launch';
  if (edge) return (dx <= -14 && dy >= 14) ? 'grass' : 'park';
  if (road) return 'road';
  return 'bld';
}

function buildMap() {
  const rnd = rand(42);
  tiles.length = 0; objects.length = 0; smokers.length = 0; beacons.length = 0; fountains.length = 0; waterTiles.length = 0; bigGround.length = 0;
  // 1. Flächenarten
  for (let gy = 0; gy < N; gy++) {
    tiles[gy] = [];
    for (let gx = 0; gx < N; gx++) {
      const dx = gx - C, dy = gy - C, d = districtOf(dx, dy);
      const t = {gx, gy, d, kind: 'grass'};
      const edge = Math.max(Math.abs(dx), Math.abs(dy)) === C;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) t.kind = 'hq';
      else if ((d === 1 && dx >= 13) || (d === 5 && dx >= 14)) t.kind = 'water';
      else if (d >= 5) t.kind = outerKind(d, dx, dy, edge);
      else if (edge) t.kind = 'park';
      else if (isRoadCol(dx) || isRoadRow(dy)) t.kind = 'road';
      else if ((dx === -4 || dx === -3) && dy === 4) t.kind = 'plaza';
      else if (rnd() < [0.84, 0.9, 0.86, 0.9, 0.86][d]) t.kind = 'bld';
      else t.kind = 'park';
      t.edge = edge;
      tiles[gy][gx] = t;
      if (t.kind === 'water') waterTiles.push(t);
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
  const GEN = {bld: genBuilding, park: genPark, plaza: genPlaza, water: genWater, beach: genBeach, apron: genApron, runway: genRunway,
    grass: genGrass, quad: genQuad, field: genField, launch: genLaunch};
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const t = tiles[gy][gx];
    t.parts = []; t.ground = [];
    t.var = rnd();
    if (GEN[t.kind]) GEN[t.kind](t, rnd);
    if (t.parts.length) {
      t.parts.sort((a, b) => a.k - b.k);
      objects.push({kind: 'tile', t, gx, gy, d: t.d});
    }
    if (t.kind === 'bld') {
      t.h = Math.max(14, ...t.parts.map(p => p.top || 0));
      t.inset = 6;
      if (t.d >= 5) { // Notruf-Effekte an die Grundfläche des Hauptgebäudes anpassen
        let main = null; for (const p of t.parts) if (p.x0 !== undefined && (!main || (p.top || 0) > (main.top || 0))) main = p;
        if (main) { const m = ((main.fp[0] - gx) + (gx + 1 - main.fp[2]) + (main.fp[1] - gy) + (gy + 1 - main.fp[3])) / 4;
          t.inset = Math.max(2, Math.min(16, m * 64)); if (main.roofZ) t.h = Math.max(14, main.roofZ); }
      }
    }
  }
  // 4. Hafen: angelegte Schiffe
  objects.push({kind: 'ship', x0: C + 13.12, x1: C + 13.86, y0: C - 6.2, y1: C - 2.6, d: 1, cargo: 1, hull: '#2f4f7a'});
  objects.push({kind: 'ship', x0: C + 13.18, x1: C + 13.8, y0: C + 1.4, y1: C + 4.0, d: 1, cargo: 0, hull: '#b8423a'});
  // Strand: Leuchtturm auf einer Felseninsel
  objects.push({kind: 'lh', gx: C + 17, gy: C - 17, x: C + 17.5, y: C - 16.5, d: 5});
  // 5. Heldenzentrale
  objects.push({gx: C - 1, gy: C - 1, kind: 'hqmain', d: 0});
  HQ_SLOTS.forEach((s, k) => objects.push({gx: C + s[0], gy: C + s[1], kind: 'room', room: k, d: 0}));
  objects.push({gx: C + 1, gy: C + 1, kind: 'pad', d: 0});
  // Tiefe: Mitte des Objekts (x + y)
  objects.forEach(o => {
    if (o.kind === 'lamp') o.k = o.x + o.y;
    else if (o.kind === 'lh') o.k = o.x + o.y;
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
  else if (t.d === 4) genTower(t, r, x, y);
  else if (t.d === 5) genBeachBld(t, r, x, y);
  else if (t.d === 6) genAirBld(t, r, x, y);
  else if (t.d === 7) genUniBld(t, r, x, y);
  else genSpaceBld(t, r, x, y);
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
  const dx = x - C, quay = dx === 12, v = r();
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
  if (t.d === 1 && dx === 13 && land && land.kind !== 'water' && (dy === -1 || dy === 5)) t.pier = true;
  // Strand: Seebrücke (dy -12) zur Plattform mit dem Riesenrad
  if (t.d === 5) {
    if (dy === -12 && dx >= 14 && dx <= 15) t.pierFull = true;
    if (dx >= 16 && dx <= 17 && dy >= -13 && dy <= -11) t.deck = true;
  }
}

// ---- Neue Viertel (Version 4.1) ---------------------------------------------
// Teilstück eines großen Gebäudes über mehrere Felder: Außenseiten mit Rand, innen bündig.
function mseg(t, st, bx, by, h, opt) {
  const x = t.gx, y = t.gy, m = (opt && opt.m) || 0.09;
  const ex0 = x === bx[0], ex1 = x === bx[1], ey0 = y === by[0], ey1 = y === by[1];
  const p = {type: 'seg', st, x0: x + (ex0 ? m : 0), y0: y + (ey0 ? m : 0), x1: x + 1 - (ex1 ? m : 0), y1: y + 1 - (ey1 ? m : 0), h,
    ex0, ex1, ey0, ey1, mid: x === (bx[0] + bx[1]) / 2 && y === (by[0] + by[1]) / 2, ix: x - bx[0], iy: y - by[0], top: h + 2, roofZ: h, ...(opt || {})};
  return mpart(t, p);
}
const absBlk = (a, c) => { const r = blkRange(a); return [c + r[0], c + r[1]]; };
function genBeachBld(t, r, x, y) {
  const dx = x - C;
  if (dx === 11) { // Eisbude am Strand
    t.lot = 'sand';
    mpart(t, {type: 'kiosk', x: x + 0.5, y: y + 0.5, c: cpick(r, ['#ff8fab', '#7cc6ff', '#9be29b', '#ffd36e']), top: 30, sh: 12, fp: [x + 0.32, y + 0.32, x + 0.68, y + 0.68], roofZ: 22});
    [[0.18, 0.22], [0.8, 0.78], [0.22, 0.8]].forEach(q => mpart(t, {type: 'umb', x: x + q[0], y: y + q[1], c: cpick(r, CPAL.shade), top: 14, sh: 0, fp: [x + q[0], y + q[1], x + q[0], y + q[1]]}));
    return;
  }
  t.lot = 'promenade';
  if (r() < 0.6) {
    const fl = 3 + Math.floor(r() * 4) + (dx === 9 ? 1 : 0), h = fl * 8 + 4, m = 0.1 + r() * 0.04;
    mpart(t, {type: 'hotel', x0: x + m, y0: y + m, x1: x + 1 - m, y1: y + 1 - m, h, fl, wall: cpick(r, CPAL.beach), acc: cpick(r, ['#1fb6c9', '#ff8a7a', '#3a9bd5', '#f3b43a']),
      roof: r() < 0.5 ? 'pool' : 'umb', top: h + 8, sh: h});
  } else {
    const h = 15 + Math.floor(r() * 2) * 8;
    mpart(t, {type: 'bhouse', x0: x + 0.14, y0: y + 0.12, x1: x + 0.86, y1: y + 0.66, h, wall: cpick(r, CPAL.beach), awn: cpick(r, CPAL.shade), top: h + 6, sh: h});
    [[0.25, 0.84], [0.62, 0.84]].forEach(q => mpart(t, {type: 'umb', x: x + q[0], y: y + q[1], c: cpick(r, CPAL.shade), top: 14, sh: 0, small: 1, fp: [x + q[0], y + q[1], x + q[0], y + q[1]]}));
  }
  if (r() < 0.5) mpart(t, {type: 'tree', x: x + 0.9, y: y + 0.9, s: 0.7, sp: 'palm', top: 30, sh: 0, fp: [x + 0.9, y + 0.9, x + 0.9, y + 0.9]});
}
function genBeach(t, r) {
  const x = t.gx, y = t.gy, dx = x - C, dy = y - C;
  t.lot = 'sand';
  if (dx === 13) { t.surf = true; } // Brandung am Wasser
  const v = r();
  if (dx === 12 && dy === -14) { mpart(t, {type: 'lifeg', x: x + 0.5, y: y + 0.5, top: 30, sh: 0, fp: [x + 0.35, y + 0.35, x + 0.65, y + 0.65]}); return; }
  if (dx === 12 && dy === -9) { mpart(t, {type: 'volley', x: x + 0.5, y: y + 0.5, top: 12, sh: 0, fp: [x + 0.1, y + 0.45, x + 0.9, y + 0.55]}); return; }
  const n = dx === 13 ? 1 : 2 + Math.floor(v * 2);
  for (let k = 0; k < n; k++) {
    const px = x + 0.2 + r() * 0.6, py = y + 0.2 + r() * 0.6;
    t.ground.push({type: 'towel', x: px + 0.08, y: py + 0.08, c: cpick(r, CPAL.shade), axis: r() < 0.5 ? 'x' : 'y'});
    mpart(t, {type: 'umb', x: px, y: py, c: cpick(r, CPAL.shade), top: 14, sh: 0, fp: [px, py, px, py]});
  }
  if (r() < 0.25) t.ground.push({type: 'castle', x: x + 0.3 + r() * 0.4, y: y + 0.3 + r() * 0.4});
}
function genAirBld(t, r, x, y) {
  const dx = x - C, dy = y - C;
  t.lot = 'tarmac';
  if (dy <= 9) {
    const bx = absBlk(dx, C), by = absBlk(dy, C);
    if (dx <= 9) { t.lot = 'concrete'; mseg(t, 'parking', bx, by, 20); }
    else if (dx <= 13) mseg(t, 'terminal', bx, by, 26, {m: 0.06});
    else mseg(t, 'cargo', bx, by, 22);
    return;
  }
  if (dx === 7 && dy === 11) { // Tower
    mpart(t, {type: 'ctower', x: x + 0.5, y: y + 0.5, top: 104, sh: 70, fp: [x + 0.25, y + 0.25, x + 0.75, y + 0.75], roofZ: 96});
    beacons.push({x: x + 0.5, y: y + 0.5, z: 112, d: t.d, ph: 1}); return;
  }
  if (dx === 7 && dy === 13) { // Flughafen-Feuerwehr
    mpart(t, {type: 'firest', x0: x + 0.12, y0: y + 0.14, x1: x + 0.88, y1: y + 0.86, h: 15, top: 22, sh: 15}); return;
  }
  // Hangars (je 1 Feld breit, 3 Felder tief, Tor nach vorn)
  mseg(t, 'hangar', [x, x], [C + 10, C + 12], 22, {m: 0.06, top: 34});
}
function genApron(t, r) {
  const x = t.gx, y = t.gy, dx = x - C, dy = y - C;
  t.lot = 'tarmac';
  if (dy === 14) { t.taxi = true; return; }
  if (dy === 10 && dx >= 10 && dx <= 14) t.stand = true;
  if (dy === 10 && (dx === 11 || dx === 13)) { // geparkte Flugzeuge am Terminal (Nase zum Terminal)
    mpart(t, {type: 'plane', x: x + 0.5, y: y + 0.9, dir: 'y', s: 1, liv: dx === 11 ? '#e8573f' : '#2f84c9', top: 30, sh: 0, fp: [x, y + 0.3, x + 1, y + 1.5]});
    mpart(t, {type: 'jetway', x: x + 0.5, y0: y + 0.0, y1: y + 0.32, top: 12, sh: 0, fp: [x + 0.4, y - 0.05, x + 0.6, y + 0.3]});
  }
  if ((dx === 12 && dy === 12) || (dx === 9 && dy === 12)) t.ground.push({type: 'carts', x: x + 0.3, y: y + 0.4});
  if (dx === 15 && dy === 11) mpart(t, {type: 'plane', x: x + 0.45, y: y + 0.5, dir: 'x', s: 0.75, liv: '#2ecc71', top: 26, sh: 0, fp: [x - 0.2, y, x + 1, y + 1]});
}
function genRunway(t, r) { t.lot = 'runway'; t.rw = t.gy - C === 15 ? 0 : 1;
  if (t.rw === 0 && t.gx - C === 8) bigGround.push({type: 'rwnum', text: '09', x: t.gx + 0.55, y: C + 16, rot: -Math.PI / 2, d: t.d, x0: t.gx, y0: t.gy, x1: t.gx + 1, y1: t.gy + 2});
  if (t.rw === 0 && t.gx - C === 16) bigGround.push({type: 'rwnum', text: '27', x: t.gx + 0.45, y: C + 16, rot: -Math.PI / 2, d: t.d, x0: t.gx, y0: t.gy, x1: t.gx + 1, y1: t.gy + 2});
  const x = t.gx; for (const q of [0.25, 0.75]) { const yy = t.gy + (t.rw ? 0.93 : 0.07); mpart(t, {type: 'rl', x: x + q, y: yy, c: (x - C === 7 || x - C === 17) ? '#7dff9a' : '#ffffff', top: 2, sh: 0, fp: [x + q, yy, x + q, yy]}); } }
function genGrass(t, r) {
  const x = t.gx, y = t.gy, dx = x - C, dy = y - C;
  if (t.d === 6) {
    if (dx === 18 && (dy === 15 || dy === 16)) for (const q of [0.3, 0.7]) mpart(t, {type: 'rl', x: x + q, y: y + (dy === 15 ? 0.85 : 0.15), c: '#ffffff', big: 1, top: 4, sh: 0, fp: [x + q, y + 0.5, x + q, y + 0.5]});
    if (dx === 12 && dy === 17) mpart(t, {type: 'windsock', x: x + 0.5, y: y + 0.4, top: 18, sh: 0, fp: [x + 0.5, y + 0.4, x + 0.5, y + 0.4]});
    if (dy === 18 && r() < 0.35) { const px = x + 0.3 + r() * 0.4; mpart(t, {type: 'tree', x: px, y: y + 0.6, s: 0.6, sp: 'bush', top: 10, sh: 0, fp: [px, y + 0.6, px, y + 0.6]}); }
  }
}
function genUniBld(t, r, x, y) {
  const dx = x - C, dy = y - C, bx = blk(dx), by = blk(dy), BX = absBlk(dx, C), BY = absBlk(dy, C);
  t.lot = 'campus';
  if (bx === 0 && by === 0) { mseg(t, 'lecture', BX, BY, 28); if (x === BX[0] + 1 && y === BY[0] + 1) mpart(t, {type: 'cupola', x: x + 0.5, y: y + 0.5, z: 28, top: 70, sh: 0, fp: [x + 0.3, y + 0.3, x + 0.7, y + 0.7]}); return; }
  if (bx === 1 && by === 0) { mseg(t, 'library', BX, BY, 24); if (x === BX[0] + 1 && y === BY[0] + 1) mpart(t, {type: 'dome', x: x + 0.5, y: y + 0.5, z: 24, rr: 0.42, c: '#6fb7a0', top: 78, sh: 0, fp: [x + 0.1, y + 0.1, x + 0.9, y + 0.9]}); return; }
  if (bx === 2) { // Wohnheime
    const h = 30 + Math.floor(r() * 3) * 8;
    mpart(t, {type: 'office', x0: x + 0.14, y0: y + 0.14, x1: x + 0.86, y1: y + 0.86, h, wall: cpick(r, ['#e9c9a8', '#cfe0d0', '#e8d2e6', '#f3e1b5']), top: h + 6});
    if (r() < 0.6) mpart(t, {type: 'tree', x: x + 0.9, y: y + 0.88, s: 0.6, sp: 'round', top: 18, sh: 0, fp: [x + 0.9, y + 0.88, x + 0.9, y + 0.88]});
    return;
  }
  if (by === 2 && bx === 1) { // Mensa & Gewächshaus
    if (r() < 0.5) mpart(t, {type: 'greenh', x0: x + 0.14, y0: y + 0.16, x1: x + 0.86, y1: y + 0.84, h: 14, top: 22, sh: 12});
    else mpart(t, {type: 'modern', x0: x + 0.16, y0: y + 0.16, x1: x + 0.8, y1: y + 0.76, h: 16, wall: '#fffaf0', accent: cpick(r, ['#c9a27a', '#8fa3b8', '#b5c99a']), top: 28, sh: 22});
    mpart(t, {type: 'tree', x: x + 0.88, y: y + 0.88, s: 0.7, sp: 'birch', top: 22, sh: 0, fp: [x + 0.88, y + 0.88, x + 0.88, y + 0.88]});
    return;
  }
  // Institute (Glas, niedrig)
  const g = cpick(r, CPAL.glass), m = 0.14, h = 30 + r() * 26;
  const p = mpart(t, {type: 'tower', x0: x + m, y0: y + m, x1: x + 1 - m, y1: y + 1 - m, h, g, top: h, sh: h, roof: r() < 0.5 ? 'garden' : 'ac'});
  p.ax = (p.x0 + p.x1) / 2; p.ay = (p.y0 + p.y1) / 2;
}
function genQuad(t, r) {
  const x = t.gx, y = t.gy, BX = absBlk(x - C, C), BY = absBlk(y - C, C), ix = x - BX[0], iy = y - BY[0];
  t.lot = 'lawn2';
  t.ground.push({type: 'qpath', ix, iy});
  if (ix === 1 && iy === 1) { mpart(t, {type: 'statue', x: x + 0.5, y: y + 0.5, top: 26, sh: 0, fp: [x + 0.4, y + 0.4, x + 0.6, y + 0.6]}); return; }
  const spots = [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
  spots.forEach(s0 => { if (r() < 0.7) { const px = x + s0[0], py = y + s0[1]; mpart(t, {type: 'tree', x: px, y: py, s: 0.75 + r() * 0.3, sp: cpick(r, ['round', 'round', 'birch', 'cherry']), top: 26, sh: 0, fp: [px, py, px, py]}); } });
  if (r() < 0.5) mpart(t, {type: 'bench', x: x + 0.5, y: y + 0.3, axis: 'x', top: 4, sh: 0, fp: [x + 0.42, y + 0.28, x + 0.58, y + 0.32]});
  t.h = 20;
}
function genField(t, r) {
  const x = t.gx, y = t.gy, BX = absBlk(x - C, C), BY = absBlk(y - C, C), ix = x - BX[0], iy = y - BY[0];
  t.lot = 'field';
  if (ix === 0 && iy === 0) bigGround.push({type: 'stadium', x0: BX[0], y0: BY[0], x1: BX[1] + 1, y1: BY[1] + 1, d: t.d});
  // Tribünen hinten (−y) und links (−x), Flutlicht an den Ecken
  if (iy === 0) mpart(t, {type: 'stands', x0: x, y0: y + 0.02, x1: x + 1, y1: y + 0.22, axis: 'x', top: 16, sh: 10});
  if (ix === 0 && iy > 0) mpart(t, {type: 'stands', x0: x + 0.02, y0: y, x1: x + 0.22, y1: y + 1, axis: 'y', top: 16, sh: 10});
  if ((ix === 0 || ix === 2) && (iy === 0 || iy === 2)) { const fx = x + (ix ? 0.9 : 0.1), fy = y + (iy ? 0.9 : 0.1);
    mpart(t, {type: 'flood', x: fx, y: fy, top: 60, sh: 0, fp: [fx, fy, fx, fy]}); }
  t.h = 18;
}
function genSpaceBld(t, r, x, y) {
  const dx = x - C, dy = y - C, bx = blk(dx), by = blk(dy), BX = absBlk(dx, C), BY = absBlk(dy, C);
  t.lot = 'space';
  const ctr = x === BX[0] + 1 && y === BY[0] + 1;
  if (bx === 0 && by === 0) { mseg(t, 'mc', BX, BY, 22); if (ctr) mpart(t, {type: 'dish', x: x + 0.5, y: y + 0.5, z: 22, s: 1.1, top: 56, sh: 0, fp: [x + 0.3, y + 0.3, x + 0.7, y + 0.7]}); return; }
  if (bx === 1 && by === 2) { mseg(t, 'vab', BX, BY, 72, {m: 0.06}); return; }
  if ((bx === 1 && by === 0) || (bx === 2 && by === 1)) { // Radarschüsseln
    const s = bx === 1 ? 1 : 0.75;
    mpart(t, {type: 'office', x0: x + 0.12, y0: y + 0.56, x1: x + 0.6, y1: y + 0.88, h: 10, wall: '#eef1f4', top: 12, roofZ: 10});
    mpart(t, {type: 'dish', x: x + 0.55, y: y + 0.4, z: 0, s, ped: 18 * s, top: 18 * s + 40 * s, sh: 0, fp: [x + 0.3, y + 0.15, x + 0.8, y + 0.65]});
    return;
  }
  if (bx === 2 && by === 0) { // Sternwarte
    mpart(t, {type: 'obs', x: x + 0.5, y: y + 0.5, rr: 0.3, h: 16 + Math.floor(r() * 2) * 8, top: 50, sh: 24, fp: [x + 0.2, y + 0.2, x + 0.8, y + 0.8], roofZ: 34}); return;
  }
  if (bx === 1 && by === 1) { // Tanklager
    if (r() < 0.5) mpart(t, {type: 'sphere', x: x + 0.5, y: y + 0.5, rr: 0.3, c: '#f1f3f5', top: 34, sh: 26, fp: [x + 0.2, y + 0.2, x + 0.8, y + 0.8], roofZ: 26});
    else { mpart(t, {type: 'tank', cx: x + 0.32, cy: y + 0.34, rr: 0.18, h: 18, c: '#eef2f6', top: 24, fp: [x + 0.14, y + 0.16, x + 0.5, y + 0.52]});
      mpart(t, {type: 'tank', cx: x + 0.7, cy: y + 0.68, rr: 0.17, h: 15, c: '#f4ead8', top: 22, fp: [x + 0.53, y + 0.51, x + 0.87, y + 0.85]}); }
    mpart(t, {type: 'pipe', x0: x + 0.12, y0: y + 0.82, x1: x + 0.5, y1: y + 0.88, top: 8, sh: 0});
    return;
  }
  if (bx === 0 && by === 2 && ctr) { // Besucherzentrum mit Raketenmodell
    mpart(t, {type: 'rmodel', x: x + 0.5, y: y + 0.5, top: 74, sh: 30, fp: [x + 0.4, y + 0.4, x + 0.6, y + 0.6], roofZ: 60});
    t.ground.push({type: 'disc', x: x + 0.5, y: y + 0.5}); return;
  }
  if (bx === 0 && by === 2) { mpart(t, {type: 'modern', x0: x + 0.16, y0: y + 0.16, x1: x + 0.8, y1: y + 0.76, h: 16, wall: '#f4f7fb', accent: '#3a7bd5', top: 28, sh: 22}); return; }
  // Labore
  const h = 22 + Math.floor(r() * 3) * 7;
  mpart(t, {type: 'lab', x0: x + 0.12, y0: y + 0.12, x1: x + 0.88, y1: y + 0.88, h, top: h + 8, sh: h});
}
function genLaunch(t, r) {
  const x = t.gx, y = t.gy, BX = absBlk(x - C, C), BY = absBlk(y - C, C), ix = x - BX[0], iy = y - BY[0];
  t.lot = 'pad'; t.lix = ix; t.liy = iy;
  if (ix === 1 && iy === 1) { mpart(t, {type: 'servtower', x: x + 0.5, y: y + 0.12, top: 150, sh: 0, fp: [x + 0.3, y - 0.1, x + 0.7, y + 0.3]}); beacons.push({x: x + 0.5, y: y + 0.12, z: 152, d: t.d, ph: 2}); }
  if (ix === 0 && iy === 0) { mpart(t, {type: 'sphere', x: x + 0.5, y: y + 0.5, rr: 0.24, c: '#f4f6f8', top: 30, sh: 24, fp: [x + 0.26, y + 0.26, x + 0.74, y + 0.74]}); }
  if ((ix === 0 && iy === 2) || (ix === 2 && iy === 0)) { mpart(t, {type: 'mast', x: x + 0.5, y: y + 0.5, h: 92, top: 96, sh: 0, fp: [x + 0.5, y + 0.5, x + 0.5, y + 0.5]}); beacons.push({x: x + 0.5, y: y + 0.5, z: 94, d: t.d, ph: 4}); }
}
// Startplatz der Rakete (Mitte des Startrampen-Blocks)
const ROCKET = {x: C - 16 + 0.5, y: C + 16 + 0.5};
const WHEEL = {x: C + 17.0, y: C - 11.5};
const RUNWAY = {x0: C + 7, x1: C + 18, y: C + 16.0};

// Autos, Fußgänger und Boote
const cars = [], peds = [], boats = [];
function spawnCars() {
  const rnd = rand(7);
  cars.length = 0; peds.length = 0; boats.length = 0;
  const lines = [-14, -10, -6, -2, 2, 6, 10, 14].map(v => C + v);
  for (let k = 0; k < 64; k++) {
    const axis = rnd() < 0.5 ? 'x' : 'y', line = lines[Math.floor(rnd() * lines.length)];
    const tv = rnd();
    cars.push({axis, line, pos: rnd() * N, v: (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.7), c: cpick(rnd, CPAL.car),
      type: tv < 0.1 ? 'bus' : tv < 0.22 ? 'van' : tv < 0.3 ? 'taxi' : 'car'});
  }
  for (let k = 0; k < 110; k++) {
    const axis = rnd() < 0.5 ? 'x' : 'y', line = lines[Math.floor(rnd() * lines.length)];
    peds.push({axis, line, off: rnd() < 0.5 ? 0.065 : 0.935, pos: rnd() * N, v: (rnd() < 0.5 ? -1 : 1) * (0.18 + rnd() * 0.14),
      c: cpick(rnd, CPAL.shirt), p: cpick(rnd, ['#3d4a66', '#2b3a55', '#6b5a48', '#44526e']), skin: cpick(rnd, ['#f2c9a0', '#d9a578', '#a8714a', '#f7d9bd']), ph: rnd() * 6});
  }
  // Boote (Rasterbahn x, pendeln in y zwischen lo und hi); d = Viertel für das Ausgrauen
  boats.push({x: C + 15.4, pos: C - 4, v: 0.35, type: 'tug', c: '#e85d4a', lo: C - 5.5, hi: C + 6.4, d: 1});
  boats.push({x: C + 16.6, pos: C + 4, v: -0.25, type: 'ferry', c: '#ffffff', lo: C - 5.5, hi: C + 6.4, d: 1});
  boats.push({x: C + 14.6, pos: C + 1, v: 0.5, type: 'sail', c: '#ffffff', lo: C - 0.2, hi: C + 6.4, d: 1});
  boats.push({x: C + 16.2, pos: C - 9, v: 0.3, type: 'sail', c: '#ffffff', lo: C - 10.3, hi: C - 6.0, d: 5});
  boats.push({x: C + 15.3, pos: C - 15, v: -0.4, type: 'sail', c: '#ffffff', lo: C - 16.2, hi: C - 13.6, d: 5});
}
