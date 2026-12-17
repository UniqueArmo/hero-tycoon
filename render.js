'use strict';
/* render.js – Kamera & Stadt zeichnen (Stadt-Grafik-Agent) */
// ==== Kamera & Zeichnen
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
    FX.drawHero(ctx, g.x, g.y - alt, i, h);
  });

  incidents.forEach(inc => FX.drawIncidentWorld(ctx, inc, dt));
  FX.drawWorld(ctx, dt);
  Game.emit('drawWorld', {ctx, dt});

  // ---- Bildschirm-Ebene: Notrufe, Schilder, Zahlen
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bubbles.length = 0; lockLabels = [];
  const hq = iso(C + 0.5, C + 0.5); hqScreen = toScreen(hq.x, hq.y - 20);
  drawIncidents(ctx, dt);
  // Viertel-Schilder
  DISTRICTS.forEach((D, k) => {
    if (S.districts[k]) return;
    const c = [[C, C], [C + 8, C], [C, C + 8], [C - 8, C], [C, C - 8]][k], p = iso(c[0] + 0.5, c[1] + 0.5), s = toScreen(p.x, p.y - 30);
    const w = label(s.x, s.y, `🔒 ${D.name} · ${fmt(D.cost)} ⭐`, S.pts >= D.cost ? '#159a66' : 'rgba(12,17,40,.85)');
    lockLabels.push({x: s.x, y: s.y, w, k});
  });
  FX.drawScreen(ctx, dt);
  Game.emit('drawScreen', {ctx, dt});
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
