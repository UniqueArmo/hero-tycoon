'use strict';
/* map.js – Stadtkarte erzeugen (Stadt-Grafik-Agent) */
// ==== Karte erzeugen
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

