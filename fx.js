'use strict';
/* fx.js – Helden-Figuren, Einsatzort-Effekte, Partikel, Punktzahlen (Helden-&-Effekte-Agent)
   Alles selbst mit Canvas gezeichnet. Kein ctx.filter, kein shadowBlur (Safari/Performance). */
const pops = [], parts = [];
const FX_MAX_PARTS = 380, FX_MAX_POPS = 18, TAU = Math.PI * 2;

// ---------------------------------------------------------------- kleine Helfer
const fxLerp = (a, b, t) => a + (b - a) * t;
function fxEaseBack(t) { const c = 1.9; t = clamp(t, 0, 1) - 1; return 1 + (c + 1) * t * t * t + c * t * t; }
function fxHash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function fxRR(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function fxStar(c, x, y, r, rot, n, inner) {
  n = n || 5; inner = inner || 0.45; c.beginPath();
  for (let k = 0; k < n * 2; k++) { const a = rot + k * Math.PI / n - Math.PI / 2, rr = k % 2 ? r * inner : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath();
}
function fxGlow(c, x, y, r, col, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, fxRgba(col, a)); g.addColorStop(1, fxRgba(col, 0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
const fxRgbCache = {};
function fxRgba(hex, a) {
  let v = fxRgbCache[hex];
  if (!v) { const n = parseInt(hex.slice(1), 16); v = fxRgbCache[hex] = (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255); }
  return 'rgba(' + v + ',' + a.toFixed(3) + ')';
}
function fxDiamond(gx, gy, inset, lift) { // Raute eines Feldes (wie in render.js, hier eigenständig)
  const a = iso(gx, gy), b = iso(gx + 1, gy), c2 = iso(gx + 1, gy + 1), d = iso(gx, gy + 1);
  const cx = (a.x + c2.x) / 2, cy = (a.y + c2.y) / 2, f = 1 - inset / (TW / 2);
  const p = q => ({x: cx + (q.x - cx) * f, y: cy + (q.y - cy) * f - (lift || 0)});
  return [p(a), p(b), p(c2), p(d)];
}
function fxPart(p) { if (parts.length >= FX_MAX_PARTS) return; p.t0 = p.t; parts.push(p); }

// Teilchen-Arten: dot, star (Konfetti-Stern), tw (Funkeln), ring (Druckwelle), smoke, drop, rect (Konfetti)
function burstAt(x, y, c, n) {
  for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = 30 + Math.random() * 90;
    fxPart({k: k % 3 ? 'dot' : 'tw', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 50, g: 160, t: 0.6 + Math.random() * 0.4, c, s: 2 + Math.random() * 1.5}); }
}
function fxConfetti(x, y, cols, n) {
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, s = 60 + Math.random() * 120;
    fxPart({k: k % 3 === 0 ? 'rect' : 'star', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 190, drag: 1.6,
      t: 1 + Math.random() * 0.7, c: cols[k % cols.length], s: 2.6 + Math.random() * 2.4, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 12});
  }
}
function fxSparkle(x, y, c, n, spread) {
  for (let k = 0; k < n; k++) {
    fxPart({k: 'tw', x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 0.6,
      vx: (Math.random() - 0.5) * 14, vy: -18 - Math.random() * 30, g: 0, t: 0.7 + Math.random() * 0.9, c: k % 3 ? c : '#ffffff', s: 3 + Math.random() * 3.5, delay: Math.random() * 0.5});
  }
}
function fxRing(x, y, c, s, grow, t, lw) { fxPart({k: 'ring', x, y, vx: 0, vy: 0, g: 0, t: t || 0.6, c, s, grow, lw: lw || 3}); }

// ---------------------------------------------------------------- Helden-Figuren
const heroFx = HEROES.map(() => ({trail: [], ox: 0, oy: 0, last: -1, bolt: null, boltT: 0, spark: 0}));
// Seite, auf der der Held am Einsatzort schwebt (die der Zentrale zugewandte Seite)
function fxHeroSide(inc) { const a = iso(HQ_POS.x, HQ_POS.y), b = iso(inc.gx + 0.5, inc.gy + 0.5); return b.x >= a.x ? -1 : 1; }
function fxIncGeo(inc) {
  const t = tiles[inc.gy][inc.gx], p = iso(inc.gx + 0.5, inc.gy + 0.5), bh = t.h || 20, ins = t.inset || 6;
  return {t, p, bh, ins, g: fxDiamond(inc.gx, inc.gy, ins, 0), r: fxDiamond(inc.gx, inc.gy, ins, bh)};
}
// Zielpunkt für die Heldenkraft je Notruf-Art
function fxTarget(inc) {
  const G = fxIncGeo(inc), s = fxHeroSide(inc), p = G.p;
  switch (inc.type) {
    case 0: { const tr = fxCatTree(G, s); return {x: tr.x + 4 * s, y: tr.y - 24}; }
    case 1: { const r = fxRoadSpot(inc) || {x: G.g[2].x + 2 * s, y: G.g[2].y + 9}; return {x: r.x, y: r.y - 3}; }
    case 2: { const v = fxBurglarPos(G, s, 0); return {x: v.x, y: v.y - 12}; }
    case 4: return {x: p.x, y: G.g[2].y - 4};
    case 5: { const v = fxVillainPos(G, -s, inc); return {x: v.x, y: v.y}; }
    case 6: { const m = fxMeteorPos(G, s, inc); return {x: m.x, y: m.y - 4}; }
    case 7: { const w = fxWaterSpot(inc); if (w) return {x: w.x, y: w.y - 6}; break; }
    case 8: { const r = fxRoadSpot(inc) || {x: G.g[2].x + 2 * s, y: G.g[2].y + 9}; return {x: r.x, y: r.y - 6}; }
    case 10: return {x: p.x + 26 * s, y: p.y - G.bh - 14};
  }
  return {x: p.x, y: p.y - G.bh * 0.82};
}

function fxEmblem(c, type) { // kleines Emblem, Mittelpunkt 0,0, Radius ~1.9, weiß
  c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = 0.7; c.lineCap = 'round'; c.beginPath();
  switch (type) {
    case 'bolt': c.moveTo(0.4, -1.9); c.lineTo(-1.1, 0.25); c.lineTo(0, 0.25); c.lineTo(-0.5, 1.9); c.lineTo(1.1, -0.4); c.lineTo(0, -0.4); c.closePath(); c.fill(); break;
    case 'mountain': c.moveTo(-1.8, 1.2); c.lineTo(-0.5, -1.3); c.lineTo(0.2, 0); c.lineTo(0.8, -0.7); c.lineTo(1.8, 1.2); c.closePath(); c.fill(); break;
    case 'wave': c.moveTo(-1.7, 0.4); c.quadraticCurveTo(-0.85, -1, 0, 0.4); c.quadraticCurveTo(0.85, 1.6, 1.7, 0.2); c.stroke(); break;
    case 'flame': c.moveTo(0, -1.9); c.bezierCurveTo(1.6, -0.5, 1.5, 1.5, 0, 1.9); c.bezierCurveTo(-1.5, 1.5, -1.3, -0.2, -0.3, -0.6); c.closePath(); c.fill(); break;
    case 'rings': c.arc(0, 0, 0.6, 0, TAU); c.fill(); c.beginPath(); c.arc(0, 0, 1.6, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(0, 0, 1.6, Math.PI - 0.9, Math.PI + 0.9); c.stroke(); break;
    case 'snow': for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.moveTo(Math.cos(a) * 1.8, Math.sin(a) * 1.8); c.lineTo(-Math.cos(a) * 1.8, -Math.sin(a) * 1.8); } c.stroke(); break;
    case 'hourglass': c.moveTo(-1.3, -1.8); c.lineTo(1.3, -1.8); c.lineTo(0, 0); c.lineTo(1.3, 1.8); c.lineTo(-1.3, 1.8); c.lineTo(0, 0); c.closePath(); c.fill(); break;
    case 'star': fxStar(c, 0, 0.1, 2, 0, 5, 0.45); c.fill(); break;
    case 'spiral': c.arc(0, 0, 1.4, 0, Math.PI * 1.6); c.stroke(); c.beginPath(); c.arc(0, 0, 0.6, 0, TAU); c.fill(); break;
    case 'moon': c.arc(0, 0, 1.8, 0.6, TAU - 0.6); c.arc(0.9, 0, 1.3, TAU - 1.1, 1.1, true); c.closePath(); c.fill(); break;
  }
}
function fxLimb(c, x1, y1, x2, y2, w, col) {
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(14,16,38,.55)'; c.lineWidth = w + 1.2; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
const OUT = 'rgba(14,16,38,.6)';

// Figur in lokalen Koordinaten (nach rechts schauend, aufrecht; Kopf oben, Füße unten ~ -16…+14)
function fxFigure(c, i, pose, armAng, lean) {
  const H0 = HEROES[i], fly = pose === 'fly', tt = time + i * 1.7;
  const suit = H0.c1, suitD = shade(H0.c1, -0.3), acc = H0.c2;
  // --- Umhang (hinter allem)
  const w1 = Math.sin(tt * (fly ? 13 : 5)) * (fly ? 2.2 : 1.2), w2 = Math.sin(tt * (fly ? 13 : 5) + 1.6) * (fly ? 2.6 : 1.4);
  const capeC = H0.hair === 'hood' ? '#1b1b2f' : shade(acc, -0.12);
  let g = c.createLinearGradient(0, -7, -10, 15); g.addColorStop(0, capeC); g.addColorStop(1, shade(capeC, -0.4));
  c.fillStyle = g; c.strokeStyle = OUT; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(3, -6.6); c.quadraticCurveTo(-1, -8, -4.8, -6);
  c.bezierCurveTo(-8, -1 + w1 * 0.4, -11 + w1, 7, -13 + w2, 15);
  c.quadraticCurveTo(-10, 13.5 + w1, -7.5, 16 + w2 * 0.5); c.quadraticCurveTo(-5, 13.5 - w1 * 0.3, -2, 15);
  c.quadraticCurveTo(0, 6, 2.5, -1); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(-3, -4); c.quadraticCurveTo(-7, 4, -9.5 + w2 * 0.5, 13); c.stroke();
  // --- hinterer Arm
  const sh = {x: -2.6, y: -5.2}, sf = {x: 2.8, y: -5.4};
  let a2 = fly ? 1.95 : armAng + 0.18, l2 = fly ? 7 : 7.5;
  fxLimb(c, sh.x, sh.y, sh.x + Math.cos(a2) * l2, sh.y + Math.sin(a2) * l2, 2.6, suitD);
  c.fillStyle = shade(acc, -0.2); c.beginPath(); c.arc(sh.x + Math.cos(a2) * l2, sh.y + Math.sin(a2) * l2, 1.6, 0, TAU); c.fill();
  // --- Beine
  const kick = fly ? Math.sin(tt * 7) * 1.2 : Math.sin(tt * 3) * 0.6;
  fxLimb(c, -1.4, 3.2, -3.4 + kick, 12.6, 2.7, suitD);
  fxLimb(c, -3.1 + kick * 0.9, 10.2, -3.5 + kick, 13, 2.9, shade(acc, -0.25));
  fxLimb(c, 1.3, 3.2, 0.2 - kick * 0.6, 13, 2.9, shade(suit, -0.12));
  fxLimb(c, 0.4 - kick * 0.5, 10.4, 0.2 - kick * 0.6, 13.3, 3.1, acc);
  // --- Körper
  g = c.createLinearGradient(-5, -6, 5, 4); g.addColorStop(0, shade(suit, -0.18)); g.addColorStop(0.55, suit); g.addColorStop(1, shade(suit, 0.25));
  c.fillStyle = g; c.strokeStyle = OUT; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(-4.6, -5.4); c.quadraticCurveTo(0, -7.6, 4.8, -5.6); c.quadraticCurveTo(5, -1, 3.2, 3.6);
  c.quadraticCurveTo(0, 4.6, -3.2, 3.6); c.quadraticCurveTo(-5, -1, -4.6, -5.4); c.closePath(); c.fill(); c.stroke();
  // Glanzlicht Brust, Seitenstreifen, Gürtel
  c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.ellipse(2.2, -3.6, 1.6, 2.4, -0.4, 0, TAU); c.fill();
  c.strokeStyle = acc; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-4.2, -4.4); c.quadraticCurveTo(-4.2, 0, -2.8, 3.2); c.stroke();
  c.fillStyle = shade(acc, -0.1); c.fillRect(-3.3, 2, 6.6, 1.6);
  c.fillStyle = '#ffe9a6'; c.fillRect(-0.6, 2.1, 1.6, 1.4);
  // Emblem
  c.save(); c.translate(1, -2.4);
  c.fillStyle = shade(suit, -0.45); c.beginPath(); c.arc(0, 0, 2.9, 0, TAU); c.fill();
  c.strokeStyle = acc; c.lineWidth = 0.7; c.stroke();
  c.scale(0.95, 0.95); fxEmblem(c, H0.emblem); c.restore();
  // --- vorderer Arm (vor dem Körper, hinter dem Kopf)
  const a1 = fly ? 0.12 - lean + Math.sin(tt * 4) * 0.05 : armAng, l1 = fly ? 9 : 8.5;
  const hx = sf.x + Math.cos(a1) * l1, hy = sf.y + Math.sin(a1) * l1;
  fxLimb(c, sf.x, sf.y, hx, hy, 2.8, suit);
  c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(sf.x + 0.3, sf.y - 0.6, 1.4, 0, TAU); c.fill();
  c.fillStyle = acc; c.strokeStyle = OUT; c.lineWidth = 0.7; c.beginPath(); c.arc(hx, hy, 1.9, 0, TAU); c.fill(); c.stroke();
  // --- Kopf (etwas größer – liest sich auf der Karte besser)
  c.save(); c.translate(1, -7); c.scale(1.16, 1.16); c.translate(-1, 7); fxHead(c, H0, tt, fly); c.restore();
  return {x: hx + Math.cos(a1) * 1.5, y: hy + Math.sin(a1) * 1.5};
}
function fxHead(c, H0, tt, fly) {
  const hx = 1, hy = -11.2, r = 4.5, hc = H0.hc, hood = H0.hair === 'hood';
  // Haare hinter dem Kopf
  if (H0.hair === 'long') {
    const w = Math.sin(tt * (fly ? 11 : 4)) * (fly ? 1.6 : 0.8);
    c.fillStyle = shade(hc, -0.15); c.strokeStyle = OUT; c.lineWidth = 0.7;
    c.beginPath(); c.moveTo(hx - 1, hy - 4); c.bezierCurveTo(hx - 7, hy - 3, hx - 9 + w, hy + 5, hx - 11 + w, hy + 10);
    c.quadraticCurveTo(hx - 6, hy + 7 + w, hx - 2, hy + 4); c.closePath(); c.fill(); c.stroke();
  }
  if (hood) {
    c.fillStyle = hc; c.strokeStyle = OUT; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(hx + 4.8, hy - 2.5); c.bezierCurveTo(hx + 4, hy - 8.5, hx - 6, hy - 8.5, hx - 6.6, hy - 1);
    c.quadraticCurveTo(hx - 7, hy + 4, hx - 4, hy + 6.5); c.lineTo(hx + 3, hy + 5); c.closePath(); c.fill(); c.stroke();
  }
  // Hals + Gesicht
  c.fillStyle = shade(H0.skin, -0.2); c.fillRect(hx - 1.6, hy + 3, 3.2, 2.6);
  const g = c.createRadialGradient(hx + 1.6, hy - 1.8, 0.5, hx, hy, r + 0.5);
  g.addColorStop(0, shade(H0.skin, 0.18)); g.addColorStop(0.7, H0.skin); g.addColorStop(1, shade(H0.skin, -0.2));
  c.fillStyle = g; c.strokeStyle = OUT; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(hx - 4.2, hy - 1); c.bezierCurveTo(hx - 4.4, hy - 6, hx + 4.6, hy - 6.2, hx + 4.6, hy - 0.8);
  c.quadraticCurveTo(hx + 5.3, hy + 1.2, hx + 4.4, hy + 2); c.quadraticCurveTo(hx + 3, hy + 4.8, hx, hy + 4.4);
  c.quadraticCurveTo(hx - 4, hy + 3.4, hx - 4.2, hy - 1); c.closePath(); c.fill(); c.stroke();
  // Ohr
  c.fillStyle = shade(H0.skin, -0.12); c.beginPath(); c.ellipse(hx - 1.4, hy + 0.2, 1, 1.4, 0, 0, TAU); c.fill();
  // Augen / Maske
  if (hood) {
    c.fillStyle = H0.mask || '#0a0a14'; c.beginPath(); c.ellipse(hx + 1.8, hy - 0.2, 3.2, 2.3, 0, 0, TAU); c.fill();
    c.fillStyle = H0.c2; c.beginPath(); c.ellipse(hx + 1.4, hy - 0.4, 0.9, 0.45, 0, 0, TAU); c.ellipse(hx + 3.6, hy - 0.4, 0.8, 0.45, 0, 0, TAU); c.fill();
    fxGlow(c, hx + 2.4, hy - 0.4, 3.2, H0.c2, 0.45);
  } else {
    if (H0.mask) {
      c.fillStyle = H0.mask; c.beginPath(); c.moveTo(hx - 1, hy - 1.8); c.quadraticCurveTo(hx + 2.5, hy - 3, hx + 5.2, hy - 1.6);
      c.lineTo(hx + 5, hy + 0.6); c.quadraticCurveTo(hx + 2.5, hy + 1.2, hx - 1, hy + 0.4); c.closePath(); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(hx + 1.9, hy - 0.6, 0.95, 0.6, 0, 0, TAU); c.ellipse(hx + 4.1, hy - 0.6, 0.75, 0.55, 0, 0, TAU); c.fill();
    } else {
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(hx + 1.9, hy - 0.6, 0.9, 0.75, 0, 0, TAU); c.ellipse(hx + 4.1, hy - 0.6, 0.7, 0.7, 0, 0, TAU); c.fill();
      c.fillStyle = '#1d2340'; c.beginPath(); c.arc(hx + 2.2, hy - 0.5, 0.5, 0, TAU); c.arc(hx + 4.3, hy - 0.5, 0.45, 0, TAU); c.fill();
      c.strokeStyle = shade(hc, -0.2); c.lineWidth = 0.55; c.beginPath(); c.moveTo(hx + 1, hy - 2); c.lineTo(hx + 2.8, hy - 2.3); c.moveTo(hx + 3.6, hy - 2.3); c.lineTo(hx + 4.8, hy - 2); c.stroke();
    }
    c.strokeStyle = shade(H0.skin, -0.45); c.lineWidth = 0.55; c.beginPath(); c.moveTo(hx + 2.4, hy + 2.4); c.quadraticCurveTo(hx + 3.4, hy + 3, hx + 4.1, hy + 2.2); c.stroke();
  }
  if (hood) { // Kapuze vorn über dem Gesicht, mit Gesichtsöffnung
    c.fillStyle = hc; c.strokeStyle = OUT; c.lineWidth = 0.8; c.beginPath();
    c.ellipse(hx - 0.4, hy - 0.6, 6, 6.3, 0, 0, TAU); c.moveTo(hx + 5.6, hy + 0.2); c.ellipse(hx + 2.2, hy + 0.2, 3.4, 3.9, 0, 0, TAU, true);
    c.fill('evenodd'); c.stroke();
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(hx + 1.9, hy - 2.4, 3.2, 1.4, 0, 0, TAU); c.fill();
    c.fillStyle = shade(hc, 0.25); c.beginPath(); c.moveTo(hx - 5.8, hy - 3); c.quadraticCurveTo(hx - 3, hy - 7.6, hx + 2, hy - 6.6); c.quadraticCurveTo(hx - 3, hy - 6, hx - 5.8, hy - 3); c.fill();
  }
  // Frisur
  c.fillStyle = hc; c.strokeStyle = OUT; c.lineWidth = 0.7;
  const cap = () => { c.beginPath(); c.moveTo(hx + 4.9, hy - 1.6); c.bezierCurveTo(hx + 5, hy - 7.2, hx - 5.2, hy - 7.6, hx - 5, hy + 0.5);
    c.quadraticCurveTo(hx - 4.4, hy + 2.6, hx - 2.6, hy + 2.8); c.quadraticCurveTo(hx - 2.4, hy - 1, hx - 0.4, hy - 2.2);
    c.quadraticCurveTo(hx + 2, hy - 3.4, hx + 4.9, hy - 1.6); c.closePath(); };
  switch (H0.hair) {
    case 'spiky':
      c.beginPath(); const sp = [[-5, -1], [-7.6, -4], [-4.6, -4.6], [-6.4, -8.4], [-2.4, -6.6], [-2, -10.4], [0.8, -7.2], [2.6, -10.2], [3.6, -6.6], [6.4, -7.6], [5, -3.2], [5.2, -1.4]];
      c.moveTo(hx + sp[0][0], hy + sp[0][1]); sp.forEach(q => c.lineTo(hx + q[0], hy + q[1])); c.quadraticCurveTo(hx + 1, hy - 3, hx - 0.5, hy - 2); c.lineTo(hx - 2.6, hy + 2.6); c.closePath(); c.fill(); c.stroke();
      break;
    case 'helmet': {
      const gg = c.createLinearGradient(hx, hy - 7, hx, hy + 2); gg.addColorStop(0, shade(hc, 0.3)); gg.addColorStop(1, shade(hc, -0.2));
      c.fillStyle = gg; c.beginPath(); c.moveTo(hx + 5.3, hy - 1.2); c.bezierCurveTo(hx + 5.4, hy - 8, hx - 5.8, hy - 8.4, hx - 5.4, hy + 1);
      c.lineTo(hx - 5, hy + 3.4); c.lineTo(hx - 2.2, hy + 3.2); c.lineTo(hx - 1.8, hy - 1.2); c.lineTo(hx + 5.3, hy - 1.2); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = H0.c2; c.beginPath(); c.moveTo(hx - 1.6, hy - 2.8); c.lineTo(hx + 5.4, hy - 2.8); c.lineTo(hx + 5.3, hy - 1.2); c.lineTo(hx - 1.8, hy - 1.2); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(hx + 0.5, hy - 5.6, 2.2, 0.9, -0.2, 0, TAU); c.fill();
      break; }
    case 'flame': {
      cap(); c.fill(); c.stroke();
      for (let k = 0; k < 4; k++) {
        const fx0 = hx - 4 + k * 2.4, fl = 3.5 + Math.sin(tt * 12 + k * 2) * 1.2 + (k === 1 ? 1.5 : 0);
        c.fillStyle = k % 2 ? '#ffb02e' : hc; c.beginPath(); c.moveTo(fx0 - 1.6, hy - 4.4 + k * 0.3);
        c.quadraticCurveTo(fx0 - 2.4, hy - 6 - fl, fx0 - 3.5 - (fly ? 2 : 0), hy - 6.4 - fl); c.quadraticCurveTo(fx0 + 0.5, hy - 6 - fl * 0.5, fx0 + 1.6, hy - 4.6); c.closePath(); c.fill();
      }
      c.fillStyle = '#ffe066'; c.beginPath(); c.ellipse(hx, hy - 5, 2.2, 1, -0.2, 0, TAU); c.fill();
      break; }
    case 'bob':
      cap(); c.fill(); c.stroke();
      c.fillStyle = hc; c.beginPath(); c.moveTo(hx - 5, hy - 1); c.quadraticCurveTo(hx - 5.8, hy + 4, hx - 3, hy + 4.8); c.lineTo(hx - 0.6, hy + 4.2); c.lineTo(hx - 1, hy - 1.6); c.closePath(); c.fill(); c.stroke();
      break;
    case 'bun':
      c.beginPath(); c.arc(hx - 3.4, hy - 5.4, 2.5, 0, TAU); c.fill(); c.stroke(); cap(); c.fill(); c.stroke();
      break;
    case 'hood': break;
    default: cap(); c.fill(); c.stroke();
  }
  if (!hood && H0.hair !== 'helmet') { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 0.8; c.beginPath(); c.arc(hx - 0.4, hy - 1.6, 3.6, -2.4, -1.4); c.stroke(); }
}

// Heldenkräfte beim Einsatz (Weltkoordinaten) – von der Hand H zum Ziel T
function fxPower(c, i, H, T, dt, st) {
  const H0 = HEROES[i], tt = time, dx = T.x - H.x, dy = T.y - H.y, dist = Math.hypot(dx, dy) || 1, nx = -dy / dist, ny = dx / dist;
  const ang = Math.atan2(dy, dx);
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  switch (H0.emblem) {
    case 'bolt': { // Volta – Blitze
      st.boltT -= dt;
      if (!st.bolt || st.boltT <= 0) { st.boltT = 0.06; st.bolt = []; const n = 7;
        for (let k = 0; k <= n; k++) { const u = k / n, o = (k === 0 || k === n) ? 0 : (Math.random() - 0.5) * 11; st.bolt.push([u, o]); }
        st.branch = 2 + Math.floor(Math.random() * 4); }
      const pts = st.bolt.map(q => ({x: H.x + dx * q[0] + nx * q[1], y: H.y + dy * q[0] + ny * q[1]}));
      const path = () => { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k].x, pts[k].y); };
      c.globalCompositeOperation = 'lighter';
      path(); c.strokeStyle = fxRgba(H0.c2, 0.35); c.lineWidth = 7; c.stroke();
      path(); c.strokeStyle = H0.c1; c.lineWidth = 2.6; c.stroke();
      path(); c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.stroke();
      const b = pts[st.branch]; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + nx * 8 + dx * 0.06, b.y + ny * 8 + dy * 0.06); c.lineTo(b.x + nx * 11 + dx * 0.15, b.y + ny * 13 + dy * 0.15);
      c.strokeStyle = H0.c1; c.lineWidth = 1.3; c.stroke();
      fxGlow(c, T.x, T.y, 14 + Math.random() * 4, H0.c1, 0.55); fxGlow(c, H.x, H.y, 7, H0.c2, 0.6);
      if (Math.random() < dt * 25) fxPart({k: 'dot', x: T.x, y: T.y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 90, g: 260, t: 0.35, c: Math.random() < 0.5 ? '#fff6b0' : H0.c1, s: 1.4});
      break; }
    case 'wave': { // Aqualis – Wasserstrahl
      const cx = (H.x + T.x) / 2, cy = Math.min(H.y, T.y) - 18;
      const curve = () => { c.beginPath(); c.moveTo(H.x, H.y); c.quadraticCurveTo(cx, cy, T.x, T.y); };
      curve(); c.strokeStyle = 'rgba(30,110,220,.55)'; c.lineWidth = 6.5; c.stroke();
      curve(); c.strokeStyle = '#4fb8ff'; c.lineWidth = 4; c.stroke();
      curve(); c.strokeStyle = 'rgba(220,250,255,.95)'; c.lineWidth = 1.4; c.setLineDash([3, 6]); c.lineDashOffset = -tt * 70; c.stroke(); c.setLineDash([]);
      for (let k = 0; k < 6; k++) { const u = (tt * 2.5 + k / 6) % 1, a = ang + (fxHash(k + Math.floor(tt * 2.5 + k / 6)) - 0.5) * 2.4 - Math.PI;
        c.fillStyle = `rgba(180,235,255,${(1 - u).toFixed(2)})`; c.beginPath(); c.arc(T.x + Math.cos(a) * u * 14, T.y + Math.sin(a) * u * 8 - u * 6 + u * u * 12, 1.6 * (1 - u * 0.5), 0, TAU); c.fill(); }
      fxGlow(c, T.x, T.y, 10, '#bfefff', 0.6);
      break; }
    case 'snow': { // Frostwacht – Eisstrahl
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = 'rgba(120,200,255,.35)'; c.lineWidth = 8; c.beginPath(); c.moveTo(H.x, H.y); c.lineTo(T.x, T.y); c.stroke();
      c.strokeStyle = 'rgba(210,245,255,.9)'; c.lineWidth = 2.4; c.stroke();
      c.globalCompositeOperation = 'source-over';
      for (let k = 0; k < 5; k++) { const u = (tt * 1.4 + k / 5) % 1, x = H.x + dx * u + nx * Math.sin(tt * 6 + k) * 3, y = H.y + dy * u + ny * Math.sin(tt * 6 + k) * 3, r = 2.2;
        c.strokeStyle = '#ffffff'; c.lineWidth = 0.9; c.beginPath();
        for (let m = 0; m < 3; m++) { const a = m * Math.PI / 3 + tt * 3; c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x - Math.cos(a) * r, y - Math.sin(a) * r); } c.stroke(); }
      // Eiskristalle am Ziel
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.55, L = 6 + fxHash(k) * 6;
        const g = c.createLinearGradient(T.x, T.y, T.x + Math.cos(a) * L, T.y + Math.sin(a) * L); g.addColorStop(0, 'rgba(160,220,255,.9)'); g.addColorStop(1, 'rgba(240,252,255,.95)');
        c.fillStyle = g; c.beginPath(); c.moveTo(T.x + Math.cos(a + 1.6) * 1.8, T.y + Math.sin(a + 1.6) * 1.8); c.lineTo(T.x + Math.cos(a) * L, T.y + Math.sin(a) * L); c.lineTo(T.x + Math.cos(a - 1.6) * 1.8, T.y + Math.sin(a - 1.6) * 1.8); c.closePath(); c.fill(); }
      fxGlow(c, H.x, H.y, 7, '#c8f0ff', 0.7);
      break; }
    case 'flame': { // Pyra – Feuerstrahl
      c.globalCompositeOperation = 'lighter';
      const absorb = st.incType === 3; // beim Hausbrand saugt Pyra die Flammen auf
      for (let k = 0; k < 12; k++) { let u = (tt * 2.4 + k / 12) % 1; if (absorb) u = 1 - u; const wob = Math.sin(tt * 9 + k * 1.7) * 3 * u;
        const x = H.x + dx * u + nx * wob, y = H.y + dy * u + ny * wob - u * u * 4, r = 1.8 + u * 5;
        const col = u < 0.3 ? '#fff2a8' : u < 0.65 ? '#ffb02e' : '#ff5a36';
        fxGlow(c, x, y, r * 1.6, col, 0.75 * (1 - u * 0.6) * (absorb ? Math.min(1, (1 - u) * 4 + 0.2) : 1)); }
      fxGlow(c, H.x, H.y, 8, '#fff2a8', 0.8);
      break; }
    case 'rings': { // Echo – Schallwellen
      for (let k = 0; k < 5; k++) { const u = (tt * 1.6 + k / 5) % 1, r = 4 + u * dist, al = Math.min(1, u * 5) * (1 - u * 0.7);
        c.strokeStyle = fxRgba(H0.c2, 0.35 * al); c.lineWidth = 6; c.beginPath(); c.arc(H.x, H.y, r, ang - 0.5, ang + 0.5); c.stroke();
        c.strokeStyle = fxRgba(k % 2 ? '#ffffff' : H0.c2, 0.95 * al); c.lineWidth = 2.2; c.stroke(); }
      const sh = Math.sin(tt * 40) * 1.2;
      c.strokeStyle = fxRgba(H0.c2, 0.8); c.lineWidth = 1.2;
      for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(T.x - 6 + sh, T.y + k * 4); c.lineTo(T.x - 3 + sh, T.y + k * 4 - 1); c.moveTo(T.x + 3 - sh, T.y + k * 4 - 1); c.lineTo(T.x + 6 - sh, T.y + k * 4); c.stroke(); }
      fxGlow(c, H.x, H.y, 7, H0.c2, 0.6);
      break; }
    case 'mountain': { // Asker – Steinbrocken
      for (let k = 0; k < 3; k++) { const u = (tt * 1.2 + k / 3) % 1, x = H.x + dx * u, y = H.y + dy * u - Math.sin(u * Math.PI) * 16, s = 2.6 + fxHash(k) * 1.5;
        c.save(); c.translate(x, y); c.rotate(tt * 5 + k); c.fillStyle = '#8b8f9e'; c.strokeStyle = '#4a4d5a'; c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(-s, -s * 0.4); c.lineTo(-s * 0.3, -s); c.lineTo(s, -s * 0.6); c.lineTo(s * 0.8, s * 0.7); c.lineTo(-s * 0.5, s); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(-s * 0.6, -s * 0.4); c.lineTo(-s * 0.2, -s * 0.8); c.lineTo(s * 0.4, -s * 0.5); c.closePath(); c.fill(); c.restore();
        if (u > 0.92 && Math.random() < 0.5) fxPart({k: 'smoke', x: T.x, y: T.y, vx: (Math.random() - 0.5) * 30, vy: -10, g: 0, t: 0.6, c: '#c9b9a0', s: 3}); }
      for (let k = 0; k < 3; k++) { const a = tt * 4 + k * TAU / 3; c.fillStyle = '#a3a7b8'; c.beginPath(); c.arc(H.x + Math.cos(a) * 5, H.y + Math.sin(a) * 2.5, 1.2, 0, TAU); c.fill(); }
      break; }
    case 'hourglass': { // Tempus – Zeit-Ringe
      c.strokeStyle = fxRgba(H0.c1, 0.6); c.lineWidth = 1.4; c.setLineDash([2, 4]); c.lineDashOffset = -tt * 30;
      c.beginPath(); c.moveTo(H.x, H.y); c.lineTo(T.x, T.y); c.stroke(); c.setLineDash([]);
      for (let k = 0; k < 2; k++) { const R = 9 + k * 5, rot = (k ? -1 : 1) * tt * (1.5 + k);
        c.strokeStyle = k ? H0.c2 : H0.c1; c.lineWidth = 1.6; c.beginPath(); c.ellipse(T.x, T.y, R, R * 0.55, 0, 0, TAU); c.stroke();
        c.lineWidth = 1.2; c.beginPath();
        for (let m = 0; m < 12; m++) { const a = rot + m * TAU / 12, l = m % 3 ? 1.5 : 3; c.moveTo(T.x + Math.cos(a) * R, T.y + Math.sin(a) * R * 0.55); c.lineTo(T.x + Math.cos(a) * (R - l), T.y + Math.sin(a) * (R - l) * 0.55); } c.stroke(); }
      c.strokeStyle = '#fff'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(T.x, T.y); c.lineTo(T.x + Math.cos(-tt * 6) * 7, T.y + Math.sin(-tt * 6) * 3.8); c.moveTo(T.x, T.y); c.lineTo(T.x + Math.cos(-tt * 0.8) * 4.5, T.y + Math.sin(-tt * 0.8) * 2.5); c.stroke();
      c.strokeStyle = fxRgba(H0.c2, 0.8); c.lineWidth = 1; c.beginPath(); c.arc(H.x, H.y, 4 + Math.sin(tt * 5), 0, TAU); c.stroke();
      fxGlow(c, T.x, T.y, 16, H0.c2, 0.25);
      break; }
    case 'star': { // Nova – Licht
      c.globalCompositeOperation = 'lighter';
      const w = 7 + Math.sin(tt * 8) * 1.5, g = c.createLinearGradient(H.x, H.y, T.x, T.y);
      g.addColorStop(0, 'rgba(255,255,230,.85)'); g.addColorStop(1, fxRgba(H0.c2, 0.25));
      c.fillStyle = g; c.beginPath(); c.moveTo(H.x + nx * 1.5, H.y + ny * 1.5); c.lineTo(T.x + nx * w, T.y + ny * w); c.lineTo(T.x - nx * w, T.y - ny * w); c.lineTo(H.x - nx * 1.5, H.y - ny * 1.5); c.closePath(); c.fill();
      c.save(); c.translate(T.x, T.y); c.rotate(tt * 1.2);
      for (let k = 0; k < 8; k++) { c.rotate(TAU / 8); const L = k % 2 ? 10 : 17; c.fillStyle = 'rgba(255,240,180,.55)'; c.beginPath(); c.moveTo(0, -1.4); c.lineTo(L, 0); c.lineTo(0, 1.4); c.closePath(); c.fill(); }
      c.restore();
      fxGlow(c, T.x, T.y, 14, '#fff6c8', 0.8); fxGlow(c, H.x, H.y, 9, '#ffffff', 0.8);
      break; }
    case 'spiral': { // Nebula – Sternennebel
      c.globalCompositeOperation = 'lighter';
      fxGlow(c, T.x, T.y, 18, H0.c2, 0.45); fxGlow(c, T.x + Math.cos(tt) * 5, T.y + Math.sin(tt) * 3, 12, H0.c1, 0.4);
      for (let k = 0; k < 14; k++) { const u = (tt * 0.9 + k / 14) % 1, sw = Math.sin(u * 9 + tt * 2 + k) * 6 * (1 - u * 0.5);
        const x = H.x + dx * u + nx * sw, y = H.y + dy * u + ny * sw, s = 1 + fxHash(k) * 1.6;
        c.fillStyle = k % 3 === 0 ? '#ffffff' : k % 3 === 1 ? H0.c1 : '#b9a3ff';
        if (k % 4 === 0) { fxStar(c, x, y, s * 1.6, tt * 3, 4, 0.35); c.fill(); } else { c.beginPath(); c.arc(x, y, s * 0.7, 0, TAU); c.fill(); } }
      for (let k = 0; k < 6; k++) { const a = tt * 2 + k * TAU / 6, R = 6 + (k % 3) * 3; c.fillStyle = '#fff'; c.beginPath(); c.arc(T.x + Math.cos(a) * R, T.y + Math.sin(a) * R * 0.55, 0.8, 0, TAU); c.fill(); }
      break; }
    case 'moon': { // Omen – Schatten
      for (let k = 0; k < 3; k++) {
        const o1 = Math.sin(tt * 4 + k * 2) * 7, o2 = Math.sin(tt * 5 + k * 3) * 7;
        c.beginPath(); c.moveTo(H.x, H.y); c.bezierCurveTo(H.x + dx * 0.33 + nx * o1, H.y + dy * 0.33 + ny * o1, H.x + dx * 0.66 + nx * o2, H.y + dy * 0.66 + ny * o2, T.x + nx * (k - 1) * 3, T.y + ny * (k - 1) * 3);
        c.strokeStyle = 'rgba(16,14,32,.75)'; c.lineWidth = 3.2 - k * 0.6; c.stroke();
        c.strokeStyle = fxRgba(H0.c2, 0.6); c.lineWidth = 0.7; c.stroke(); }
      const g = c.createRadialGradient(T.x, T.y, 0, T.x, T.y, 14); g.addColorStop(0, 'rgba(10,8,24,.75)'); g.addColorStop(1, 'rgba(10,8,24,0)');
      c.fillStyle = g; c.beginPath(); c.ellipse(T.x, T.y, 14, 10, 0, 0, TAU); c.fill();
      for (let k = 0; k < 5; k++) { const a = tt * 1.5 + k * 1.3, R = 4 + (tt * 3 + k) % 8; c.fillStyle = fxRgba(H0.c2, 0.9); c.beginPath(); c.arc(T.x + Math.cos(a) * R, T.y + Math.sin(a) * R * 0.6, 0.8, 0, TAU); c.fill(); }
      break; }
  }
  c.restore();
}

// ---------------------------------------------------------------- Einsatzort-Effekte
function fxBurglarPos(G, s, run) { // Einbrecher auf der Dachecke gegenüber vom Helden
  const r = G.r, cx = (r[0].x + r[2].x) / 2, cy = (r[0].y + r[2].y) / 2, e = s < 0 ? r[1] : r[3], u = 0.62 + run * 0.16;
  return {x: fxLerp(cx, e.x, u), y: fxLerp(cy, e.y, u) - 1};
}
function fxRoadSpot(inc) { // Straßenfeld neben dem Gebäude (vorn bevorzugt) für Unfall/Krater
  if (inc._road !== undefined) return inc._road;
  let best = null;
  for (const d of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const t = tiles[inc.gy + d[1]] && tiles[inc.gy + d[1]][inc.gx + d[0]];
    if (t && t.kind === 'road') { const q = iso(inc.gx + 0.5 + d[0] * 0.85, inc.gy + 0.5 + d[1] * 0.85); best = q; break; }
  }
  return inc._road = best;
}
function fxCatTree(G, s) { const p = G.g[2]; return {x: p.x + s * 22, y: p.y + 4}; }
function fxVillainPos(G, s, inc) { return {x: G.p.x + s * 30, y: G.p.y - G.bh * 0.6 - 14 + Math.sin(time * 2.4 + inc.gx) * 3}; }
function fxMeteorPos(G, s, inc) { const r = fxRoadSpot(inc); if (r) return r; const p = G.g[2]; return {x: p.x - s * 12, y: p.y + 7}; }

function fxFlame(c, x, y, w, h, ph) { // eine weiche Flamme, Fuß bei x,y
  const f = Math.sin(time * 11 + ph) * 0.18, f2 = Math.sin(time * 7.3 + ph * 2) * 0.15, hh = h * (1 + f);
  c.fillStyle = '#ff5a24'; c.beginPath(); c.moveTo(x - w, y);
  c.bezierCurveTo(x - w * 1.1, y - hh * 0.5, x - w * 0.2 + f2 * w * 2, y - hh * 0.7, x + f2 * w * 3, y - hh);
  c.bezierCurveTo(x + w * 0.5, y - hh * 0.6, x + w * 1.15, y - hh * 0.45, x + w, y); c.closePath(); c.fill();
  c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(x - w * 0.6, y);
  c.bezierCurveTo(x - w * 0.7, y - hh * 0.35, x + f2 * w, y - hh * 0.45, x + f2 * w * 2, y - hh * 0.68);
  c.bezierCurveTo(x + w * 0.3, y - hh * 0.4, x + w * 0.7, y - hh * 0.3, x + w * 0.6, y); c.closePath(); c.fill();
  c.fillStyle = '#fff3b0'; c.beginPath(); c.ellipse(x + f2 * w, y - hh * 0.18, w * 0.32, hh * 0.2, 0, 0, TAU); c.fill();
}
function fxSmoke(c, x, y, n, I, dark, seed, spread) {
  for (let k = 0; k < n; k++) {
    const ph = (time * 0.45 + k / n + fxHash(seed + k) * 0.2) % 1, r = (3 + ph * 9) * (0.6 + 0.4 * I);
    const a = (dark ? 0.55 : 0.45) * (1 - ph) * Math.min(1, ph * 6) * I;
    c.fillStyle = dark ? `rgba(60,58,66,${a.toFixed(3)})` : `rgba(225,225,230,${a.toFixed(3)})`;
    c.beginPath(); c.arc(x + Math.sin(ph * 4 + k) * 3 + ph * (spread || 14), y - ph * 46, r, 0, TAU); c.fill();
  }
}
function fxBlueLight(c, x, y, I, phase) {
  const on = Math.sin(time * 14 + phase) > 0, col = on ? '#3d7bff' : '#ff3b4e';
  c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, x, y, 16, col, 0.55 * I); c.restore();
  c.fillStyle = col; c.beginPath(); c.arc(x, y, 1.8, 0, TAU); c.fill();
}
function fxCar(c, x, y, rot, col, dent) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 2, 8, 4, 0, 0, TAU); c.fill();
  c.fillStyle = shade(col, -0.25); fxRR(c, -7, -3, 14, 6, 2.5); c.fill();
  c.fillStyle = col; fxRR(c, -7, -4.5, 14, 6, 2.5); c.fill();
  c.fillStyle = shade(col, 0.3); fxRR(c, -3.5, -5.5, 7, 4, 1.8); c.fill();
  c.fillStyle = '#9fd6ff'; c.fillRect(1.5, -5.2, 1.6, 3.4);
  if (dent) { c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(5, -4); c.lineTo(6.5, -2); c.lineTo(5.2, -0.5); c.stroke(); }
  c.restore();
}
function fxVillainSmall(c, x, y, I, tied) {
  // kleiner Einbrecher: lila Anzug, schwarze Augenmaske, Beutesack
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 1, 5, 2, 0, 0, TAU); c.fill();
  const step = tied ? 0 : Math.sin(time * 12) * 1.6;
  fxLimb(c, -1.2, -4, -1.6 - step, 0, 2, '#3a2458'); fxLimb(c, 1.2, -4, 1.6 + step, 0, 2, '#3a2458');
  c.fillStyle = '#5b3a8c'; c.strokeStyle = OUT; c.lineWidth = 0.7; fxRR(c, -2.8, -10.5, 5.6, 7, 2); c.fill(); c.stroke();
  // Sack
  c.fillStyle = '#c9a36a'; c.beginPath(); c.ellipse(-4.2, -8, 3.2, 3.6, 0.3, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#7a5a2a'; c.font = '900 3.6px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('€', -4.2, -7.7);
  c.fillStyle = '#e8b892'; c.beginPath(); c.arc(0, -13.2, 2.9, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#1a1a24'; c.fillRect(-2.9, -14, 5.8, 1.5);
  c.fillStyle = '#2a1a40'; c.beginPath(); c.arc(0, -14, 3, Math.PI, 0); c.fill();
  if (tied) { c.strokeStyle = '#d8a54a'; c.lineWidth = 1.1;
    for (let k = 0; k < Math.ceil(tied * 4); k++) { c.beginPath(); c.ellipse(0, -9.5 + k * 1.8, 3.6, 1.2, 0, 0, TAU); c.stroke(); } }
  c.restore();
}
function fxPerson(c, x, y, col, wave) {
  c.fillStyle = col; fxRR(c, x - 1.6, y - 5.5, 3.2, 5.5, 1.4); c.fill();
  c.fillStyle = '#f1c7a1'; c.beginPath(); c.arc(x, y - 7.2, 1.7, 0, TAU); c.fill();
  c.strokeStyle = col; c.lineWidth = 1.1; c.lineCap = 'round'; const w = Math.sin(time * 9 + x) * 0.6;
  c.beginPath(); c.moveTo(x - 1.4, y - 4.6); c.lineTo(x - 3.2, y - 8.2 + (wave ? w * 2 : 4)); c.moveTo(x + 1.4, y - 4.6); c.lineTo(x + 3.2, y - 8.4 - (wave ? w * 2 : -4)); c.stroke();
}

// ---------------------------------------------------------------- Notrufe der neuen Viertel (ab Version 4.1)
function fxWaterSpot(inc) { // nächstes Wasserfeld (für den Hai-Alarm), sonst null
  if (inc._water !== undefined) return inc._water;
  let best = null, bd = 99;
  for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const t = tiles[inc.gy + dy] && tiles[inc.gy + dy][inc.gx + dx];
    if (!t || t.kind !== 'water' || t.pier || t.pierFull || t.deck) continue; const d = Math.hypot(dx, dy * 1.05); if (d < bd) { bd = d; best = t; } }
  return inc._water = best ? (() => { const q = iso(best.gx + 0.5, best.gy + 0.5); return {x: q.x, y: q.y + 4}; })() : null;
}
function fxMiniPlane(c, x, y, rot, I) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(1, 4, 15, 4, 0, 0, TAU); c.fill();
  c.fillStyle = '#d9dee6'; c.beginPath(); c.moveTo(-3, -1); c.lineTo(-8, -10); c.lineTo(-4.5, -10); c.lineTo(3, -1); c.closePath(); c.fill();
  c.fillStyle = '#f6f8fb'; c.strokeStyle = OUT; c.lineWidth = 0.7; fxRR(c, -14, -3, 27, 6, 3); c.fill(); c.stroke();
  c.fillStyle = '#2f6fd6'; c.fillRect(-13, 0, 25, 1.3);
  c.fillStyle = '#26384f'; c.beginPath(); c.ellipse(10.5, -1, 2, 1.3, 0, 0, TAU); c.fill();
  c.fillStyle = '#2f6fd6'; c.beginPath(); c.moveTo(-13, -2); c.lineTo(-16, -9); c.lineTo(-12.5, -9); c.lineTo(-9, -2); c.closePath(); c.fill();
  c.fillStyle = '#c9d0da'; c.beginPath(); c.moveTo(-2, 2); c.lineTo(-7, 9); c.lineTo(-4, 9); c.lineTo(3, 2); c.closePath(); c.fill();
  c.restore();
}
function fxNewIncident(c, inc, G, s, I, k, tt, dt) {
  const p = G.p, rL = G.r, gL = G.g, cx = (rL[0].x + rL[2].x) / 2, cy = (rL[0].y + rL[2].y) / 2;
  switch (inc.type) {
    case 7: { // Hai-Alarm: Flosse kreist um einen Schwimmer im Wasser, Alarm-Flagge am Gebäude
      const w = fxWaterSpot(inc);
      c.fillStyle = '#ff3b30'; c.strokeStyle = '#6b4a35'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 18); c.stroke();
      const fl = Math.sin(time * 6) * 1.5; c.beginPath(); c.moveTo(cx, cy - 18); c.quadraticCurveTo(cx + 6, cy - 17 + fl, cx + 11, cy - 15); c.lineTo(cx, cy - 11); c.closePath(); c.fill();
      if (!w) break;
      const a = time * 1.6 + inc.gx, R = 13 * (0.6 + 0.4 * k), fx0 = w.x + Math.cos(a) * R, fy0 = w.y + Math.sin(a) * R * 0.5;
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1; c.beginPath(); c.ellipse(w.x, w.y, R, R * 0.5, 0, a - 1.2, a); c.stroke();
      if (k > 0.15) { // Schwimmer (wird beim Einsatz gerettet)
        c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.ellipse(w.x, w.y + 1, 5, 2, 0, 0, TAU); c.fill();
        c.fillStyle = '#ff6b6b'; c.beginPath(); c.ellipse(w.x, w.y, 4.6, 2.2, 0, 0, TAU); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(w.x, w.y, 2.4, 1.1, 0, 0, TAU); c.fill();
        c.fillStyle = '#f1c7a1'; c.beginPath(); c.arc(w.x, w.y - 3, 1.8, 0, TAU); c.fill();
        c.strokeStyle = '#f1c7a1'; c.lineWidth = 1; c.beginPath(); c.moveTo(w.x + 1.5, w.y - 2.5); c.lineTo(w.x + 4, w.y - 6 + Math.sin(time * 9) * 1.5); c.stroke();
      }
      c.globalAlpha = k; c.fillStyle = '#5d6f86'; c.strokeStyle = OUT; c.lineWidth = 0.6;
      const dir = Math.cos(a) > 0 ? -1 : 1; c.beginPath(); c.moveTo(fx0 - 4 * dir, fy0); c.quadraticCurveTo(fx0 - 1 * dir, fy0 - 8, fx0 + 3 * dir, fy0 - 9); c.quadraticCurveTo(fx0 + 1.5 * dir, fy0 - 4, fx0 + 3 * dir, fy0); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.moveTo(fx0 - 6 * dir, fy0 + 0.5); c.lineTo(fx0 + 5 * dir, fy0 + 0.5); c.stroke(); c.globalAlpha = 1;
      break; }
    case 8: { // Notlandung: kleines Flugzeug schräg auf der Straße, Rauch, Schaum
      const R0 = fxRoadSpot(inc) || {x: gL[2].x + 2 * s, y: gL[2].y + 9};
      fxMiniPlane(c, R0.x, R0.y - 3, -0.18 * s + Math.sin(tt * 2) * 0.02 * I, I);
      if (I > 0.1) { c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, R0.x - 8, R0.y - 4, 12, '#ff7a1a', 0.5 * I); c.restore(); fxFlame(c, R0.x - 8, R0.y - 2, 2.4 * Math.sqrt(I), 8 * I, inc.gx); }
      fxSmoke(c, R0.x - 6, R0.y - 8, 6, Math.max(0.2, I), true, inc.gx * 9, 14);
      fxBlueLight(c, R0.x + 18, R0.y + 4, Math.max(0.35, I), inc.gy);
      c.fillStyle = 'rgba(255,255,255,' + (0.6 * (1 - k)).toFixed(2) + ')'; for (let n = 0; n < 6; n++) { c.beginPath(); c.arc(R0.x - 10 + fxHash(n + inc.gx) * 20, R0.y - 2 + fxHash(n * 5) * 4, 3 + fxHash(n) * 3, 0, TAU); c.fill(); }
      break; }
    case 9: { // Laborexplosion: grüner Rauch, Blasen, kaputte leuchtende Fenster
      c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, cx, cy - 4, 34 * Math.max(0.3, I), '#5dff9a', 0.4 * I); c.restore();
      [[3, 2, 0.3], [2, 1, 0.55]].forEach((q, n) => { const a = gL[q[0]], b = gL[q[1]], wx = fxLerp(a.x, b.x, q[2]), wy = fxLerp(a.y, b.y, q[2]) - G.bh * 0.6;
        c.fillStyle = 'rgba(40,60,40,.7)'; c.beginPath(); c.moveTo(wx - 3, wy - 3); c.lineTo(wx + 1, wy - 4); c.lineTo(wx + 3, wy + 1); c.lineTo(wx - 1, wy + 3); c.closePath(); c.fill();
        c.fillStyle = 'rgba(120,255,160,' + (0.7 * I).toFixed(2) + ')'; c.beginPath(); c.arc(wx, wy - 0.5, 1.8, 0, TAU); c.fill(); });
      for (let n = 0; n < 7; n++) { const ph = (time * 0.5 + n / 7) % 1, r = (4 + ph * 10) * (0.5 + 0.5 * I);
        c.fillStyle = `rgba(${110 + n * 6},${220 - n * 4},${120},${(0.5 * (1 - ph) * Math.min(1, ph * 5) * I).toFixed(3)})`; c.beginPath(); c.arc(cx + Math.sin(ph * 5 + n) * 4 + ph * 10, cy - 4 - ph * 44, r, 0, TAU); c.fill(); }
      if (I > 0.2 && Math.random() < dt * 10 * I) fxPart({k: 'dot', x: cx + (Math.random() - 0.5) * 14, y: cy - 4, vx: (Math.random() - 0.5) * 20, vy: -30 - Math.random() * 20, g: -10, t: 0.8, c: Math.random() < 0.5 ? '#9dffc0' : '#e2ffe9', s: 1.6});
      break; }
    case 10: { // Raketen-Fehlstart: Rakete trudelt über dem Gebäude, Funken und Rauchspirale
      const ang = (1 - k) * 0 + Math.sin(tt * 2.2) * 0.6 * k, ox = p.x + 26 * s + Math.sin(tt * 1.7) * 6 * k, oy = p.y - G.bh - 14 + Math.cos(tt * 2.3) * 4 * k + (1 - k) * 8;
      for (let n = 0; n < 8; n++) { const ph = (time * 0.7 + n / 8) % 1, a2 = ph * 7 + n;
        c.fillStyle = `rgba(230,232,238,${(0.55 * (1 - ph) * Math.min(1, ph * 6) * I).toFixed(3)})`; c.beginPath(); c.arc(ox + Math.cos(a2) * ph * 14, oy + 10 + ph * 26, 3 + ph * 7, 0, TAU); c.fill(); }
      c.save(); c.translate(ox, oy); c.rotate(ang);
      if (I > 0.1) { c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, 0, 12, 10, '#ffb347', 0.8 * I); c.fillStyle = 'rgba(255,220,140,.95)'; c.beginPath(); c.moveTo(-2, 8); c.quadraticCurveTo(0, 8 + 12 * I * (1 + Math.sin(time * 40) * 0.2), 2, 8); c.fill(); c.restore(); }
      c.fillStyle = '#f6f8fb'; c.strokeStyle = OUT; c.lineWidth = 0.7; fxRR(c, -2.6, -8, 5.2, 16, 2); c.fill(); c.stroke();
      c.fillStyle = '#e8573f'; c.beginPath(); c.moveTo(-2.6, -7); c.quadraticCurveTo(0, -15, 2.6, -7); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(-2.6, 4); c.lineTo(-5.5, 9); c.lineTo(-2.6, 8); c.closePath(); c.fill(); c.beginPath(); c.moveTo(2.6, 4); c.lineTo(5.5, 9); c.lineTo(2.6, 8); c.closePath(); c.fill();
      c.fillStyle = '#3a7bd5'; c.beginPath(); c.arc(0, -2, 1.3, 0, TAU); c.fill();
      c.restore();
      if (I > 0.2 && Math.random() < dt * 16 * I) fxPart({k: 'dot', x: ox, y: oy + 8, vx: (Math.random() - 0.5) * 70, vy: Math.random() * 40, g: 160, t: 0.5, c: Math.random() < 0.5 ? '#ffd23f' : '#ff8a3d', s: 1.1});
      break; }
    default: return false;
  }
  return true;
}

function fxIncident(c, inc, dt) {
  const G = fxIncGeo(inc), p = G.p, s = fxHeroSide(inc), tt = time + inc.gx * 0.37;
  const sc = toScreen(p.x, p.y - G.bh / 2), m = 160 * zoom;
  if (sc.x < -m || sc.x > W + m || sc.y < -m || sc.y > H + m) return;
  let k = 1;
  if (inc.hero >= 0) { const h = rt[inc.hero]; if (h && h.st === 'work') k = 1 - clamp(h.t / h.dur, 0, 1); }
  const age = (performance.now() - inc.born) / 1000, grow = clamp(age / 0.6, 0, 1);
  const I = k * fxEaseBack(grow) * (inc.hero < 0 && inc.life < 10 ? 1 + Math.sin(time * 8) * 0.08 : 1);
  const roofY = p.y - G.bh, gL = G.g, rL = G.r;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  switch (inc.type) {
    case 0: { // Katze im Baum
      const T = fxCatTree(G, s);
      c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(T.x, T.y, 10, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#7a5232'; c.beginPath(); c.moveTo(T.x - 2, T.y); c.lineTo(T.x - 1.2, T.y - 18); c.lineTo(T.x + 1.2, T.y - 18); c.lineTo(T.x + 2, T.y); c.closePath(); c.fill();
      c.strokeStyle = '#7a5232'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(T.x, T.y - 13); c.lineTo(T.x + s * 8, T.y - 20); c.stroke();
      const sway = Math.sin(tt * 2) * 0.8;
      [[0, -25, 10, '#3f9b4a'], [-6, -21, 7, '#378a40'], [6 * s, -22, 7.5, '#47a852'], [-2, -29, 7, '#5cbf5e'], [3, -27, 5, '#6fd06f']].forEach(q => {
        c.fillStyle = q[3]; c.beginPath(); c.arc(T.x + q[0] + sway, T.y + q[1], q[2], 0, TAU); c.fill(); });
      // Katze: auf dem Ast; beim Einsatz schwebt sie zum Helden hoch
      const lift = 1 - k, cx = T.x + s * 9 + sway, cy = T.y - 21 - lift * 14;
      c.save(); c.translate(cx, cy); c.scale(s, 1);
      const tail = Math.sin(tt * 5) * 0.6;
      c.strokeStyle = '#f08a2c'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-2.5, 0); c.quadraticCurveTo(-6, 1 + tail * 3, -6 - tail * 2, 5); c.stroke();
      c.fillStyle = '#f39a3d'; c.strokeStyle = OUT; c.lineWidth = 0.6; c.beginPath(); c.ellipse(0, -0.5, 3.6, 2.6, 0, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.arc(3, -3.6, 2.5, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(1.2, -5.2); c.lineTo(1.6, -7.6); c.lineTo(3, -5.8); c.moveTo(3.6, -5.8); c.lineTo(5, -7.4); c.lineTo(5, -5); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(4.3, -2.8, 1.3, 0.9, 0, 0, TAU); c.fill();
      c.fillStyle = '#20202a'; c.beginPath(); c.arc(2.6, -3.8, 0.45, 0, TAU); c.arc(4.4, -3.8, 0.45, 0, TAU); c.fill();
      c.restore();
      if (k > 0.5 && Math.sin(tt * 2.2) > 0.3) { c.fillStyle = 'rgba(255,255,255,.92)'; fxRR(c, cx + s * 6 - 9, cy - 16, 18, 8, 4); c.fill();
        c.fillStyle = '#c0567a'; c.font = '800 5.5px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Miau!', cx + s * 6, cy - 11.8); }
      break; }
    case 1: { // Verkehrsunfall
      const R0 = fxRoadSpot(inc) || {x: gL[2].x + 2 * s, y: gL[2].y + 9}, x = R0.x, y = R0.y;
      c.fillStyle = 'rgba(40,40,50,.25)'; c.beginPath(); c.ellipse(x, y + 2, 18, 6, 0, 0, TAU); c.fill();
      // Scherben
      c.fillStyle = 'rgba(200,235,255,.8)'; for (let n = 0; n < 6; n++) c.fillRect(x - 6 + fxHash(n + inc.gx) * 12, y + fxHash(n * 3 + inc.gy) * 5 - 1, 1.2, 1.2);
      fxCar(c, x - 7, y, 0.5 + (1 - k) * -0.3, '#ff5d6c', true);
      fxCar(c, x + 7, y - 2, -0.9 + (1 - k) * 0.4, '#3a7bd5', true);
      // Warndreieck
      c.fillStyle = '#ff3b30'; c.beginPath(); c.moveTo(x - 16, y + 6); c.lineTo(x - 13, y); c.lineTo(x - 10, y + 6); c.closePath(); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x - 14.6, y + 5); c.lineTo(x - 13, y + 2); c.lineTo(x - 11.4, y + 5); c.closePath(); c.fill();
      fxSmoke(c, x + 1, y - 4, 5, I, true, inc.gx * 7, 10);
      fxBlueLight(c, x + 14, y + 3, Math.max(0.35, I), inc.gy);
      fxBlueLight(c, x - 18, y - 4, Math.max(0.35, I), inc.gy + 2);
      if (I > 0.3 && Math.random() < dt * 8 * I) fxPart({k: 'dot', x: x + 2, y: y - 3, vx: (Math.random() - 0.5) * 50, vy: -40 - Math.random() * 30, g: 200, t: 0.4, c: '#ffd23f', s: 1});
      break; }
    case 2: { // Einbruch
      // Alarm-Licht auf dem Dach
      const al = rL[1];
      fxBlueLight(c, al.x - 3, al.y - 2, Math.max(0.3, I), inc.gx);
      c.save(); c.globalCompositeOperation = 'lighter'; const ra = time * 6;
      c.fillStyle = fxRgba('#ff3b4e', 0.22 * Math.max(0.3, I)); c.beginPath(); c.moveTo(al.x - 3, al.y - 2); c.arc(al.x - 3, al.y - 2, 26, ra, ra + 0.5); c.closePath(); c.fill(); c.restore();
      // Schurke auf dem Dach, läuft hin und her – wird beim Einsatz gefesselt
      const tied = 1 - k, V = fxBurglarPos(G, s, tied > 0 ? 0 : Math.sin(tt * 1.3));
      c.save(); c.translate(V.x, V.y); c.scale(1.3, 1.3); fxVillainSmall(c, 0, 0, I, tied); c.restore();
      break; }
    case 3: { // Hausbrand
      c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, p.x, roofY - 4, 34 * Math.max(0.2, I), '#ff7a1a', 0.45 * I); c.restore();
      const fl = [[0.5, 0.5, 1.2], [0.25, 0.4, 0.8], [0.72, 0.35, 0.9], [0.4, 0.75, 1], [0.7, 0.68, 0.75]];
      fl.forEach((q, n) => { // Punkt auf dem Dach (bilinear)
        const a = rL[0], b = rL[1], d = rL[3];
        const fx0 = a.x + (b.x - a.x) * q[0] + (d.x - a.x) * q[1], fy0 = a.y + (b.y - a.y) * q[0] + (d.y - a.y) * q[1];
        if (I > 0.05) fxFlame(c, fx0, fy0 + 1, 4.2 * q[2] * Math.sqrt(I), 16 * q[2] * I, n * 1.9 + inc.gx); });
      // Flammen aus den Fenstern
      [[3, 2, 0.35], [2, 1, 0.6]].forEach((q, n) => {
        const a = gL[q[0]], b = gL[q[1]], wx = fxLerp(a.x, b.x, q[2]), wy = fxLerp(a.y, b.y, q[2]) - G.bh * 0.55;
        c.fillStyle = 'rgba(40,20,10,.6)'; c.beginPath(); c.ellipse(wx, wy - 3, 2.6, 3.2, 0, 0, TAU); c.fill();
        if (I > 0.15) fxFlame(c, wx, wy, 2.6 * Math.sqrt(I), 9 * I, n * 3 + inc.gy); });
      fxSmoke(c, p.x, roofY - 14 * I, 7, Math.max(0.15, I), true, inc.gx * 13, 18);
      // Glut
      for (let n = 0; n < 6; n++) { const ph = (time * 0.8 + n / 6 + fxHash(n + inc.gy)) % 1;
        c.fillStyle = `rgba(255,${180 - ph * 100 | 0},60,${((1 - ph) * I).toFixed(2)})`; c.beginPath(); c.arc(p.x + Math.sin(ph * 6 + n) * 10 + (fxHash(n) - 0.5) * 16, roofY - 6 - ph * 34, 1.1, 0, TAU); c.fill(); }
      if (k < 1 && Math.random() < dt * 6) fxPart({k: 'smoke', x: p.x + (Math.random() - 0.5) * 12, y: roofY - 4, vx: 6, vy: -24, g: 0, t: 1, c: '#e9eef5', s: 4});
      break; }
    case 4: { // Überflutung
      const L = (3 + 9 * I) * grow + Math.sin(time * 1.6 + inc.gx) * 0.8 * k;
      if (L > 0.5) {
        const E = fxDiamond(inc.gx, inc.gy, -8, L), up = q => ({x: q.x, y: q.y - L});
        c.save(); c.beginPath(); c.rect(-1e5, -1e5, 2e5, 2e5);
        const s0 = up(gL[3]), s1 = up(gL[2]), s2 = up(gL[1]);
        c.moveTo(s0.x, s0.y); c.lineTo(s1.x, s1.y); c.lineTo(s2.x, s2.y); c.lineTo(rL[1].x, rL[1].y); c.lineTo(rL[0].x, rL[0].y); c.lineTo(rL[3].x, rL[3].y); c.closePath();
        c.clip('evenodd');
        const g = c.createLinearGradient(0, E[0].y, 0, E[2].y); g.addColorStop(0, 'rgba(70,160,235,.78)'); g.addColorStop(1, 'rgba(40,120,210,.85)');
        c.fillStyle = g; c.beginPath(); c.moveTo(E[0].x, E[0].y); E.forEach(q => c.lineTo(q.x, q.y)); c.closePath(); c.fill();
        // Vorderkante (Wassertiefe)
        const Eg = fxDiamond(inc.gx, inc.gy, -8, 0);
        c.fillStyle = 'rgba(30,95,180,.45)'; c.beginPath(); c.moveTo(Eg[3].x, Eg[3].y); c.lineTo(Eg[2].x, Eg[2].y); c.lineTo(Eg[1].x, Eg[1].y); c.lineTo(E[1].x, E[1].y); c.lineTo(E[2].x, E[2].y); c.lineTo(E[3].x, E[3].y); c.closePath(); c.fill();
        // Wellen
        c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1;
        for (let n = 0; n < 5; n++) { const ph = (time * 0.5 + n / 5) % 1, u = fxHash(n + inc.gx * 3), v = fxHash(n * 7 + inc.gy);
          const wx = E[3].x + (E[1].x - E[3].x) * u, wy = fxLerp(E[0].y, E[2].y, 0.25 + v * 0.6) + (u - 0.5) * 4;
          c.globalAlpha = (1 - ph) * 0.9; c.beginPath(); c.ellipse(wx, wy, 2 + ph * 7, 1 + ph * 3.5, 0, 0, TAU); c.stroke(); }
        c.globalAlpha = 1;
        // Schaum-Kante an der Hauswand
        c.strokeStyle = 'rgba(230,248,255,.85)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(s0.x, s0.y); c.lineTo(s1.x, s1.y); c.lineTo(s2.x, s2.y); c.stroke();
        // Treibgut
        const bx = fxLerp(E[3].x, E[2].x, 0.55) + Math.sin(time * 0.8 + inc.gx) * 3, by = fxLerp(E[3].y, E[2].y, 0.55) - 2 + Math.sin(time * 2) * 0.8;
        c.fillStyle = '#9a6a3a'; c.save(); c.translate(bx, by); c.rotate(0.4 + Math.sin(time) * 0.15); c.fillRect(-4, -1.2, 8, 2.4); c.restore();
        c.restore();
      }
      // Menschen auf dem Dach winken (werden beim Einsatz weniger)
      const ppl = Math.ceil(3 * k);
      for (let n = 0; n < ppl; n++) { const u = 0.3 + n * 0.22; fxPerson(c, fxLerp(rL[3].x, rL[1].x, u), fxLerp(rL[3].y, rL[1].y, u) + 1, ['#ff5d6c', '#ffd23f', '#2ecc71'][n], true); }
      break; }
    case 5: { // Schurkenangriff – eigener Schurken-Roboter „Krakon“
      const vs = -s, V = fxVillainPos(G, vs, inc), shake = (1 - k) * Math.sin(time * 40) * 1.5, fall = (1 - k) * (1 - k) * 10;
      const vx = V.x + shake, vy = V.y + fall, ro = (1 - k) * 0.5 * vs;
      c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, p.x, p.y, 30, '#ff3b4e', 0.25 + 0.15 * Math.sin(time * 6)); c.restore();
      // Risse in der Fassade
      const fa = vs < 0 ? [gL[3], gL[2]] : [gL[2], gL[1]], cxp = fxLerp(fa[0].x, fa[1].x, 0.5), cyp = fxLerp(fa[0].y, fa[1].y, 0.5) - G.bh * 0.5;
      c.strokeStyle = 'rgba(30,20,30,.65)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(cxp, cyp - 6); c.lineTo(cxp + 2, cyp - 1); c.lineTo(cxp - 1, cyp + 2); c.lineTo(cxp + 1.5, cyp + 7); c.moveTo(cxp + 2, cyp - 1); c.lineTo(cxp + 5, cyp); c.stroke();
      // Laser
      const shoot = (time * 0.9 + inc.gx * 0.13) % 1 < 0.3 && k > 0.15;
      const eye = {x: vx - vs * 0.5, y: vy - 2};
      if (shoot) { c.save(); c.globalCompositeOperation = 'lighter';
        c.strokeStyle = 'rgba(255,60,90,.45)'; c.lineWidth = 4; c.beginPath(); c.moveTo(eye.x, eye.y); c.lineTo(cxp, cyp); c.stroke();
        c.strokeStyle = '#ffd0d8'; c.lineWidth = 1.2; c.stroke(); fxGlow(c, cxp, cyp, 9, '#ff6b4e', 0.8); c.restore();
        if (Math.random() < dt * 30) fxPart({k: 'dot', x: cxp, y: cyp, vx: (Math.random() - 0.5) * 80 - vs * 30, vy: -Math.random() * 70, g: 240, t: 0.35, c: '#ffcf6b', s: 1.1}); }
      c.save(); c.translate(vx, vy); c.rotate(ro); c.globalAlpha = 0.35 + 0.65 * Math.min(1, k * 1.5 + 0.2);
      // Düsen-Flamme
      fxGlow(c, 0, 9, 7, '#7cf0ff', 0.6); c.fillStyle = '#bff6ff'; c.beginPath(); c.moveTo(-2, 6); c.lineTo(0, 11 + Math.random() * 3); c.lineTo(2, 6); c.fill();
      // Körper
      const gb = c.createRadialGradient(-2, -4, 1, 0, 0, 10); gb.addColorStop(0, '#a46bf0'); gb.addColorStop(1, '#3c1a6b');
      c.fillStyle = gb; c.strokeStyle = OUT; c.lineWidth = 0.9; c.beginPath(); c.ellipse(0, 0, 8.5, 7.5, 0, 0, TAU); c.fill(); c.stroke();
      // Hörner + Arme mit Zangen
      c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(-5, -5); c.lineTo(-7.5, -11); c.lineTo(-2.5, -6.5); c.moveTo(5, -5); c.lineTo(7.5, -11); c.lineTo(2.5, -6.5); c.fill();
      const cl = Math.sin(time * 8) * 0.4;
      [-1, 1].forEach(sd => { c.strokeStyle = '#2a1050'; c.lineWidth = 2; c.beginPath(); c.moveTo(sd * 7, 2); c.lineTo(sd * 11, 5); c.stroke();
        c.strokeStyle = '#c0c4d6'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(sd * 11, 5); c.lineTo(sd * 13, 3 - cl); c.moveTo(sd * 11, 5); c.lineTo(sd * 13, 7 + cl); c.stroke(); });
      // Visier + Auge
      c.fillStyle = '#1a0b30'; fxRR(c, -6, -3.6, 12, 4.4, 2.2); c.fill();
      c.fillStyle = shoot ? '#ffffff' : '#ff3b4e'; c.beginPath(); c.arc(-vs * 0.5 + Math.sin(time * 2) * 2, -1.4, 1.6, 0, TAU); c.fill();
      fxGlow(c, -vs * 0.5, -1.4, 5, '#ff3b4e', 0.6);
      c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(-3, -5, 3, 1.2, -0.4, 0, TAU); c.fill();
      c.restore();
      if (k < 0.6) fxSmoke(c, vx, vy - 4, 4, (0.6 - k) * 1.6, true, inc.gy * 5, 6);
      break; }
    case 6: { // Meteoriteneinschlag
      const M = fxMeteorPos(G, s, inc);
      if (age < 0.9) { // Einschlag aus dem Himmel
        const u = clamp(age / 0.7, 0, 1), mx = M.x + 90 * (1 - u) * -s, my = M.y - 160 * (1 - u);
        if (u < 1) { c.save(); c.globalCompositeOperation = 'lighter';
          const g = c.createLinearGradient(mx, my, mx - 40 * -s, my - 70); g.addColorStop(0, 'rgba(255,200,120,.9)'); g.addColorStop(1, 'rgba(255,90,40,0)');
          c.strokeStyle = g; c.lineWidth = 6; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx - 40 * -s, my - 70); c.stroke(); fxGlow(c, mx, my, 12, '#ffb347', 0.9); c.restore(); }
        if (!inc._boom && u >= 1) { inc._boom = 1; fxRing(M.x, M.y, '#ffb347', 4, 60, 0.7, 4); burstAt(M.x, M.y - 4, '#ff8a3d', 16); }
        if (u < 1) break;
      }
      // Krater
      let gk = c.createRadialGradient(M.x, M.y, 2, M.x, M.y, 22); gk.addColorStop(0, 'rgba(30,22,18,.55)'); gk.addColorStop(1, 'rgba(30,22,18,0)');
      c.fillStyle = gk; c.beginPath(); c.ellipse(M.x, M.y, 24, 12, 0, 0, TAU); c.fill();
      gk = c.createLinearGradient(0, M.y - 8, 0, M.y + 8); gk.addColorStop(0, '#8a6c55'); gk.addColorStop(1, '#5a4636');
      c.fillStyle = gk; c.beginPath(); c.ellipse(M.x, M.y, 16, 8, 0, 0, TAU); c.fill();
      gk = c.createLinearGradient(0, M.y - 5, 0, M.y + 5); gk.addColorStop(0, '#1c1511'); gk.addColorStop(1, '#4a382b');
      c.fillStyle = gk; c.beginPath(); c.ellipse(M.x, M.y + 0.6, 11.5, 5.2, 0, 0, TAU); c.fill();
      c.fillStyle = '#6e5644'; for (let n = 0; n < 6; n++) { const a = n * TAU / 6 + 0.5, rx = M.x + Math.cos(a) * 19, ry = M.y + Math.sin(a) * 9.5, rs = 1.4 + fxHash(n + inc.gx) * 1.6;
        c.beginPath(); c.moveTo(rx - rs, ry + rs * 0.5); c.lineTo(rx - rs * 0.3, ry - rs * 0.8); c.lineTo(rx + rs, ry - rs * 0.2); c.lineTo(rx + rs * 0.6, ry + rs * 0.6); c.closePath(); c.fill(); }
      const heat = I, lev = (1 - k) * 18, my = M.y - 4 - lev, ms = 1.4 - (1 - k) * 0.45;
      c.save(); c.globalCompositeOperation = 'lighter'; fxGlow(c, M.x, M.y - 2, 26, '#ff6a2a', 0.55 * heat * (0.85 + 0.15 * Math.sin(time * 5))); c.restore();
      c.save(); c.translate(M.x, my); c.scale(ms, ms); c.rotate((1 - k) * time * 2);
      c.fillStyle = '#3d3434'; c.strokeStyle = '#1e1818'; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(-7, -1); c.lineTo(-5, -6); c.lineTo(1, -7.5); c.lineTo(6.5, -4); c.lineTo(7.5, 1.5); c.lineTo(3, 5.5); c.lineTo(-4, 5); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = `rgba(255,${150 + 60 * Math.sin(time * 6) | 0},60,${(0.25 + 0.75 * heat).toFixed(2)})`; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(-5, -1); c.lineTo(-1, -2); c.lineTo(1, 2); c.lineTo(5, 1); c.moveTo(-1, -2); c.lineTo(1, -5.5); c.moveTo(1, 2); c.lineTo(-1, 4.5); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.ellipse(-2, -4, 3, 1.4, -0.3, 0, TAU); c.fill();
      c.restore();
      fxSmoke(c, M.x - 2, M.y - 6, 5, Math.max(0.2, heat), true, inc.gx * 11, 12);
      for (let n = 0; n < 7; n++) { const ph = (time * 0.9 + n / 7) % 1; c.fillStyle = `rgba(255,${200 - ph * 120 | 0},80,${((1 - ph) * heat).toFixed(2)})`;
        c.beginPath(); c.arc(M.x + (fxHash(n + inc.gx) - 0.5) * 18 + Math.sin(ph * 5 + n) * 3, M.y - 4 - ph * 30, 1.1, 0, TAU); c.fill(); }
      // Funken-Feuer am Haus
      if (heat > 0.2) { const a = gL[s < 0 ? 1 : 3], b = gL[2]; fxFlame(c, fxLerp(a.x, b.x, 0.5), fxLerp(a.y, b.y, 0.5) - 2, 3 * heat, 10 * heat, inc.gx); }
      break; }
    default: { // neue/unbekannte Notruf-Art: Warnlicht, Funken, Rauch, Schild
      if (fxNewIncident(c, inc, G, s, I, k, tt, dt)) break;
      const cx = (rL[0].x + rL[2].x) / 2, cy = (rL[0].y + rL[2].y) / 2;
      const ra = time * 5 + inc.gx;
      c.save(); c.globalCompositeOperation = 'lighter';
      fxGlow(c, cx, cy - 4, 30 * Math.max(0.3, I), '#ffb020', 0.35 * Math.max(0.3, I));
      c.fillStyle = fxRgba('#ffc84a', 0.3 * Math.max(0.3, I)); c.beginPath(); c.moveTo(cx, cy - 4); c.arc(cx, cy - 4, 34, ra, ra + 0.45); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(cx, cy - 4); c.arc(cx, cy - 4, 34, ra + Math.PI, ra + Math.PI + 0.45); c.closePath(); c.fill();
      c.restore();
      c.fillStyle = '#5a4a2a'; c.fillRect(cx - 2.4, cy - 3, 4.8, 2.4);
      c.fillStyle = Math.sin(time * 10) > 0 ? '#ffd23f' : '#ff9f1a'; c.beginPath(); c.ellipse(cx, cy - 4.6, 2.6, 2.2, 0, Math.PI, 0); c.fill();
      fxSmoke(c, cx + 4, cy - 6, 4, Math.max(0.2, I), false, inc.gx * 5 + inc.gy, 10);
      if (I > 0.2 && Math.random() < dt * 14 * I) fxPart({k: 'dot', x: cx + (Math.random() - 0.5) * 10, y: cy - 2, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 40, g: 220, t: 0.45, c: Math.random() < 0.5 ? '#ffd23f' : '#ffffff', s: 1});
      // Warnschild mit Symbol der Notruf-Art
      const T0 = TYPES && TYPES[inc.type], bob = Math.sin(time * 3 + inc.gx) * 1.5, sx = cx + 18 * s, sy = cy - 18 + bob;
      c.globalAlpha = Math.min(1, 0.3 + I);
      c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.moveTo(sx, sy - 9); c.lineTo(sx + 9, sy + 7); c.lineTo(sx - 9, sy + 7); c.closePath(); c.fill();
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#1a1d2e'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(sx, sy - 10); c.lineTo(sx + 9, sy + 6); c.lineTo(sx - 9, sy + 6); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#1a1d2e'; c.font = '900 8px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      if (T0 && T0.icon) { c.font = '7px sans-serif'; c.fillText(T0.icon, sx, sy + 1.5); } else c.fillText('!', sx, sy + 1.5);
      c.globalAlpha = 1;
      break; }
  }
  c.restore();
}

// ---------------------------------------------------------------- Partikel zeichnen
function fxDrawParts(c, dt) {
  let n = 0;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (p.delay > 0) { p.delay -= dt; parts[n++] = p; continue; }
    p.t -= dt; if (p.t <= 0) continue;
    parts[n++] = p;
    if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 0) * dt; if (p.vr) p.r += p.vr * dt;
    const life = p.t / p.t0, a = Math.min(1, p.t * 2.5);
    c.globalAlpha = a;
    switch (p.k) {
      case 'dot': c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, (p.s || 2.2) * (0.5 + life * 0.5), 0, TAU); c.fill(); break;
      case 'star': c.fillStyle = p.c; fxStar(c, p.x, p.y, p.s, p.r, 5, 0.48); c.fill();
        c.fillStyle = 'rgba(255,255,255,.55)'; fxStar(c, p.x - p.s * 0.15, p.y - p.s * 0.2, p.s * 0.4, p.r, 5, 0.5); c.fill(); break;
      case 'rect': c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.fillRect(-p.s * 0.5, -p.s * 0.25 * Math.abs(Math.cos(p.r * 2)) - 0.4, p.s, p.s * 0.5 * Math.abs(Math.cos(p.r * 2)) + 0.8); c.restore(); break;
      case 'tw': { const s = p.s * Math.sin(life * Math.PI); c.fillStyle = p.c; fxStar(c, p.x, p.y, s, 0, 4, 0.22); c.fill(); break; }
      case 'ring': { const r = p.s + (1 - life) * p.grow; c.strokeStyle = p.c; c.lineWidth = p.lw * life + 0.3; c.beginPath(); c.ellipse(p.x, p.y, r, r * 0.5, 0, 0, TAU); c.stroke(); break; }
      case 'smoke': c.globalAlpha = 0.5 * life; c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.s + (1 - life) * 7, 0, TAU); c.fill(); break;
    }
  }
  parts.length = n;
  c.globalAlpha = 1;
}
function fxPeople(c, x, y, n, col) { // kleine Menschen-Symbole (Bildschirm)
  for (let k = 0; k < n; k++) { const px = x + k * 7;
    c.fillStyle = col; c.beginPath(); c.arc(px, y - 4.5, 2.4, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(px - 3.4, y + 3.5); c.quadraticCurveTo(px - 3.4, y - 1.6, px, y - 1.6); c.quadraticCurveTo(px + 3.4, y - 1.6, px + 3.4, y + 3.5); c.closePath(); c.fill(); }
}

const FX = {
  // Weltkoordinaten (Kamera-Transform aktiv)
  drawWorld(ctx, dt) { fxDrawParts(ctx, dt); },
  // Bildschirmkoordinaten: Punkte-Anzeigen
  drawScreen(c, dt) {
    let n = 0;
    for (let k = 0; k < pops.length; k++) {
      const p = pops[k]; p.t -= dt; if (p.t <= 0) continue; pops[n++] = p;
      const age = p.t0 - p.t; p.wy -= (p.kind === 'ppl' ? 18 : 26) * dt;
      if (age < (p.delay || 0)) continue;
      const a2 = age - (p.delay || 0), sc = fxFxScale(a2), s = toScreen(p.wx, p.wy);
      c.save(); c.globalAlpha = Math.min(1, p.t * 2); c.translate(s.x, s.y); c.scale(sc, sc);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      if (p.kind === 'pts') {
        c.font = '900 19px -apple-system,system-ui,sans-serif';
        const tw = c.measureText(p.text).width, x0 = -(tw + 18) / 2;
        c.lineWidth = 5; c.strokeStyle = 'rgba(40,20,0,.7)'; c.strokeText(p.text, x0 + tw / 2, 0);
        const g = c.createLinearGradient(0, -9, 0, 9); g.addColorStop(0, '#fff6c2'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#ff9f1c');
        c.fillStyle = g; c.fillText(p.text, x0 + tw / 2, 0);
        const sx = x0 + tw + 10, rot = Math.sin(age * 6) * 0.15;
        c.lineWidth = 3; c.strokeStyle = 'rgba(40,20,0,.7)'; fxStar(c, sx, 0, 8.5, rot, 5, 0.5); c.stroke();
        c.fillStyle = g; c.fill();
        c.fillStyle = 'rgba(255,255,255,.7)'; fxStar(c, sx - 1.5, -2, 3, rot, 5, 0.5); c.fill();
      } else if (p.kind === 'ppl') {
        c.font = '800 12px -apple-system,system-ui,sans-serif';
        const icons = Math.min(3, p.n), tw = c.measureText(p.text).width, w = icons * 7 + 8 + tw + 18;
        c.fillStyle = 'rgba(12,24,48,.82)'; fxRR(c, -w / 2, -11, w, 22, 11); c.fill();
        c.strokeStyle = 'rgba(110,231,183,.9)'; c.lineWidth = 1.5; c.stroke();
        fxPeople(c, -w / 2 + 12, 0.5, icons, '#6ee7b7');
        c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(p.text, -w / 2 + 12 + icons * 7 + 4, 1);
      } else {
        c.font = '900 14px -apple-system,system-ui,sans-serif';
        c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(p.text, 0, 0); c.fillStyle = p.c || '#ffd23f'; c.fillText(p.text, 0, 0);
      }
      c.restore();
    }
    pops.length = n;
    c.globalAlpha = 1;
  },
  drawHero(c, x, y, i, h) {
    const st = heroFx[i], H0 = HEROES[i];
    let dt = time - st.last;
    if (dt < 0 || dt > 0.3) { st.trail.length = 0; dt = 0.016; if (h.st !== 'work') { st.ox = 0; st.oy = 0; } }
    st.last = time;
    const a = iso(h.fx, h.fy), b = iso(h.tx, h.ty), vx = b.x - a.x;
    const working = h.st === 'work' && h.inc;
    let face = vx >= 0 ? 1 : -1, tox = 0, toy = 0, T = null;
    if (working) {
      const inc = h.inc, G = fxIncGeo(inc), sd = fxHeroSide(inc);
      T = fxTarget(inc);
      const hx = G.p.x + sd * 34, hy = Math.min(G.p.y - G.bh - 8, T.y - 4) + Math.sin(time * 3 + i) * 2.5;
      tox = hx - x; toy = hy - y; face = -sd;
    }
    const f = Math.min(1, dt * 7); st.ox += (tox - st.ox) * f; st.oy += (toy - st.oy) * f;
    const X = x + st.ox, Y = y + st.oy;
    // Lichtschweif
    if (!working) st.trail.push({x: X, y: Y, t: time}); else if (st.trail.length) st.trail.shift();
    while (st.trail.length && (time - st.trail[0].t > 0.35 || st.trail.length > 18)) st.trail.shift();
    const tr = st.trail;
    if (tr.length > 2) {
      c.save(); c.lineCap = 'round';
      for (let k = 1; k < tr.length; k++) { const u = k / tr.length;
        c.strokeStyle = fxRgba(H0.c2, 0.45 * u); c.lineWidth = 1 + u * 7; c.beginPath(); c.moveTo(tr[k - 1].x, tr[k - 1].y); c.lineTo(tr[k].x, tr[k].y); c.stroke(); }
      c.globalCompositeOperation = 'lighter';
      for (let k = 1; k < tr.length; k++) { const u = k / tr.length;
        c.strokeStyle = 'rgba(255,255,255,' + (0.5 * u).toFixed(2) + ')'; c.lineWidth = 0.5 + u * 2; c.beginPath(); c.moveTo(tr[k - 1].x, tr[k - 1].y); c.lineTo(tr[k].x, tr[k].y); c.stroke(); }
      c.restore();
      st.spark -= dt;
      if (st.spark <= 0) { st.spark = 0.05; fxPart({k: 'tw', x: X + (Math.random() - 0.5) * 6, y: Y + (Math.random() - 0.5) * 6, vx: 0, vy: 4, g: 0, t: 0.45, c: Math.random() < 0.5 ? H0.c2 : '#ffffff', s: 2.4}); }
    }
    // Aura
    const SC = 1.3;
    fxGlow(c, X, Y - 1, 19, H0.c2, working ? 0.38 + 0.1 * Math.sin(time * 8) : 0.3);
    // Figur
    const lean = working ? 0.12 : 0.78;
    let armAng = -0.3;
    if (working) { const ddx = (T.x - X) * face, ddy = T.y - Y; armAng = Math.atan2(ddy, ddx) - lean; }
    c.save(); c.translate(X, Y); c.scale(face * SC, SC); c.rotate(lean);
    const hand = fxFigure(c, i, working ? 'work' : 'fly', armAng, lean);
    c.restore();
    if (working) {
      const cs = Math.cos(lean), sn = Math.sin(lean);
      const Hw = {x: X + (hand.x * cs - hand.y * sn) * face * SC, y: Y + (hand.x * sn + hand.y * cs) * SC};
      st.incType = h.inc.type; fxPower(c, i, Hw, T, dt, st);
    }
  },
  // Effekt am Einsatzort (Weltkoordinaten)
  drawIncidentWorld(c, inc, dt) { fxIncident(c, inc, dt); },
};
function fxFxScale(a) { return a < 0.22 ? 0.4 + 0.6 * fxEaseBack(a / 0.22) : 1; }

// ---------------------------------------------------------------- Ereignisse
Game.on('spawn', ({inc}) => {
  if (inc.type === 6) return;
  const p = iso(inc.gx + 0.5, inc.gy + 0.5); fxRing(p.x, p.y, '#ff5d6c', 6, 26, 0.7, 2.5);
});
Game.on('arrive', ({inc, hero}) => {
  const T = fxTarget(inc), H0 = HEROES[hero];
  fxRing(T.x, T.y, H0.c2, 3, 22, 0.5, 2.5); fxSparkle(T.x, T.y, H0.c2, 8, 16);
});
Game.on('solved', ({inc, hero, value}) => {
  const G = fxIncGeo(inc), p = G.p, top = p.y - G.bh, H0 = HEROES[hero];
  if (pops.length > FX_MAX_POPS) pops.splice(0, pops.length - FX_MAX_POPS);
  pops.push({kind: 'pts', wx: p.x, wy: top - 34, text: '+' + fmt(value), t: 1.6, t0: 1.6});
  const ppl = (TYPES[inc.type] && TYPES[inc.type].ppl) || 1;
  pops.push({kind: 'ppl', wx: p.x, wy: top - 12, text: '+' + fmt(ppl) + ' gerettet', n: ppl, t: 1.9, t0: 1.9, delay: 0.25});
  fxConfetti(p.x, top - 8, ['#ffd23f', '#ffffff', H0.c1, H0.c2, '#ff6bd6'], 22);
  fxRing(p.x, p.y, H0.c2, 6, 40, 0.7, 3); fxRing(p.x, p.y, '#ffffff', 4, 26, 0.5, 2);
  fxSparkle(p.x, top - 10, '#fff3b0', 8, 30);
});
Game.on('buy', e => {
  let p = null, c = '#ffd23f';
  if (e.kind === 'room') { const slot = HQ_SLOTS[ROOMS.indexOf(e.room)]; p = iso(C + slot[0] + 0.5, C + slot[1] + 0.5); p.y -= 18; c = e.room.color; }
  else if (e.kind === 'recruit' || e.kind === 'train') { p = iso(HQ_POS.x, HQ_POS.y); p.y -= 60; c = HEROES[e.hero].c2; }
  else if (e.kind === 'gear') { p = iso(HQ_POS.x, HQ_POS.y); p.y -= 50; c = '#7cf0ff'; }
  else if (e.kind === 'district') { const cc = (typeof DISTRICT_CENTER !== 'undefined' && DISTRICT_CENTER[e.district]) || [C, C]; p = iso(cc[0] + 0.5, cc[1] + 0.5); p.y -= 20; }
  if (!p) return;
  const big = e.kind === 'recruit' || e.kind === 'district';
  fxSparkle(p.x, p.y, c, big ? 22 : 12, big ? 60 : 34);
  burstAt(p.x, p.y, c, big ? 18 : 10);
  fxRing(p.x, p.y + 16, c, 6, big ? 60 : 34, 0.8, 3);
  if (big) fxConfetti(p.x, p.y, ['#ffd23f', '#ffffff', c], 16);
});
