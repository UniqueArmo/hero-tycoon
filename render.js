'use strict';
/* render.js – Kamera & Stadt zeichnen (Stadt-Grafik-Agent)
   Aufbau für flüssiges Zeichnen auf dem Handy:
   - Statische Ebenen (Boden, Gebäude/Objekte, Nachtlichter) werden in Offscreen-Canvas vorgerendert:
     sichtbarer Ausschnitt + Rand, in der aktuellen Zoomstufe. Neu gerendert wird nur beim Verlassen
     des Ausschnitts, nach Ende einer Zoom-Änderung oder wenn sich Viertel/Räume ändern.
   - Pro Bild werden nur bewegliche Dinge gezeichnet: Wasser, Schiffe, Autos, Fußgänger, Rauch, Lichter.
   - Tag/Nacht: alle DAY_LEN Sekunden ein Zyklus. Nachts Multiplikations-Schleier + Lichter-Ebene. */
// ==== Kamera & Zeichnen
const cvs = document.getElementById('map'), ctx = cvs.getContext('2d');
let W = 0, H = 0, dpr = 1, zoom = 1, cam = {x: 0, y: 0}, time = 0;
const bubbles = []; // Trefferflächen für Notrufe (Bildschirm)
let hqScreen = null, lockLabels = [];
const DAY_LEN = 240, NIGHT_T = DAY_LEN * 0.76;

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
// kleinster sinnvoller Zoom: ganze Insel passt auf den Bildschirm (für ui.js, falls gewünscht)
function mapMinZoom() { return clamp(Math.min(W / (N * TW + 60), (H - 60) / (N * TH + 120)), 0.2, 0.4); }
const toScreen = (wx, wy) => ({x: (wx - cam.x) * zoom + W / 2, y: (wy - cam.y) * zoom + H / 2});

// ==== Farben
const colCache = {};
function col(c, locked) {
  if (!locked || typeof c !== 'string' || c[0] !== '#') return c;
  const k = c + 'L'; if (colCache[k]) return colCache[k];
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255, grey = (r + g + b) / 3;
  const mix = (v) => Math.round((v * 0.22 + grey * 0.28 + 112 * 0.5));
  return colCache[k] = `rgb(${mix(r)},${mix(g)},${Math.min(255, mix(b) + 14)})`;
}
// Kompatibilität (ältere Helfer, auf dem Haupt-Canvas)
function diamond(gx, gy, inset, lift) {
  const a = iso(gx, gy), b = iso(gx + 1, gy), c2 = iso(gx + 1, gy + 1), d = iso(gx, gy + 1);
  const cx = (a.x + c2.x) / 2, cy = (a.y + c2.y) / 2, f = 1 - inset / (TW / 2);
  const p = q => ({x: cx + (q.x - cx) * f, y: cy + (q.y - cy) * f - (lift || 0)});
  return [p(a), p(b), p(c2), p(d)];
}
function poly(pts, fill) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
function label(x, y, text, bg, clampX) {
  ctx.font = '800 12px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 20;
  if (clampX) { x = clamp(x, w / 2 + 8, W - w / 2 - 8); label.x = x; }
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 10, w, 24, 12) : ctx.rect(x - w / 2, y - 10, w, 24); ctx.fill();
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 12, w, 24, 12) : ctx.rect(x - w / 2, y - 12, w, 24); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y + 1);
  return w;
}

const City = (function () {
  // ---------------------------------------------------------------- Grundlagen
  let G = ctx, LM = false, LK = false; // Ziel-Kontext, Lichtmodus, gesperrt (ausgegraut)
  const LIT = '#ffd77e', LIT2 = '#ffe9b0';
  const PX = (x, y, z) => [(x - y) * 32, (x + y) * 16 - (z || 0)];
  const hsh = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const shC = {};
  function sh(c, p) { // p > 0 heller, p < 0 dunkler
    const k = c + p; if (shC[k]) return shC[k];
    const n = parseInt(c.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255;
    if (p >= 0) { r += (255 - r) * p; g += (255 - g) * p; b += (255 - b) * p; } else { r *= 1 + p; g *= 1 + p; b *= 1 + p; }
    const h = v => ('0' + Math.round(Math.max(0, Math.min(255, v))).toString(16)).slice(-2);
    return shC[k] = '#' + h(r) + h(g) + h(b);
  }
  const cc = c => (LK ? col(c, true) : c);
  function path(pts) { G.beginPath(); G.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) G.lineTo(pts[k][0], pts[k][1]); G.closePath(); }
  function fillc(c) { G.fillStyle = LM ? '#000' : (typeof c === 'string' ? cc(c) : c); G.fill(); }
  function F(pts, c) { path(pts); fillc(c); }
  function E(x, y, rx, ry, c) { G.beginPath(); G.ellipse(x, y, rx, ry, 0, 0, 6.2832); fillc(c); }
  function Ln(pts, c, w) { if (LM) return; G.beginPath(); G.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) G.lineTo(pts[k][0], pts[k][1]); G.strokeStyle = cc(c); G.lineWidth = w || 1; G.stroke(); }
  function lg(p0, p1, stops) {
    if (LK || LM) return stops[0][1];
    const g = G.createLinearGradient(p0[0], p0[1], p1[0], p1[1]); stops.forEach(s => g.addColorStop(s[0], s[1])); return g;
  }
  // Licht zeichnen (nur im Lichtmodus)
  function lit(fn) { if (!LM || LK) return; G.globalCompositeOperation = 'source-over'; fn(); G.globalCompositeOperation = 'destination-out'; }
  function glow(x, y, r, c, a) {
    lit(() => { const g = G.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
      G.fillStyle = g; G.beginPath(); G.arc(x, y, r, 0, 6.2832); G.fill(); });
  }
  // Flächen: Y = Seite +gy (links, hell), X = Seite +gx (rechts, dunkler), T = Deckel
  const fY = (x0, x1, y, z0, z1, c) => F([PX(x0, y, z0), PX(x1, y, z0), PX(x1, y, z1), PX(x0, y, z1)], c);
  const fX = (x, y0, y1, z0, z1, c) => F([PX(x, y1, z0), PX(x, y0, z0), PX(x, y0, z1), PX(x, y1, z1)], c);
  const fT = (x0, y0, x1, y1, z, c) => F([PX(x0, y0, z), PX(x1, y0, z), PX(x1, y1, z), PX(x0, y1, z)], c);
  function boxG(x0, y0, x1, y1, z0, z1, cl, cr, ct) { fY(x0, x1, y1, z0, z1, cl); fX(x1, y0, y1, z0, z1, cr); if (ct) fT(x0, y0, x1, y1, z1, ct); }
  const box3 = (x0, y0, x1, y1, z0, z1, c) => boxG(x0, y0, x1, y1, z0, z1, c, sh(c, -0.17), sh(c, 0.14));
  function win(pts, glass, isLit, litC) {
    if (LM) { if (isLit) lit(() => { path(pts); G.fillStyle = litC || LIT; G.fill(); }); return; }
    path(pts); G.fillStyle = cc(glass); G.fill();
  }
  // Fensterreihen auf einer Fassade. face 'Y': Wand bei y=f von x=a0..a1; 'X': Wand bei x=f von y=a0..a1
  function facade(face, a0, a1, f, z0, z1, o) {
    const len = a1 - a0, n = Math.max(1, Math.round(len / (o.colW || 0.2))), fl = o.fl || 9, wh = o.wh || 5;
    const q = face === 'Y' ? (u, z) => PX(a0 + len * u, f, z) : (u, z) => PX(f, a1 - len * u, z);
    const glass = face === 'Y' ? o.glass : sh(o.glass, -0.14), frame = o.frame, fr = 0.022 / len;
    let fi = 0;
    for (let z = z0 + (o.b || 4); z + wh <= z1 - (o.t || 2) + 0.01; z += fl, fi++) {
      for (let i = 0; i < n; i++) {
        if (o.skip && o.skip(i, fi, n)) continue;
        const c = (i + 0.5) / n, hw = (o.ww || 0.5) / n / 2, ua = c - hw, ub = c + hw;
        const isLit = hsh(f * 3.17 + a0 * 1.3 + i * 0.71, z * 0.37 + (face === 'Y' ? 1 : 7)) < (o.lit || 0.55);
        if (frame && !LM) F([q(ua - fr, z - 0.9), q(ub + fr, z - 0.9), q(ub + fr, z + wh + 0.9), q(ua - fr, z + wh + 0.9)], face === 'Y' ? frame : sh(frame, -0.1));
        win([q(ua, z), q(ub, z), q(ub, z + wh), q(ua, z + wh)], glass, isLit, o.litC);
        if (!LM && o.shine !== false) F([q(ua, z + wh), q(ua + (ub - ua) * 0.55, z + wh), q(ua, z + wh * 0.3)], 'rgba(255,255,255,.35)');
        if (o.shut && !LM) { const sw = (ub - ua) * 0.32; F([q(ua - sw - fr, z), q(ua - fr, z), q(ua - fr, z + wh), q(ua - sw - fr, z + wh)], o.shut); F([q(ub + fr, z), q(ub + sw + fr, z), q(ub + sw + fr, z + wh), q(ub + fr, z + wh)], o.shut); }
      }
    }
  }
  // Satteldach (axis = Firstrichtung) mit Überstand
  function roofGable(x0, y0, x1, y1, z, rh, axis, c, wl, wr) {
    const o = 0.035;
    if (axis === 'x') {
      const ym = (y0 + y1) / 2;
      F([PX(x0 - o, y0 - o, z - 1), PX(x1 + o, y0 - o, z - 1), PX(x1 + o, ym, z + rh), PX(x0 - o, ym, z + rh)], sh(c, -0.25));
      F([PX(x1, y0, z), PX(x1, y1, z), PX(x1, ym, z + rh)], wr);
      F([PX(x0 - o, y1 + o, z - 1), PX(x1 + o, y1 + o, z - 1), PX(x1 + o, ym, z + rh), PX(x0 - o, ym, z + rh)], c);
      if (!LM) { for (let k = 1; k < 4; k++) { const f = k / 4; Ln([PX(x0 - o, y1 + o - (y1 + o - ym) * f, z - 1 + (rh + 1) * f), PX(x1 + o, y1 + o - (y1 + o - ym) * f, z - 1 + (rh + 1) * f)], 'rgba(0,0,0,.08)', 0.8); }
        Ln([PX(x0 - o, ym, z + rh), PX(x1 + o, ym, z + rh)], sh(c, 0.3), 1); Ln([PX(x0 - o, y1 + o, z - 1), PX(x1 + o, y1 + o, z - 1)], sh(c, -0.3), 0.8); }
    } else {
      const xm = (x0 + x1) / 2;
      F([PX(x0 - o, y0 - o, z - 1), PX(x0 - o, y1 + o, z - 1), PX(xm, y1 + o, z + rh), PX(xm, y0 - o, z + rh)], sh(c, 0.06));
      F([PX(x1 + o, y0 - o, z - 1), PX(x1 + o, y1 + o, z - 1), PX(xm, y1 + o, z + rh), PX(xm, y0 - o, z + rh)], sh(c, -0.2));
      F([PX(x0, y1, z), PX(x1, y1, z), PX(xm, y1, z + rh)], wl);
      if (!LM) { for (let k = 1; k < 4; k++) { const f = k / 4; Ln([PX(x1 + o - (x1 + o - xm) * f, y0 - o, z - 1 + (rh + 1) * f), PX(x1 + o - (x1 + o - xm) * f, y1 + o, z - 1 + (rh + 1) * f)], 'rgba(0,0,0,.08)', 0.8); }
        Ln([PX(xm, y0 - o, z + rh), PX(xm, y1 + o, z + rh)], sh(c, 0.3), 1); Ln([PX(x0 - o, y1 + o, z - 1), PX(xm, y1 + o, z + rh), PX(x1 + o, y1 + o, z - 1)], sh(c, -0.25), 0.9); }
    }
  }
  // Walmdach
  function roofHip(x0, y0, x1, y1, z, rh, c) {
    const o = 0.04; x0 -= o; y0 -= o; x1 += o; y1 += o; z -= 1;
    const lx = x1 - x0, ly = y1 - y0;
    let r1, r2;
    if (lx >= ly) { const ym = (y0 + y1) / 2, d = ly / 2; r1 = PX(x0 + d, ym, z + rh); r2 = PX(x1 - d, ym, z + rh); }
    else { const xm = (x0 + x1) / 2, d = lx / 2; r1 = PX(xm, y0 + d, z + rh); r2 = PX(xm, y1 - d, z + rh); }
    const a = PX(x0, y0, z), b = PX(x1, y0, z), cc2 = PX(x1, y1, z), d2 = PX(x0, y1, z);
    if (lx >= ly) {
      F([a, b, r2, r1], sh(c, -0.25)); F([a, d2, r1], sh(c, 0.08)); F([b, cc2, r2], sh(c, -0.2)); F([d2, cc2, r2, r1], c);
    } else {
      F([a, d2, r2, r1], sh(c, 0.08)); F([a, b, r1], sh(c, -0.25)); F([d2, cc2, r2], c); F([b, cc2, r2, r1], sh(c, -0.2));
    }
    Ln([r1, r2], sh(c, 0.35), 1);
    Ln([d2, cc2, b], sh(c, -0.3), 0.8);
  }
  // Zylinder (Silo, Tank, Schornstein): Mittelpunkt, Radius (Raster), Höhe
  function cyl(cx, cy, rr, z0, z1, c, opt) {
    const p = PX(cx, cy, 0), rx = rr * 45.25, ry = rr * 22.6;
    G.beginPath(); G.moveTo(p[0] - rx, p[1] - z1); G.lineTo(p[0] - rx, p[1] - z0);
    G.ellipse(p[0], p[1] - z0, rx, ry, 0, Math.PI, 0, true); G.lineTo(p[0] + rx, p[1] - z1); G.closePath();
    fillc(lg([p[0] - rx, 0], [p[0] + rx, 0], [[0, sh(c, 0.1)], [0.35, c], [1, sh(c, -0.28)]]));
    if (opt && opt.bands && !LM) opt.bands.forEach(b => { G.beginPath(); G.ellipse(p[0], p[1] - b[0], rx, ry, 0, 0, Math.PI); G.lineWidth = b[2] || 1.2; G.strokeStyle = cc(b[1]); G.stroke(); });
    E(p[0], p[1] - z1, rx, ry, (opt && opt.top) || sh(c, 0.12));
    return [p[0], p[1] - z1, rx, ry];
  }
  // Prisma über beliebigem konvexen Grundriss (Schiffsrumpf)
  function prism(pts, z0, z1, c) {
    const n = pts.length;
    let area = 0; for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area > 0 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[(k + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1];
      const nx = ey * sgn, ny = -ex * sgn; // Außennormale
      if (nx + ny <= 0.0001) continue;
      const l = Math.hypot(nx, ny), lt = (-nx + ny) / l;
      F([PX(a[0], a[1], z0), PX(b[0], b[1], z0), PX(b[0], b[1], z1), PX(a[0], a[1], z1)], sh(c, lt > 0 ? lt * 0.06 : lt * 0.2));
    }
    F(pts.map(q => PX(q[0], q[1], z1)), sh(c, 0.12));
  }

  // ---------------------------------------------------------------- Bäume & Kleinkram
  function tree(x, y, s, sp) {
    const p = PX(x, y, 0), X = p[0], Y = p[1];
    if (!LM) E(X + 3 * s, Y + 0.5, 9 * s, 4.2 * s, 'rgba(30,60,40,.18)');
    if (sp === 'pine') {
      F([[X - 1.2, Y], [X + 1.2, Y], [X + 1.2, Y - 5 * s], [X - 1.2, Y - 5 * s]], '#7a5232');
      for (let k = 0; k < 3; k++) { const y0 = Y - 4 * s - k * 6 * s, w = (8 - k * 2) * s;
        F([[X - w, y0], [X + w, y0], [X, y0 - 11 * s]], k % 2 ? '#2f8a5b' : '#2a7d52');
        F([[X - w, y0], [X, y0 - 11 * s], [X - w * 0.1, y0 + 0.5]], 'rgba(255,255,255,.12)'); }
      return;
    }
    if (sp === 'bush') {
      E(X - 3 * s, Y - 3 * s, 5 * s, 4 * s, '#3f9b4a'); E(X + 3 * s, Y - 3 * s, 5 * s, 4 * s, '#378a43'); E(X, Y - 6 * s, 5 * s, 4.2 * s, '#5cbf5e');
      if (!LM && hsh(x, y) < 0.5) { E(X - 2 * s, Y - 7 * s, 1.1, 1.1, '#ff8fab'); E(X + 2.5 * s, Y - 5 * s, 1.1, 1.1, '#fff'); }
      return;
    }
    if (sp === 'palm') return palm(x, y, s);
    if (sp === 'birch') {
      F([[X - 1, Y], [X + 1, Y], [X + 0.8, Y - 13 * s], [X - 0.8, Y - 13 * s]], '#f1efe8');
      if (!LM) { Ln([[X - 1, Y - 4 * s], [X + 0.3, Y - 4 * s]], '#3b3b3b', 0.8); Ln([[X, Y - 8 * s], [X + 1, Y - 8 * s]], '#3b3b3b', 0.8); }
      E(X, Y - 17 * s, 6 * s, 9 * s, '#8fcf5f'); E(X - 1.8 * s, Y - 19 * s, 3.6 * s, 5.5 * s, '#b4e27f');
      return;
    }
    const c1 = sp === 'cherry' ? '#f39ab9' : '#3f9b4a', c2 = sp === 'cherry' ? '#f7b6cd' : '#52b257', c3 = sp === 'cherry' ? '#fcd6e3' : '#79cf6c';
    F([[X - 1.4, Y], [X + 1.4, Y], [X + 1.1, Y - 9 * s], [X - 1.1, Y - 9 * s]], '#7a5232');
    E(X, Y - 14 * s, 9 * s, 8 * s, c1);
    E(X - 3 * s, Y - 16 * s, 6 * s, 5.5 * s, c2);
    E(X + 3.5 * s, Y - 13 * s, 5 * s, 4.5 * s, sh(c1, -0.08));
    E(X - 3.5 * s, Y - 18 * s, 3 * s, 2.6 * s, c3);
  }
  function bench(x, y) {
    box3(x - 0.07, y - 0.02, x + 0.07, y + 0.02, 1.8, 2.6, '#b07a4a');
    box3(x - 0.07, y - 0.035, x + 0.07, y - 0.02, 2.6, 5, '#9a6a40');
    F([PX(x - 0.06, y + 0.02, 0), PX(x - 0.06, y + 0.02, 1.8)].concat([PX(x - 0.055, y + 0.02, 1.8), PX(x - 0.055, y + 0.02, 0)]), '#4b5168');
  }
  function lamp(o) {
    const b = PX(o.x, o.y, 0), old = o.d === 0, hz = old ? 15 : 18;
    if (LM) {
      glow(b[0], b[1] - hz, 11, '255,214,130', 0.9);
      lit(() => { const g = G.createRadialGradient(b[0], b[1] + 1, 0, b[0], b[1] + 1, 16); g.addColorStop(0, 'rgba(255,205,120,.5)'); g.addColorStop(1, 'rgba(255,205,120,0)');
        G.fillStyle = g; G.beginPath(); G.ellipse(b[0], b[1] + 1, 16, 8, 0, 0, 6.2832); G.fill(); });
      return;
    }
    E(b[0], b[1], 2, 1, 'rgba(0,0,0,.25)');
    Ln([b, [b[0], b[1] - hz]], '#4b5168', 1.3);
    if (old) {
      F([[b[0] - 1.8, b[1] - hz - 4], [b[0] + 1.8, b[1] - hz - 4], [b[0] + 1.4, b[1] - hz + 0.5], [b[0] - 1.4, b[1] - hz + 0.5]], '#fff1c4');
      F([[b[0] - 2.3, b[1] - hz - 4], [b[0] + 2.3, b[1] - hz - 4], [b[0], b[1] - hz - 6.5]], '#3d4258');
    } else {
      const dx = o.x % 1 < 0.5 ? 4 : -4, dy = o.y % 1 < 0.5 ? 2 : -2, sx = (o.x % 1 < 0.2 || o.x % 1 > 0.8) ? 1 : 0;
      const ax = sx ? dx : -dx * 0.8, ay = sx ? dy : 2;
      Ln([[b[0], b[1] - hz], [b[0] + ax * 0.5, b[1] - hz - 1.5], [b[0] + ax, b[1] - hz + ay * 0.3]], '#4b5168', 1.1);
      E(b[0] + ax, b[1] - hz + ay * 0.3 + 0.5, 2.2, 1.1, '#fff4cf');
    }
  }

  // ---------------------------------------------------------------- Gebäude-Teile
  const P = {};
  P.house = (p) => {
    const {x0, y0, x1, y1, h, rh, axis, style, wall} = p;
    const wl = wall, wr = sh(wall, -0.14);
    boxG(x0, y0, x1, y1, 0, h, wl, wr, null);
    fY(x0, x1, y1, 0, 2.5, sh(wall, -0.3)); fX(x1, y0, y1, 0, 2.5, sh(wall, -0.4));
    const frame = style === 'brick' ? '#f6eee2' : '#ffffff', glass = '#6f9cc4', shut = style === 'plain' && p.floors < 4 && hsh(x0, y0) < 0.5 ? cpickH(x0, ['#5f9e7a', '#4f7fae', '#b9644f']) : null;
    const skipDoor = (i, fi, n) => fi === 0 && (p.shop ? true : (i === n - 1 && p.door));
    const o = {colW: 0.21, ww: 0.42, wh: 5, fl: 9, b: 2.5, t: 2, glass, frame, shut, skip: skipDoor, lit: 0.6};
    facade('Y', x0, x1, y1, 0, h, o); facade('X', y0, y1, x1, 0, h, {colW: 0.21, ww: 0.42, wh: 5, fl: 9, b: 2.5, t: 2, glass, frame, shut, lit: 0.55});
    if (style === 'timber' && !LM) {
      const tc = '#8a5a3c';
      for (let z = 9; z < h; z += 9) { Ln([PX(x0, y1, z), PX(x1, y1, z)], tc, 1.1); Ln([PX(x1, y1, z), PX(x1, y0, z)], tc, 1.1); }
      const nX = Math.max(2, Math.round((x1 - x0) / 0.21)), nY = Math.max(2, Math.round((y1 - y0) / 0.21));
      for (let i = 0; i <= nX; i++) { const x = x0 + (x1 - x0) * i / nX; Ln([PX(x, y1, 9), PX(x, y1, h)], tc, 0.9); }
      for (let i = 0; i <= nY; i++) { const y = y0 + (y1 - y0) * i / nY; Ln([PX(x1, y, 9), PX(x1, y, h)], tc, 0.9); }
      for (let z = 9; z + 9 <= h; z += 9) for (let i = 0; i < nX; i++) { const xa = x0 + (x1 - x0) * i / nX, xb = x0 + (x1 - x0) * (i + 1) / nX;
        if ((i + z / 9) % 2 === 0) { Ln([PX(xa, y1, z), PX(xa + (xb - xa) * 0.3, y1, z + 9)], tc, 0.7); } }
    }
    if (style === 'brick' && !LM) { for (let z = 5; z < h; z += 4.5) { Ln([PX(x0, y1, z), PX(x1, y1, z)], 'rgba(255,255,255,.1)', 0.6); Ln([PX(x1, y1, z), PX(x1, y0, z)], 'rgba(255,255,255,.07)', 0.6); } }
    // Erdgeschoss: Laden mit Markise oder Tür
    if (p.shop) {
      const xa = x0 + 0.05, xb = x1 - 0.05;
      win([PX(xa, y1, 1.5), PX(xb - 0.12, y1, 1.5), PX(xb - 0.12, y1, 7), PX(xa, y1, 7)], '#8fc3e6', true, LIT2);
      F([PX(xb - 0.1, y1, 0), PX(xb - 0.02, y1, 0), PX(xb - 0.02, y1, 7), PX(xb - 0.1, y1, 7)], '#6b4a35');
      const n = 6; for (let i = 0; i < n; i++) { const a = xa + (xb - xa) * i / n, b2 = xa + (xb - xa) * (i + 1) / n;
        F([PX(a, y1, 9.5), PX(b2, y1, 9.5), PX(b2, y1 + 0.09, 7), PX(a, y1 + 0.09, 7)], i % 2 ? '#ffffff' : p.shop); }
    } else if (p.door) {
      const n = Math.max(1, Math.round((x1 - x0) / 0.21)), c = x0 + (x1 - x0) * (n - 0.5) / n, w = 0.045;
      F([PX(c - w - 0.01, y1, 0), PX(c + w + 0.01, y1, 0), PX(c + w + 0.01, y1, 8), PX(c - w - 0.01, y1, 8)], '#ffffff');
      F([PX(c - w, y1, 0), PX(c + w, y1, 0), PX(c + w, y1, 7.3), PX(c - w, y1, 7.3)], '#7a4b33');
    }
    if (p.chim) { const cx = x0 + (x1 - x0) * 0.72, cy = y0 + (y1 - y0) * 0.3; box3(cx - 0.035, cy - 0.035, cx + 0.035, cy + 0.035, h, h + rh + 2, '#a5574a'); }
    roofGable(x0, y0, x1, y1, h, rh, axis, p.roof, wl, wr);
    if (p.chim) { const cx = x0 + (x1 - x0) * 0.72, cy = y0 + (y1 - y0) * 0.3; const t = PX(cx, cy, h + rh + 2);
      if (cy > (y0 + y1) / 2 || cx > (x0 + x1) / 2) box3(cx - 0.035, cy - 0.035, cx + 0.035, cy + 0.035, h + rh * 0.4, h + rh + 2, '#a5574a'); else E(t[0], t[1], 1.6, 0.8, '#5b3027'); }
  };
  function cpickH(k, a) { return a[Math.floor(hsh(k, 3.3) * a.length)]; }
  P.church = (p) => {
    const {x0, y0, x1, y1} = p, wall = '#f2eadb', roof = '#7f8ea8';
    // Turm hinten
    const tx0 = 0.38, tx1 = 0.62, gx = Math.floor(x0), gy = Math.floor(y0);
    const a = gx + tx0, b = gx + tx1, c = gy + 0.12, d = gy + 0.38, th = 56;
    boxG(a, c, b, d, 0, th, wall, sh(wall, -0.14), null);
    facade('Y', a, b, d, 30, th, {colW: 0.24, ww: 0.4, wh: 9, fl: 20, b: 6, glass: '#6d7fa8', frame: '#e6dcc9', lit: 0.3});
    facade('X', c, d, b, 30, th, {colW: 0.24, ww: 0.4, wh: 9, fl: 20, b: 6, glass: '#6d7fa8', frame: '#e6dcc9', lit: 0.3});
    Ln([PX(a, d, th), PX(b, d, th), PX(b, c, th)], '#d8ccb5', 1.5);
    const ap = PX((a + b) / 2, (c + d) / 2, 96);
    F([PX(a, d, th), PX(b, d, th), ap], '#6f86a6'); F([PX(b, d, th), PX(b, c, th), ap], '#4f6385');
    if (!LM) { Ln([ap, [ap[0], ap[1] - 6]], '#e7b93e', 1.2); Ln([[ap[0] - 2, ap[1] - 4], [ap[0] + 2, ap[1] - 4]], '#e7b93e', 1.2); }
    // Uhr
    const cl = PX((a + b) / 2, d, 46); E(cl[0], cl[1], 4.2, 4.2, '#fffaf0'); if (!LM) { G.lineWidth = 0.8; G.strokeStyle = cc('#3d3d3d'); G.beginPath(); G.moveTo(cl[0], cl[1]); G.lineTo(cl[0], cl[1] - 3); G.moveTo(cl[0], cl[1]); G.lineTo(cl[0] + 2, cl[1] + 0.5); G.stroke(); }
    // Kirchenschiff
    const h = p.h;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.14), null);
    facade('X', y0, y1, x1, 0, h, {colW: 0.18, ww: 0.38, wh: 13, fl: 20, b: 6, glass: '#7f8fc0', frame: '#e6dcc9', lit: 0.7, litC: '#ffc970'});
    F([PX(x0 + 0.3, y1, 0), PX(x1 - 0.3, y1, 0), PX(x1 - 0.3, y1, 12), PX((x0 + x1) / 2, y1, 15), PX(x0 + 0.3, y1, 12)], '#8a5a3c');
    const rp = PX((x0 + x1) / 2, y1, 24); E(rp[0], rp[1], 3.5, 3.5, '#c9a0dc');
    roofGable(x0, y0, x1, y1, h, 20, 'y', roof, wall, sh(wall, -0.14));
  };
  P.office = (p) => {
    const {x0, y0, x1, y1, h, wall} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.15), null);
    facade('Y', x0, x1, y1, 0, h, {colW: 0.17, ww: 0.5, wh: 5.5, fl: 9, b: 3, glass: '#6d93b5', frame: '#f3ece2'});
    facade('X', y0, y1, x1, 0, h, {colW: 0.17, ww: 0.5, wh: 5.5, fl: 9, b: 3, glass: '#6d93b5', frame: '#f3ece2'});
    fT(x0, y0, x1, y1, h, '#e9e2d6'); fT(x0 + 0.04, y0 + 0.04, x1 - 0.04, y1 - 0.04, h, '#9a8f84');
    const t = cyl(x0 + 0.2, y0 + 0.2, 0.07, h, h + 7, '#c9d2da');
    F([PX(x0 + 0.35, y1 - 0.25, h), PX(x0 + 0.5, y1 - 0.25, h), PX(x0 + 0.5, y1 - 0.25, h + 3), PX(x0 + 0.35, y1 - 0.25, h + 3)], '#7c8796');
  };
  P.warehouse = (p) => {
    const {x0, y0, x1, y1, h, wall, roof, axis} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.15), null);
    fY(x0, x1, y1, h - 3, h, roof); fX(x1, y0, y1, h - 3, h, sh(roof, -0.2));
    // Rolltore
    const nd = 2; for (let i = 0; i < nd; i++) { const c = x0 + (x1 - x0) * (i + 0.5) / nd, w = 0.13;
      F([PX(c - w, y1, 0), PX(c + w, y1, 0), PX(c + w, y1, 11), PX(c - w, y1, 11)], '#9aa6b2');
      if (!LM) for (let z = 2; z < 11; z += 2) Ln([PX(c - w, y1, z), PX(c + w, y1, z)], 'rgba(0,0,0,.12)', 0.6); }
    facade('X', y0, y1, x1, 0, h - 3, {colW: 0.12, ww: 0.6, wh: 2.6, fl: 30, b: h - 7.5, glass: '#7ea6c4', lit: 0.4});
    fY(x0 + 0.05, x0 + 0.2, y1, 13, 15.5, '#ffffff');
    roofGable(x0, y0, x1, y1, h, p.rh, axis, roof, wall, sh(wall, -0.15));
  };
  P.cont = (p) => {
    const {x0, y0, x1, y1, n, cols} = p;
    for (let k = 0; k < n; k++) {
      const c = cols[k], z0 = k * 7, z1 = z0 + 6.6;
      boxG(x0, y0, x1, y1, z0, z1, c, sh(c, -0.22), sh(c, 0.12));
      if (!LM) { for (let i = 1; i < 8; i++) { const x = x0 + (x1 - x0) * i / 8; Ln([PX(x, y1, z0 + 0.6), PX(x, y1, z1 - 0.6)], 'rgba(0,0,0,.13)', 0.6); }
        Ln([PX(x1, y1 - 0.06, z0 + 0.5), PX(x1, y1 - 0.06, z1 - 0.5)], 'rgba(0,0,0,.2)', 0.6); Ln([PX(x1, y0 + 0.14, z0 + 0.5), PX(x1, y0 + 0.14, z1 - 0.5)], 'rgba(0,0,0,.2)', 0.6); }
    }
  };
  P.crane = (p) => {
    const c = p.c, x = p.x, y = p.y, lz = 50;
    const leg = (lx, ly) => box3(lx - 0.025, ly - 0.025, lx + 0.025, ly + 0.025, 0, lz, c);
    leg(x - 0.17, y - 0.3); leg(x + 0.2, y - 0.3);
    box3(x - 0.2, y - 0.33, x + 0.23, y - 0.27, lz - 4, lz, c);
    if (!LM) { Ln([PX(x - 0.17, y - 0.3, 6), PX(x + 0.2, y - 0.3, lz - 6)], sh(c, -0.25), 1); }
    // Ausleger übers Wasser + Gegengewicht
    box3(x - 0.5, y - 0.05, x + 1.5, y + 0.05, lz + 2, lz + 6, c);
    box3(x - 0.48, y - 0.08, x - 0.3, y + 0.08, lz + 6, lz + 11, '#6b7280');
    box3(x - 0.04, y - 0.12, x + 0.12, y + 0.12, lz - 6, lz + 2, '#f3f4f6');
    win([PX(x + 0.12, y + 0.08, lz - 4), PX(x + 0.12, y - 0.08, lz - 4), PX(x + 0.12, y - 0.08, lz), PX(x + 0.12, y + 0.08, lz)], '#6fa6cf', true);
    const ap = PX(x, y, lz + 24);
    F([PX(x - 0.03, y, lz + 6), PX(x + 0.03, y, lz + 6), [ap[0] + 0.8, ap[1]], [ap[0] - 0.8, ap[1]]], c);
    if (!LM) { Ln([ap, PX(x + 1.45, y, lz + 6)], sh(c, -0.3), 0.9); Ln([ap, PX(x + 0.9, y, lz + 6)], sh(c, -0.3), 0.8); Ln([ap, PX(x - 0.45, y, lz + 10)], sh(c, -0.3), 0.9);
      const hk = PX(x + 1.2, y, lz + 2); Ln([hk, [hk[0], hk[1] + 18]], '#3d4258', 0.7); }
    box3(x - 0.2, y + 0.27, x + 0.23, y + 0.33, lz - 4, lz, c);
    leg(x - 0.17, y + 0.3); leg(x + 0.2, y + 0.3);
    if (!LM) Ln([PX(x - 0.17, y + 0.3, 6), PX(x + 0.2, y + 0.3, lz - 6)], sh(c, -0.15), 1.1), Ln([PX(x + 0.2, y + 0.3, 6), PX(x - 0.17, y + 0.3, lz - 6)], sh(c, -0.15), 1.1);
    glow(ap[0], ap[1], 6, '255,80,80', 0.9);
  };
  P.hall = (p) => {
    const {x0, y0, x1, y1, h, wall, roof, teeth} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.15), null);
    fY(x0, x1, y1, 0, 2, '#9b968c');
    facade('Y', x0, x1, y1, 0, h, {colW: 0.1, ww: 0.75, wh: 4, fl: 30, b: 9, glass: '#89b5d4', shine: false, lit: 0.5});
    const dc = x0 + (x1 - x0) * 0.25; F([PX(dc - 0.12, y1, 0), PX(dc + 0.12, y1, 0), PX(dc + 0.12, y1, 8.5), PX(dc - 0.12, y1, 8.5)], '#f0b429');
    if (!LM) for (let i = 0; i < 6; i++) { const a = dc - 0.12 + i * 0.04; Ln([PX(a, y1, 0.5), PX(a + 0.02, y1, 8)], 'rgba(40,40,40,.35)', 0.8); }
    facade('X', y0, y1, x1, 0, h, {colW: 0.1, ww: 0.75, wh: 4, fl: 30, b: 9, glass: '#89b5d4', shine: false, lit: 0.5});
    // Sheddach
    const ty = (y1 - y0) / teeth, rz = 8;
    for (let i = 0; i < teeth; i++) {
      const a = y0 + i * ty, b = a + ty;
      F([PX(x0, a, h), PX(x1, a, h), PX(x1, b, h + rz), PX(x0, b, h + rz)], i % 2 ? roof : sh(roof, 0.05));
      F([PX(x1, a, h), PX(x1, b, h), PX(x1, b, h + rz)], sh(wall, -0.2));
      win([PX(x0, b, h), PX(x1, b, h), PX(x1, b, h + rz), PX(x0, b, h + rz)], '#a9d4f0', hsh(x0 + i, y0) < 0.45, 'rgba(255,214,140,.55)');
      if (!LM) { for (let k = 1; k < 8; k++) { const x = x0 + (x1 - x0) * k / 8; Ln([PX(x, b, h), PX(x, b, h + rz)], 'rgba(60,80,110,.35)', 0.6); } }
    }
  };
  P.shed = (p) => { const {x0, y0, x1, y1, h, wall, roof} = p; boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.15), roof);
    facade('Y', x0, x1, y1, 0, h, {colW: 0.16, ww: 0.5, wh: 4, fl: 20, b: 5, glass: '#7fa6c4', lit: 0.4}); };
  P.silo = (p) => {
    const t = cyl(p.cx, p.cy, p.rr, 0, p.h, p.c, {bands: [[p.h * 0.33, 'rgba(0,0,0,.12)'], [p.h * 0.66, 'rgba(0,0,0,.12)']]});
    G.beginPath(); G.moveTo(t[0] - t[2], t[1]); G.lineTo(t[0], t[1] - 9); G.lineTo(t[0] + t[2], t[1]); G.ellipse(t[0], t[1], t[2], t[3], 0, 0, Math.PI); G.closePath();
    fillc(lg([t[0] - t[2], 0], [t[0] + t[2], 0], [[0, sh(p.c, 0.15)], [1, sh(p.c, -0.25)]]));
    const lp = PX(p.cx + p.rr * 0.7, p.cy + p.rr * 0.7, 0);
    if (!LM) { Ln([[lp[0], lp[1]], [lp[0], lp[1] - p.h]], 'rgba(80,80,80,.5)', 0.7); }
  };
  P.factory = (p) => {
    const {x0, y0, x1, y1, h, wall} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.15), null);
    facade('Y', x0, x1, y1, 0, h, {colW: 0.16, ww: 0.55, wh: 8, fl: 11, b: 3, glass: '#7aa0c0', frame: '#e8dccb', lit: 0.65});
    facade('X', y0, y1, x1, 0, h, {colW: 0.16, ww: 0.55, wh: 8, fl: 11, b: 3, glass: '#7aa0c0', frame: '#e8dccb', lit: 0.65});
    fT(x0, y0, x1, y1, h, sh(wall, 0.15)); fT(x0 + 0.03, y0 + 0.03, x1 - 0.03, y1 - 0.03, h, p.roof);
    box3(x0 + 0.5, y0 + 0.15, x0 + 0.66, y0 + 0.3, h, h + 4, '#9aa3ad');
  };
  P.chimney = (p) => { cyl(p.cx, p.cy, p.rr, 0, p.h, '#c4614b', {bands: [[p.h - 4, '#ffffff', 2.5], [p.h - 10, '#ffffff', 2.5], [p.h * 0.5, 'rgba(0,0,0,.15)']], top: '#3b2a26'}); };
  P.tank = (p) => {
    const t = cyl(p.cx, p.cy, p.rr, 0, p.h, p.c, {bands: [[p.h * 0.5, 'rgba(0,0,0,.1)']]});
    G.beginPath(); G.ellipse(t[0], t[1], t[2], t[3] + 5, 0, Math.PI, 0); G.ellipse(t[0], t[1], t[2], t[3], 0, 0, Math.PI); G.closePath();
    fillc(lg([t[0] - t[2], 0], [t[0] + t[2], 0], [[0, sh(p.c, 0.2)], [1, sh(p.c, -0.2)]]));
    if (!LM) { const b = PX(p.cx, p.cy, 0); Ln([[b[0] - t[2] * 0.4, b[1] + t[3] * 0.9], [b[0] - t[2] * 0.4, t[1] + t[3] * 0.9]], 'rgba(90,90,90,.6)', 0.8); }
  };
  P.pipe = (p) => { box3(p.x0, p.y0, p.x1, p.y1, 4, 6, '#b7c0ca'); for (let k = 0; k < 3; k++) { const x = p.x0 + (p.x1 - p.x0) * (k + 0.5) / 3; box3(x - 0.01, p.y0, x + 0.01, p.y1, 0, 4, '#8a939e'); } };
  P.hedge = (p) => boxG(p.x0, p.y0, p.x1, p.y1, 0, p.h, '#4fa65a', '#3f8f4b', '#6cc070');
  P.villa = (p) => {
    const {x0, y0, x1, y1, h, wall, roof} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.12), null);
    fY(x0, x1, y1, 0, 2, '#d9cdbb'); fX(x1, y0, y1, 0, 2, '#c4b8a5');
    facade('Y', x0, x1, y1, 0, h, {colW: 0.16, ww: 0.5, wh: 4.5, fl: 7, b: 2, t: 1, glass: '#6aa5cf', frame: '#ffffff', lit: 0.5, skip: (i, fi, n) => fi === 0 && i === 1});
    facade('X', y0, y1, x1, 0, h, {colW: 0.16, ww: 0.5, wh: 4.5, fl: 7, b: 2, t: 1, glass: '#6aa5cf', frame: '#ffffff', lit: 0.5});
    const n = Math.max(1, Math.round((x1 - x0) / 0.16)), dc = x0 + (x1 - x0) * 1.5 / n;
    F([PX(dc - 0.04, y1, 0), PX(dc + 0.04, y1, 0), PX(dc + 0.04, y1, 6.5), PX(dc - 0.04, y1, 6.5)], '#6b4a35');
    box3(dc - 0.08, y1, dc + 0.08, y1 + 0.07, 6.5, 7.5, '#ffffff');
    roofHip(x0, y0, x1, y1, h, 11, roof);
    box3(x1 - 0.14, y0 + 0.1, x1 - 0.08, y0 + 0.16, h + 3, h + 11, '#c9b8a8');
  };
  P.modern = (p) => {
    const {x0, y0, x1, y1, h, wall, accent} = p, h1 = 8;
    boxG(x0, y0, x1, y1, 0, h1, wall, sh(wall, -0.12), null);
    win([PX(x0 + 0.06, y1, 1), PX(x1 - 0.22, y1, 1), PX(x1 - 0.22, y1, h1 - 1), PX(x0 + 0.06, y1, h1 - 1)], '#5b8fae', true);
    fY(x1 - 0.2, x1 - 0.04, y1, 0, h1, accent);
    facade('X', y0, y1, x1, 0, h1, {colW: 0.2, ww: 0.7, wh: 5, fl: 10, b: 1.5, glass: '#5b8fae', lit: 0.6});
    fT(x0 - 0.02, y0 - 0.02, x1 + 0.02, y1 + 0.02, h1, '#f5f5f2'); fY(x0 - 0.02, x1 + 0.02, y1 + 0.02, h1 - 1, h1, '#dcdcd6'); fX(x1 + 0.02, y0 - 0.02, y1 + 0.02, h1 - 1, h1, '#c4c4be');
    const ux0 = x0, ux1 = x0 + (x1 - x0) * 0.62, uy0 = y0, uy1 = y0 + (y1 - y0) * 0.75;
    boxG(ux0, uy0, ux1, uy1, h1, h1 + 8, accent, sh(accent, -0.15), null);
    win([PX(ux0 + 0.05, uy1, h1 + 1.5), PX(ux1 - 0.05, uy1, h1 + 1.5), PX(ux1 - 0.05, uy1, h1 + 6.5), PX(ux0 + 0.05, uy1, h1 + 6.5)], '#5b8fae', true);
    win([PX(ux1, uy1 - 0.05, h1 + 1.5), PX(ux1, uy0 + 0.05, h1 + 1.5), PX(ux1, uy0 + 0.05, h1 + 6.5), PX(ux1, uy1 - 0.05, h1 + 6.5)], sh('#5b8fae', -0.1), false);
    fT(ux0 - 0.02, uy0 - 0.02, ux1 + 0.02, uy1 + 0.02, h1 + 8, '#f5f5f2'); fY(ux0 - 0.02, ux1 + 0.02, uy1 + 0.02, h1 + 7, h1 + 8, '#dcdcd6'); fX(ux1 + 0.02, uy0 - 0.02, uy1 + 0.02, h1 + 7, h1 + 8, '#c4c4be');
    // Solarmodule
    if (!LM) { const sx = x0 + (x1 - x0) * 0.68; F([PX(sx, y0 + 0.08, h1 + 0.5), PX(x1 - 0.04, y0 + 0.08, h1 + 0.5), PX(x1 - 0.04, y0 + 0.3, h1 + 3), PX(sx, y0 + 0.3, h1 + 3)], '#34558a'); }
  };
  // Glasfassade (Hochhaus)
  function glassBox(x0, y0, x1, y1, z0, z1, g, lobby) {
    const a = PX(x0, y1, z1), b = PX(x0, y1, z0);
    fY(x0, x1, y1, z0, z1, lg(a, b, [[0, sh(g[0], 0.25)], [1, sh(g[0], -0.06)]]));
    const c2 = PX(x1, y1, z1), d2 = PX(x1, y1, z0);
    fX(x1, y0, y1, z0, z1, lg(c2, d2, [[0, sh(g[1], 0.1)], [1, sh(g[1], -0.2)]]));
    const lx = x1 - x0, ly = y1 - y0, nx = Math.max(3, Math.round(lx / 0.09)), ny = Math.max(3, Math.round(ly / 0.09)), fl = 6;
    const zs = z0 + (lobby ? 9 : 1);
    if (LM) {
      for (let z = zs; z + 4 <= z1 - 2; z += fl) {
        for (let i = 0; i < nx; i++) if (hsh(x0 * 7 + i, z) < 0.42) { const xa = x0 + lx * i / nx + 0.01, xb = x0 + lx * (i + 1) / nx - 0.01;
          win([PX(xa, y1, z), PX(xb, y1, z), PX(xb, y1, z + 4), PX(xa, y1, z + 4)], 0, true, hsh(i, z) < 0.3 ? '#cfe6ff' : LIT); }
        for (let i = 0; i < ny; i++) if (hsh(y0 * 5 + i, z + 3) < 0.42) { const ya = y0 + ly * i / ny + 0.01, yb = y0 + ly * (i + 1) / ny - 0.01;
          win([PX(x1, ya, z), PX(x1, yb, z), PX(x1, yb, z + 4), PX(x1, ya, z + 4)], 0, true, hsh(i, z) < 0.3 ? '#cfe6ff' : LIT); }
      }
    } else {
      G.lineWidth = 0.7;
      G.beginPath();
      for (let z = zs + 5; z < z1 - 1; z += fl) { const p1 = PX(x0, y1, z), p2 = PX(x1, y1, z), p3 = PX(x1, y0, z); G.moveTo(p1[0], p1[1]); G.lineTo(p2[0], p2[1]); G.lineTo(p3[0], p3[1]); }
      G.strokeStyle = 'rgba(255,255,255,.45)'; G.stroke();
      G.beginPath();
      for (let i = 1; i < nx; i++) { const x = x0 + lx * i / nx, p1 = PX(x, y1, zs), p2 = PX(x, y1, z1); G.moveTo(p1[0], p1[1]); G.lineTo(p2[0], p2[1]); }
      for (let i = 1; i < ny; i++) { const y = y0 + ly * i / ny, p1 = PX(x1, y, zs), p2 = PX(x1, y, z1); G.moveTo(p1[0], p1[1]); G.lineTo(p2[0], p2[1]); }
      G.strokeStyle = 'rgba(30,60,110,.14)'; G.stroke();
      // Spiegelung
      const hh = z1 - z0;
      F([PX(x0 + lx * 0.08, y1, z0 + hh * 0.05), PX(x0 + lx * 0.22, y1, z0 + hh * 0.05), PX(x0 + lx * 0.62, y1, z1), PX(x0 + lx * 0.48, y1, z1)], 'rgba(255,255,255,.2)');
      F([PX(x0 + lx * 0.26, y1, z0 + hh * 0.05), PX(x0 + lx * 0.31, y1, z0 + hh * 0.05), PX(x0 + lx * 0.71, y1, z1), PX(x0 + lx * 0.66, y1, z1)], 'rgba(255,255,255,.14)');
      F([PX(x1, y1 - ly * 0.15, z0 + hh * 0.3), PX(x1, y1 - ly * 0.3, z0 + hh * 0.3), PX(x1, y1 - ly * 0.6, z1), PX(x1, y1 - ly * 0.45, z1)], 'rgba(255,255,255,.08)');
      Ln([PX(x1, y1, z0), PX(x1, y1, z1)], 'rgba(255,255,255,.7)', 0.9);
    }
    if (lobby) {
      fY(x0, x1, y1, z0, z0 + 8, '#3e5f80'); fX(x1, y0, y1, z0, z0 + 8, '#2f4b68');
      win([PX(x0 + lx * 0.38, y1, 0), PX(x0 + lx * 0.62, y1, 0), PX(x0 + lx * 0.62, y1, 6), PX(x0 + lx * 0.38, y1, 6)], '#a9d8f5', true, LIT2);
      box3(x0 + lx * 0.32, y1, x0 + lx * 0.68, y1 + 0.08, 7, 8.5, '#e8edf3');
    }
  }
  function roofRim(x0, y0, x1, y1, z) {
    fT(x0, y0, x1, y1, z, '#eef2f7'); fT(x0 + 0.035, y0 + 0.035, x1 - 0.035, y1 - 0.035, z, '#c3cdd9');
    fY(x0 + 0.035, x1 - 0.035, y0 + 0.035, z - 1.2, z, '#b0bccb');
  }
  P.tower = (p) => {
    let {x0, y0, x1, y1, h, g} = p;
    glassBox(x0, y0, x1, y1, 0, h, g, true);
    let top = h;
    if (p.tier) { roofRim(x0, y0, x1, y1, h); const m = p.tier.m; x0 += m; y0 += m; x1 -= m; y1 -= m; glassBox(x0, y0, x1, y1, h, h + p.tier.h, g, false); top = h + p.tier.h; }
    roofRim(x0, y0, x1, y1, top);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, lx = x1 - x0;
    if (p.roof === 'heli' && lx > 0.45) {
      const c = PX(cx, cy, top + 0.5); E(c[0], c[1], lx * 18, lx * 9, '#4b5266');
      if (!LM) { G.strokeStyle = cc('#ffd23f'); G.lineWidth = 1; G.beginPath(); G.ellipse(c[0], c[1], lx * 14, lx * 7, 0, 0, 6.2832); G.stroke();
        G.fillStyle = cc('#ffffff'); G.font = '900 6px sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.save(); G.translate(c[0], c[1]); G.scale(1, 0.55); G.fillText('H', 0, 0.5); G.restore(); }
      [[x0 + 0.06, y0 + 0.06], [x1 - 0.06, y0 + 0.06], [x1 - 0.06, y1 - 0.06], [x0 + 0.06, y1 - 0.06]].forEach(q => { const l = PX(q[0], q[1], top + 1); glow(l[0], l[1], 3, '120,255,170', 1); });
    } else if (p.roof === 'garden') {
      fT(x0 + 0.08, y0 + 0.08, x1 - 0.08, y1 - 0.08, top + 0.5, '#8fd07a');
      tree(cx - 0.05, cy - 0.08, 0.45, 'round'); tree(cx + 0.12, cy + 0.08, 0.4, 'round'); tree(cx - 0.12, cy + 0.12, 0.35, 'bush');
    } else {
      box3(x0 + 0.08, y0 + 0.08, x0 + 0.22, y0 + 0.2, top, top + 4, '#d6dce4');
      box3(x0 + 0.28, y0 + 0.08, x0 + 0.42, y0 + 0.2, top, top + 4, '#d6dce4');
      if (lx > 0.4) cyl(x1 - 0.16, y1 - 0.18, 0.07, top + 2, top + 9, '#9fb3c8');
    }
    if (p.ant) { const ax = p.ax, ay = p.ay, b = PX(ax, ay, top), t = PX(ax, ay, top + p.ant); E(b[0], b[1], 2.2, 1.1, '#9aa5b5'); Ln([b, t], '#8a94a6', 1.1); Ln([PX(ax - 0.04, ay, top + p.ant * 0.4), PX(ax + 0.04, ay, top + p.ant * 0.4)], '#8a94a6', 0.8); }
    if (p.roof === 'ac' && lx > 0.45 && hsh(x0, y1) < 0.6) { const d = PX(x1 - 0.12, y0 + 0.14, top + 3); Ln([PX(x1 - 0.12, y0 + 0.14, top), d], '#9aa5b5', 1); E(d[0], d[1] - 1, 3.2, 2.4, '#f1f4f8'); E(d[0] + 0.6, d[1] - 1.3, 2, 1.4, '#cdd5e0'); }
  };
  P.tree = (p) => tree(p.x, p.y, p.s, p.sp);
  P.bench = (p) => bench(p.x, p.y);
  P.fountain = (p) => {
    const t = cyl(p.x, p.y, 0.2, 0, 3.5, '#d9d3c7', {top: '#cfc8bb'});
    E(t[0], t[1] + 0.3, t[2] * 0.85, t[3] * 0.85, '#79c9ef');
    cyl(p.x, p.y, 0.035, 3, 10, '#d9d3c7');
    const b = PX(p.x, p.y, 10); E(b[0], b[1], 5, 2.5, '#cfc8bb'); E(b[0], b[1] - 0.3, 4, 1.8, '#8fd5f5');
  };
  P.stall = (p) => {
    const {x, y, c} = p;
    box3(x - 0.07, y - 0.05, x + 0.07, y + 0.05, 0, 5, '#c08a58');
    if (!LM) { E(PX(x - 0.03, y + 0.02, 5)[0], PX(x - 0.03, y + 0.02, 5)[1] - 0.6, 1.3, 0.8, '#ff6b6b'); E(PX(x + 0.03, y, 5)[0], PX(x + 0.03, y, 5)[1] - 0.6, 1.3, 0.8, '#ffd23f'); }
    [[x - 0.08, y + 0.06], [x + 0.08, y + 0.06]].forEach(q => Ln([PX(q[0], q[1], 0), PX(q[0], q[1], 10)], '#6b4a35', 0.8));
    for (let i = 0; i < 4; i++) { const a = x - 0.09 + i * 0.045, b2 = a + 0.045;
      F([PX(a, y - 0.08, 12), PX(b2, y - 0.08, 12), PX(b2, y + 0.09, 9.5), PX(a, y + 0.09, 9.5)], i % 2 ? '#ffffff' : c); }
    fY(x - 0.09, x + 0.09, y + 0.09, 8.5, 9.5, sh(c, -0.1));
  };
  // ---------------------------------------------------------------- Schiffe
  function hullPts(x0, x1, y0, y1, dir) {
    const xm = (x0 + x1) / 2, bl = Math.min(0.35, (y1 - y0) * 0.3);
    return dir > 0 ? [[x0, y0 + 0.04], [xm, y0], [x1, y0 + 0.04], [x1, y1 - bl], [xm, y1], [x0, y1 - bl]]
                   : [[x0, y0 + bl], [xm, y0], [x1, y0 + bl], [x1, y1 - 0.04], [xm, y1], [x0, y1 - 0.04]];
  }
  function ship(o) {
    const {x0, x1, y0, y1, hull} = o, pts = hullPts(x0, x1, y0, y1, 1);
    if (!LM) { const w = PX((x0 + x1) / 2, (y0 + y1) / 2, -4); E(w[0] + 8, w[1] + 3, (y1 - y0) * 15, (y1 - y0) * 6, 'rgba(20,60,100,.13)'); }
    prism(pts, -5, 0, '#3b3f4a'); prism(pts, 0, 7, hull);
    if (!LM) Ln([PX(x1, y0 + 0.05, 5), PX(x1, y1 - 0.35, 5), PX((x0 + x1) / 2, y1, 5)], '#ffffff', 1);
    F(pts.map(q => PX(q[0], q[1], 7)), '#c9b99c');
    const xm = (x0 + x1) / 2;
    if (o.cargo) {
      // Brücke hinten + Container
      box3(x0 + 0.08, y0 + 0.12, x1 - 0.08, y0 + 0.5, 7, 24, '#f4f6f8');
      facade('Y', x0 + 0.08, x1 - 0.08, y0 + 0.5, 7, 24, {colW: 0.12, ww: 0.6, wh: 2.6, fl: 5, b: 3, glass: '#3e6c96', lit: 0.7});
      facade('X', y0 + 0.12, y0 + 0.5, x1 - 0.08, 7, 24, {colW: 0.1, ww: 0.6, wh: 2.6, fl: 5, b: 3, glass: '#3e6c96', lit: 0.7});
      box3(x0 + 0.04, y0 + 0.4, x1 - 0.04, y0 + 0.5, 22, 24, '#e3e7ec');
      cyl(xm, y0 + 0.25, 0.08, 24, 32, '#e8573f', {bands: [[30, '#222', 2]]});
      const cols = CPAL.cont; let k = 0;
      for (let y = y0 + 0.6; y + 0.42 < y1 - 0.4; y += 0.44) for (let i = 0; i < 2; i++) {
        const n = 1 + ((k * 7 + 3) % 3), xa = x0 + 0.08 + i * 0.3; for (let s = 0; s < n; s++) { const c = cols[(k * 3 + s * 5) % cols.length];
          boxG(xa, y, xa + 0.27, y + 0.4, 7 + s * 6, 13 + s * 6, c, sh(c, -0.22), sh(c, 0.12)); } k++;
      }
    } else {
      // Passagierschiff
      box3(x0 + 0.1, y0 + 0.3, x1 - 0.1, y1 - 0.5, 7, 14, '#ffffff');
      facade('X', y0 + 0.3, y1 - 0.5, x1 - 0.1, 7, 14, {colW: 0.1, ww: 0.55, wh: 2.6, fl: 6, b: 2.5, glass: '#3e6c96', lit: 0.8, shine: false});
      box3(x0 + 0.16, y0 + 0.5, x1 - 0.16, y1 - 0.9, 14, 20, '#f6f6f6');
      facade('X', y0 + 0.5, y1 - 0.9, x1 - 0.16, 14, 20, {colW: 0.1, ww: 0.55, wh: 2.4, fl: 6, b: 2, glass: '#3e6c96', lit: 0.8, shine: false});
      cyl(xm, y0 + 0.9, 0.08, 20, 29, '#2f84c9', {bands: [[27, '#ffffff', 2]]});
    }
  }
  function boat(b) {
    const y = b.pos, dir = b.v > 0 ? 1 : -1, x = b.x;
    const L = b.type === 'ferry' ? 0.95 : b.type === 'tug' ? 0.5 : 0.42, w = b.type === 'ferry' ? 0.3 : 0.2;
    const y0 = y - L / 2, y1 = y + L / 2, x0 = x - w / 2, x1 = x + w / 2, pts = hullPts(x0, x1, y0, y1, dir);
    // Bugwelle / Kielwasser
    const st = PX(x, dir > 0 ? y0 : y1, -4), en = PX(x, dir > 0 ? y0 - 0.9 : y1 + 0.9, -4);
    G.fillStyle = 'rgba(255,255,255,.35)'; G.beginPath(); G.moveTo(st[0] - 5, st[1]); G.lineTo(en[0], en[1]); G.lineTo(st[0] + 5, st[1]); G.fill();
    E(PX(x, y, -4)[0] + 4, PX(x, y, -4)[1] + 1.5, L * 16, L * 7, 'rgba(20,60,100,.13)');
    prism(pts, -4, 2.5, b.type === 'ferry' ? '#2f84c9' : b.c);
    F(pts.map(q => PX(q[0], q[1], 2.5)), '#e9dfc9');
    if (b.type === 'tug') { box3(x - 0.06, y - 0.08, x + 0.06, y + 0.06, 2.5, 8, '#ffffff'); cyl(x, y - dir * 0.12, 0.03, 2.5, 11, '#ffd23f'); }
    else if (b.type === 'ferry') { box3(x0 + 0.04, y0 + 0.18, x1 - 0.04, y1 - 0.18, 2.5, 8, '#ffffff');
      facade('X', y0 + 0.18, y1 - 0.18, x1 - 0.04, 2.5, 8, {colW: 0.08, ww: 0.55, wh: 2.4, fl: 6, b: 1.8, glass: '#3e6c96', shine: false}); box3(x - 0.05, y - 0.08, x + 0.05, y + 0.08, 8, 11, '#ffd23f'); }
    else { const m = PX(x, y, 2.5), t = PX(x, y, 26); Ln([m, t], '#6b4a35', 1);
      G.fillStyle = '#ffffff'; G.beginPath(); G.moveTo(t[0], t[1] + 1); G.lineTo(t[0], m[1] - 3); G.lineTo(t[0] + dir * 12, m[1] - 4); G.closePath(); G.fill();
      G.fillStyle = '#ff6b6b'; G.beginPath(); G.moveTo(t[0], t[1] + 6); G.lineTo(t[0], m[1] - 4); G.lineTo(t[0] - dir * 7, m[1] - 4); G.closePath(); G.fill(); }
  }

  // ---------------------------------------------------------------- Heldenzentrale
  const hqH = () => { const lvl = Object.values(S.rooms).reduce((a, b) => a + b, 0); return 54 + Math.min(lvl, 45) * 1.3; };
  function hqMain() {
    const x0 = C - 1 + 0.1, y0 = C - 1 + 0.1, x1 = C - 0.1, y1 = C - 0.1, Ht = hqH(), lvl = Object.values(S.rooms).reduce((a, b) => a + b, 0);
    // Sockel
    boxG(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, 0, 11, '#3b4a8f', '#2c3770', '#56649f');
    win([PX(x0 + 0.25, y1 + 0.03, 0), PX(x1 - 0.25, y1 + 0.03, 0), PX(x1 - 0.25, y1 + 0.03, 8), PX(x0 + 0.25, y1 + 0.03, 8)], '#9fe9ff', true, '#bff4ff');
    fY(x0 - 0.03, x1 + 0.03, y1 + 0.03, 9.5, 11, '#5ef0ff'); fX(x1 + 0.03, y0 - 0.03, y1 + 0.03, 9.5, 11, '#36c6dc');
    lit(() => { G.fillStyle = '#7ff6ff'; path([PX(x0 - 0.03, y1 + 0.03, 9.5), PX(x1 + 0.03, y1 + 0.03, 9.5), PX(x1 + 0.03, y1 + 0.03, 11), PX(x0 - 0.03, y1 + 0.03, 11)]); G.fill();
      path([PX(x1 + 0.03, y1 + 0.03, 9.5), PX(x1 + 0.03, y0 - 0.03, 9.5), PX(x1 + 0.03, y0 - 0.03, 11), PX(x1 + 0.03, y1 + 0.03, 11)]); G.fill(); });
    // Turm (zwei Stufen)
    const a0 = x0 + 0.07, b0 = y0 + 0.07, a1 = x1 - 0.07, b1 = y1 - 0.07, split = lvl >= 12 ? Ht * 0.72 : Ht;
    glassBox(a0, b0, a1, b1, 11, split, ['#7f93ff', '#4352c0'], false);
    let top = split, c0 = a0, d0 = b0, c1 = a1, d1 = b1;
    if (lvl >= 12) { roofRim(a0, b0, a1, b1, split); c0 += 0.08; d0 += 0.08; c1 -= 0.08; d1 -= 0.08; glassBox(c0, d0, c1, d1, split, Ht, ['#8ea0ff', '#4b5ad0'], false); top = Ht; }
    // Leuchtstreifen an den Kanten
    const strip = (pts) => { Ln(pts, '#6ff3ff', 1.6); lit(() => { G.strokeStyle = '#8ff7ff'; G.lineWidth = 2; G.beginPath(); G.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => G.lineTo(q[0], q[1])); G.stroke(); }); };
    strip([PX(a1, b1, 11), PX(a1, b1, split)]); strip([PX(a0, b1, 11), PX(a0, b1, split)]); strip([PX(a1, b0, 11), PX(a1, b0, split)]);
    // Krone
    fY(c0, c1, d1, top - 5, top, '#ffd23f'); fX(c1, d0, d1, top - 5, top, '#e0a915');
    fT(c0, d0, c1, d1, top, '#e9ecff'); fT(c0 + 0.04, d0 + 0.04, c1 - 0.04, d1 - 0.04, top, '#a8b2e8');
    lit(() => { G.fillStyle = 'rgba(255,220,120,.9)'; path([PX(c0, d1, top - 5), PX(c1, d1, top - 5), PX(c1, d1, top), PX(c0, d1, top)]); G.fill(); });
    // Logo (Schild mit Stern) auf der Vorderseite
    const lp = PX((a0 + a1) / 2, b1, split - 16);
    const star = (cx, cy, r) => { G.beginPath(); for (let k = 0; k < 10; k++) { const ang = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; G.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); } G.closePath(); };
    G.beginPath(); G.moveTo(lp[0] - 8, lp[1] - 9); G.lineTo(lp[0] + 8, lp[1] - 5); G.lineTo(lp[0] + 8, lp[1] + 3); G.quadraticCurveTo(lp[0] + 7, lp[1] + 10, lp[0], lp[1] + 13); G.quadraticCurveTo(lp[0] - 7, lp[1] + 8, lp[0] - 8, lp[1]); G.closePath();
    if (LM) { lit(() => { G.fillStyle = '#ffe27a'; G.fill(); }); } else { G.fillStyle = '#ffd23f'; G.fill(); G.lineWidth = 1.2; G.strokeStyle = '#fff6c9'; G.stroke(); star(lp[0], lp[1] + 1.5, 5.5); G.fillStyle = '#3b4ab8'; G.fill(); }
    // Mast
    const cx = (c0 + c1) / 2, cy = (d0 + d1) / 2, mb = PX(cx, cy, top), mt = PX(cx, cy, top + 22);
    Ln([mb, mt], '#cfd6ff', 1.6); Ln([PX(cx - 0.06, cy, top + 9), PX(cx + 0.06, cy, top + 9)], '#cfd6ff', 1);
    const dsh = PX(c0 + 0.12, d0 + 0.14, top); E(dsh[0], dsh[1] - 3, 4.5, 3, '#f4f6ff'); E(dsh[0] + 0.5, dsh[1] - 3.3, 3, 1.8, '#c9d0f0');
  }
  function roomBld(o) {
    const R0 = ROOMS[o.room], l = S.rooms[R0.id], x = o.gx, y = o.gy;
    if (!l) return site(o, R0);
    const lv = Math.min(l, 10), ins = 0.22 - lv * 0.013, x0 = x + ins, y0 = y + ins, x1 = x + 1 - ins, y1 = y + 1 - ins, h = 12 + lv * 2.6;
    const c = R0.color, wl = '#f5f7fc', wr = '#d6dbe8', id = R0.id, maxed = l >= R0.max;
    // Grundbau
    boxG(x0, y0, x1, y1, 0, h, wl, wr, null);
    fY(x0, x1, y1, 0, 2, '#b9c0d3'); fX(x1, y0, y1, 0, 2, '#a3abc0');
    fY(x0, x1, y1, h - 3.5, h, c); fX(x1, y0, y1, h - 3.5, h, sh(c, -0.2));
    if (id === 'werkstatt' || id === 'hangar') {
      const dc = (x0 + x1) / 2, w = (x1 - x0) * (id === 'hangar' ? 0.36 : 0.28);
      F([PX(dc - w, y1, 0), PX(dc + w, y1, 0), PX(dc + w, y1, h - 5), PX(dc - w, y1, h - 5)], '#8f99ad');
      if (!LM) { for (let z = 2; z < h - 5; z += 2.2) Ln([PX(dc - w, y1, z), PX(dc + w, y1, z)], 'rgba(0,0,0,.14)', 0.6);
        for (let i = 0; i < 8; i++) { const a = dc - w + 2 * w * i / 8; F([PX(a, y1, h - 5), PX(a + w / 8, y1, h - 5), PX(a + w / 8, y1, h - 4), PX(a, y1, h - 4)], i % 2 ? '#222' : '#ffd23f'); } }
      facade('X', y0, y1, x1, 0, h - 3.5, {colW: 0.15, ww: 0.6, wh: 5, fl: 8, b: 3, glass: '#8fd0f5', lit: 0.8});
    } else {
      const glassC = id === 'training' || id === 'labor' ? sh(c, 0.55) : '#8fd0f5';
      facade('Y', x0, x1, y1, 0, h - 3.5, {colW: 0.14, ww: id === 'training' ? 0.85 : 0.6, wh: 5.5, fl: 8, b: 2.5, glass: glassC, lit: 0.85, litC: '#fff0c8'});
      facade('X', y0, y1, x1, 0, h - 3.5, {colW: 0.14, ww: id === 'training' ? 0.85 : 0.6, wh: 5.5, fl: 8, b: 2.5, glass: glassC, lit: 0.85, litC: '#fff0c8'});
      if (id === 'quartier' && lv >= 2) for (let z = 10; z < h - 4; z += 8) box3(x0 + (x1 - x0) * 0.2, y1, x0 + (x1 - x0) * 0.5, y1 + 0.06, z - 1, z, c);
    }
    // Eingang
    if (lv >= 3) box3(x0 + (x1 - x0) * 0.62, y1, x0 + (x1 - x0) * 0.9, y1 + 0.08, 7, 8.5, c);
    // Dach
    fT(x0, y0, x1, y1, h, '#eef1f8'); fT(x0 + 0.03, y0 + 0.03, x1 - 0.03, y1 - 0.03, h, '#c5ccdc');
    let top = h;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (lv >= 5 && id !== 'hangar') { const m = (x1 - x0) * 0.22; boxG(x0 + m * 0.5, y0 + m * 0.5, x1 - m * 1.5, y1 - m * 1.5, h, h + 7, sh(c, 0.35), sh(c, 0.1), sh(c, 0.5));
      facade('Y', x0 + m * 0.5, x1 - m * 1.5, y1 - m * 1.5, h, h + 7, {colW: 0.12, ww: 0.6, wh: 3.5, fl: 9, b: 1.8, glass: '#8fd0f5', lit: 0.9}); top = h + 7; }
    // Besonderheiten je Raum
    if (id === 'hangar') { const rh = 6 + lv * 0.5; roofGable(x0, y0, x1, y1, h, rh, 'x', sh(c, 0.1), wl, wr); top = h + rh; }
    else if (id === 'leitstelle') { const d = PX(cx + 0.05, cy + 0.05, top + 4); Ln([PX(cx + 0.05, cy + 0.05, top), d], '#8a94a6', 1.2); E(d[0], d[1] - 2, 6 + lv * 0.3, 4, '#f4f6ff'); E(d[0] + 1, d[1] - 2.6, 4, 2.4, '#cfd6ef'); Ln([[d[0] + 1, d[1] - 2.6], [d[0] + 4, d[1] - 7]], '#8a94a6', 0.8); }
    else if (id === 'funkturm') { const mh = 12 + lv * 3, b = PX(cx, cy, top), t = PX(cx, cy, top + mh);
      Ln([[b[0] - 3, b[1]], t, [b[0] + 3, b[1]]], '#d6dbe8', 1.1); for (let k = 1; k < 5; k++) { const f = k / 5, w = 3 * (1 - f); Ln([[b[0] - w, b[1] - mh * f], [b[0] + w, b[1] - mh * f]], '#d6dbe8', 0.7); }
      glow(t[0], t[1], 7, '255,80,90', 1); }
    else if (id === 'labor') { const d = PX(cx, cy, top); G.beginPath(); G.ellipse(d[0], d[1], 8 + lv * 0.4, 9 + lv * 0.5, 0, Math.PI, 0); G.closePath(); fillc(LM ? 0 : lg([d[0] - 8, 0], [d[0] + 8, 0], [[0, '#c9ffe6'], [1, '#5fd3a0']]));
      glow(d[0], d[1] - 5, 12, '120,255,180', 0.7); }
    else if (id === 'training') { const d = PX(cx, cy, top + 0.5); if (!LM) { G.strokeStyle = cc('#ff8a7a'); G.lineWidth = 2; G.beginPath(); G.ellipse(d[0], d[1], (x1 - x0) * 16, (x1 - x0) * 8, 0, 0, 6.2832); G.stroke(); } }
    else if (id === 'werkstatt') { cyl(x0 + 0.12, y0 + 0.12, 0.05, top, top + 9, '#9aa3ad'); }
    else if (id === 'quartier') { for (let k = 0; k < Math.min(3, 1 + Math.floor(lv / 3)); k++) box3(x0 + 0.06 + k * 0.12, y0 + 0.05, x0 + 0.15 + k * 0.12, y0 + 0.13, top, top + 3, '#d6dce4'); }
    if (maxed) { strokeGold(x0, y0, x1, y1, h); }
    // Schild mit Symbol
    if (!LM) { const sp = PX(x1 - 0.02, y1 - 0.02, top + 2);
      G.fillStyle = 'rgba(0,0,0,.18)'; G.beginPath(); G.arc(sp[0], sp[1] - 7, 8, 0, 6.2832); G.fill();
      G.fillStyle = maxed ? '#ffd23f' : '#ffffff'; G.beginPath(); G.arc(sp[0], sp[1] - 8, 8, 0, 6.2832); G.fill();
      G.fillStyle = c; G.beginPath(); G.arc(sp[0], sp[1] - 8, 6.5, 0, 6.2832); G.fill();
      G.font = '8px sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillStyle = '#000'; G.fillText(R0.icon, sp[0], sp[1] - 7.5);
      G.font = '900 6px -apple-system,system-ui,sans-serif'; G.fillStyle = '#ffffff'; G.strokeStyle = '#1a1d44'; G.lineWidth = 2; G.strokeText(l, sp[0] + 7, sp[1] - 1); G.fillText(l, sp[0] + 7, sp[1] - 1); G.textBaseline = 'alphabetic'; }
  }
  function strokeGold(x0, y0, x1, y1, h) { Ln([PX(x0, y1, h), PX(x1, y1, h), PX(x1, y0, h)], '#ffd23f', 1.6); Ln([PX(x1, y1, 0), PX(x1, y1, h)], '#ffe78a', 1.2); }
  function site(o, R0) {
    const x = o.gx, y = o.gy, x0 = x + 0.12, y0 = y + 0.12, x1 = x + 0.88, y1 = y + 0.88;
    fT(x0, y0, x1, y1, 0.3, '#e7d3a8');
    if (!LM) { for (let k = 0; k < 3; k++) { const p = PX(x0 + 0.2 + k * 0.2, y0 + 0.3 + (k % 2) * 0.25, 0.3); E(p[0], p[1], 3, 1.4, 'rgba(150,110,60,.25)'); } }
    // Material
    box3(x0 + 0.08, y0 + 0.1, x0 + 0.3, y0 + 0.24, 0.3, 3, '#c79a62'); box3(x0 + 0.1, y0 + 0.12, x0 + 0.28, y0 + 0.22, 3, 5, '#d9b07a');
    box3(x0 + 0.08, y0 + 0.34, x0 + 0.2, y0 + 0.46, 0.3, 4, '#9aa3ad');
    if (o.room % 2 === 0) { // kleiner Baukran
      const cx = x1 - 0.18, cy = y0 + 0.2; box3(cx - 0.025, cy - 0.025, cx + 0.025, cy + 0.025, 0, 30, '#ffc233');
      box3(cx - 0.3, cy - 0.02, cx + 0.12, cy + 0.02, 30, 32.5, '#ffc233'); box3(cx + 0.06, cy - 0.04, cx + 0.12, cy + 0.04, 32.5, 35, '#7a818c');
      const hk = PX(cx - 0.24, cy, 30); Ln([hk, [hk[0], hk[1] + 14]], '#3d4258', 0.7); E(hk[0], hk[1] + 15, 1.4, 1, '#3d4258');
    }
    // Absperrung (rot-weiß)
    const posts = [];
    for (let i = 0; i <= 4; i++) { posts.push([x0 + (x1 - x0) * i / 4, y1]); }
    for (let i = 0; i < 4; i++) posts.push([x1, y0 + (y1 - y0) * i / 4]);
    posts.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1])).forEach(q => box3(q[0] - 0.012, q[1] - 0.012, q[0] + 0.012, q[1] + 0.012, 0, 5, '#f5f5f5'));
    for (let i = 0; i < 4; i++) { const a = x0 + (x1 - x0) * i / 4, b = x0 + (x1 - x0) * (i + 1) / 4; F([PX(a, y1, 3), PX(b, y1, 3), PX(b, y1, 4.6), PX(a, y1, 4.6)], i % 2 ? '#ffffff' : '#ff5d5d'); }
    for (let i = 0; i < 4; i++) { const a = y0 + (y1 - y0) * i / 4, b = y0 + (y1 - y0) * (i + 1) / 4; F([PX(x1, a, 3), PX(x1, b, 3), PX(x1, b, 4.6), PX(x1, a, 4.6)], i % 2 ? '#e8e8e8' : '#e04848'); }
    // Schild
    if (!LM) { const p = PX(x + 0.5, y + 0.55, 0); Ln([p, [p[0], p[1] - 10]], '#6b4a35', 1.2);
      G.fillStyle = 'rgba(0,0,0,.2)'; G.beginPath(); G.arc(p[0], p[1] - 15, 8.5, 0, 6.2832); G.fill();
      G.fillStyle = '#ffffff'; G.beginPath(); G.arc(p[0], p[1] - 16, 8.5, 0, 6.2832); G.fill();
      G.fillStyle = '#34c27a'; G.beginPath(); G.arc(p[0], p[1] - 16, 7, 0, 6.2832); G.fill();
      G.fillStyle = '#fff'; G.font = '900 12px -apple-system,system-ui,sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillText('+', p[0], p[1] - 15.5);
      G.font = '8px sans-serif'; G.globalAlpha = 0.85; G.fillText(R0.icon, p[0] + 9, p[1] - 24); G.globalAlpha = 1; G.textBaseline = 'alphabetic'; }
  }
  function pad(o) {
    const x = o.gx + 0.5, y = o.gy + 0.5, t = cyl(x, y, 0.36, 0, 2.5, '#465072', {top: '#4f5a80'});
    if (!LM) { G.strokeStyle = '#ffd23f'; G.lineWidth = 1.6; G.beginPath(); G.ellipse(t[0], t[1], t[2] * 0.72, t[3] * 0.72, 0, 0, 6.2832); G.stroke();
      G.strokeStyle = 'rgba(255,255,255,.6)'; G.lineWidth = 0.8; G.beginPath(); G.ellipse(t[0], t[1], t[2] * 0.9, t[3] * 0.9, 0, 0, 6.2832); G.stroke();
      G.save(); G.translate(t[0], t[1]); G.scale(1, 0.55); G.fillStyle = '#ffd23f'; G.font = '900 13px -apple-system,system-ui,sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillText('H', 0, 1); G.restore(); G.textBaseline = 'alphabetic'; }
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, lx = t[0] + Math.cos(a) * t[2] * 0.9, ly = t[1] + Math.sin(a) * t[3] * 0.9; if (!LM) E(lx, ly, 1, 0.6, '#9ff3ff'); glow(lx, ly, 4, '140,245,255', 1); }
  }

  // ---------------------------------------------------------------- Neue Viertel (Version 4.1)
  function palm(x, y, s) {
    const p = PX(x, y, 0), X = p[0], Y = p[1];
    if (!LM) E(X + 4 * s, Y + 0.5, 10 * s, 4 * s, 'rgba(30,60,40,.16)');
    const tx = X + 5 * s, ty = Y - 24 * s;
    for (let k = 0; k <= 8; k++) { const u = k / 8, cx = X + (tx - X) * u * u, cy = Y + (ty - Y) * u; E(cx, cy, 1.6 * s * (1.15 - u * 0.4), 1.2 * s, k % 2 ? '#9a6a3c' : '#b07c48'); }
    const fr = [[-1, 0.2], [-0.6, -0.6], [0, -1], [0.7, -0.5], [1, 0.25], [0.3, 0.6], [-0.4, 0.55]];
    fr.forEach((f, k) => {
      const ex = tx + f[0] * 13 * s, ey = ty + 4 * s + f[1] * 5 * s, mx = tx + f[0] * 7 * s, my = ty - 3 * s + f[1] * 2 * s;
      G.beginPath(); G.moveTo(tx, ty); G.quadraticCurveTo(mx, my - 2 * s, ex, ey); G.quadraticCurveTo(mx, my + 1.5 * s, tx, ty + 1.5 * s); G.closePath();
      fillc(k % 2 ? '#3f9b4a' : '#4fb35a');
    });
    if (!LM) { E(tx - 1.2 * s, ty + 1.8 * s, 1.3 * s, 1.3 * s, '#7a5232'); E(tx + 1.4 * s, ty + 2 * s, 1.3 * s, 1.3 * s, '#6b4a2a'); }
  }
  function umbrella(x, y, c, z0, sm) {
    const s = sm ? 0.72 : 1, b = PX(x, y, z0 || 0);
    if (!LM && !z0) E(b[0] + 4 * s, b[1] + 0.5, 7 * s, 3 * s, 'rgba(90,70,20,.15)');
    Ln([b, [b[0], b[1] - 10 * s]], '#f4f4f4', 0.9);
    const cx = b[0], cy = b[1] - 9 * s, rx = 8 * s, ry = 3.6 * s, ap = [cx, cy - 4.5 * s];
    G.beginPath(); G.moveTo(ap[0], ap[1]); G.lineTo(cx - rx, cy); G.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true); G.closePath(); fillc(c);
    if (!LM) for (let i = 1; i < 6; i += 2) { const a0 = Math.PI - i * Math.PI / 6, a1 = a0 - Math.PI / 6;
      G.beginPath(); G.moveTo(ap[0], ap[1]); G.lineTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry); G.ellipse(cx, cy, rx, ry, 0, a0, a1, true); G.closePath(); G.fillStyle = cc('#ffffff'); G.fill(); }
  }
  // Flugzeug: dir 'x' (Nase +x), 'x-' (Nase −x), 'y' (Nase −y); z = Flughöhe
  function plane(x, y, z, dir, s, liv, gear) {
    const fx = dir === 'x' ? 1 : dir === 'x-' ? -1 : 0, fy = dir === 'y' ? -1 : 0, rx = -fy, ry = fx;
    const W = (u, v, w) => PX(x + (fx * u + rx * v) * s, y + (fy * u + ry * v) * s, z + w * s);
    const G2 = (u, v) => [x + (fx * u + rx * v) * s, y + (fy * u + ry * v) * s];
    if (!LM) { // Schatten
      const o = z * 0.012, a = Math.max(0.05, 0.2 - z * 0.0012);
      const SP = (u, v) => PX(x + (fx * u + rx * v) * s + o, y + (fy * u + ry * v) * s - o, 0);
      F([SP(0.5, 0), SP(-0.5, -0.06), SP(-0.5, 0.06)], `rgba(30,40,70,${a})`);
      F([SP(0.1, 0), SP(-0.16, -0.56), SP(-0.24, -0.56), SP(-0.12, 0), SP(-0.24, 0.56), SP(-0.16, 0.56)], `rgba(30,40,70,${a})`);
    }
    const nearV = (rx + ry) > 0 ? 1 : -1; // Seite, die zum Betrachter zeigt
    const wing = v => F([W(0.12, 0.05 * v, 3), W(-0.1, 0.56 * v, 3.6), W(-0.2, 0.56 * v, 3.6), W(-0.14, 0.05 * v, 3)], v * nearV > 0 ? '#e9edf3' : '#c9d0da');
    const stab = v => F([W(-0.36, 0.03 * v, 6), W(-0.48, 0.22 * v, 6.5), W(-0.53, 0.22 * v, 6.5), W(-0.5, 0.03 * v, 6)], v * nearV > 0 ? '#e9edf3' : '#c9d0da');
    wing(-nearV); stab(-nearV);
    if (gear && !LM) { [[0.32, 0], [-0.08, 0.12], [-0.08, -0.12]].forEach(q => { const a = W(q[0], q[1], 1.5), b = W(q[0], q[1], 0); Ln([a, [b[0], b[1] + 0.01]], '#3d4258', 1); E(b[0], b[1], 1.2, 0.7, '#2a2e3a'); }); }
    const pts = [[-0.5, -0.06], [0.36, -0.065], [0.5, 0], [0.36, 0.065], [-0.5, 0.06]].map(q => G2(q[0], q[1]));
    if (fx < 0 || fy > 0) pts.reverse();
    prism(pts, z + 1.5 * s, z + 7.5 * s, '#f6f8fb');
    if (!LM) {
      Ln([W(-0.48, 0.065 * nearV, 3.4), W(0.36, 0.068 * nearV, 3.4)], liv, 1.4 * s);
      for (let k = 0; k < 9; k++) { const u = -0.32 + k * 0.075, p = W(u, 0.066 * nearV, 5.4); E(p[0], p[1], 0.55 * s, 0.6 * s, '#3e5f80'); }
      const c1 = W(0.4, 0.05 * nearV, 5.8), c2 = W(0.46, 0.03 * nearV, 5.4); Ln([c1, c2], '#26384f', 1.4 * s);
    }
    F([W(-0.5, 0, 7.5), W(-0.36, 0, 7.5), W(-0.47, 0, 17), W(-0.53, 0, 17)], liv);
    if (!LM) F([W(-0.5, 0, 13), W(-0.48, 0, 15), W(-0.53, 0, 15)], '#ffffff');
    wing(nearV); stab(nearV);
    [-0.25, 0.25].forEach(v => { const e = W(0.02, v, 1.6); E(e[0], e[1], 2.4 * s, 1.6 * s, v * nearV > 0 ? '#aeb6c2' : '#8f98a6'); E(e[0] + fx * 1.6 * s - fy * 0.8 * s, e[1] + (fx + fy) * 0.8 * s, 1.2 * s, 0.9 * s, '#3d4258'); });
    // Positionslichter (blinken nur dynamisch)
    return W;
  }
  function rocket(x, y, z, sc, opt) {
    const s = sc || 1, H = 78 * s;
    // Booster links/rechts
    const bo = (bx, by) => { cyl(bx, by, 0.045 * s, z + 4 * s, z + 40 * s, '#e9ecef', {bands: [[z + 30 * s, 'rgba(0,0,0,.2)', 1]]});
      const t = PX(bx, by, z + 40 * s); F([[t[0] - 2 * s, t[1]], [t[0], t[1] - 7 * s], [t[0] + 2 * s, t[1]]], '#e9ecef');
      const b = PX(bx, by, z + 4 * s); F([[b[0] - 1.6 * s, b[1]], [b[0] + 1.6 * s, b[1]], [b[0] + 2.2 * s, b[1] + 4 * s], [b[0] - 2.2 * s, b[1] + 4 * s]], '#4b5168'); };
    bo(x - 0.1 * s, y + 0.1 * s);
    const t = cyl(x, y, 0.08 * s, z + 4 * s, z + H, '#f7f8fa', {bands: [[z + 16 * s, '#2b3046', 2.5 * s], [z + 52 * s, 'rgba(0,0,0,.15)', 1], [z + 64 * s, '#e8573f', 2 * s]]});
    const b0 = PX(x, y, z + 4 * s); F([[b0[0] - 3 * s, b0[1]], [b0[0] + 3 * s, b0[1]], [b0[0] + 4.2 * s, b0[1] + 5 * s], [b0[0] - 4.2 * s, b0[1] + 5 * s]], '#3d4258');
    // Spitze
    G.beginPath(); G.moveTo(t[0] - t[2], t[1]); G.quadraticCurveTo(t[0] - t[2] * 0.7, t[1] - 12 * s, t[0], t[1] - 17 * s); G.quadraticCurveTo(t[0] + t[2] * 0.7, t[1] - 12 * s, t[0] + t[2], t[1]); G.ellipse(t[0], t[1], t[2], t[3], 0, 0, Math.PI); G.closePath();
    fillc(lg([t[0] - t[2], 0], [t[0] + t[2], 0], [[0, '#ffffff'], [1, '#c9d0da']]));
    // Flossen
    const f = PX(x, y, z + 6 * s); F([[f[0] - 3.4 * s, f[1] - 8 * s], [f[0] - 8 * s, f[1] + 2 * s], [f[0] - 3.4 * s, f[1] + 1 * s]], '#e8573f'); F([[f[0] + 3.4 * s, f[1] - 8 * s], [f[0] + 8 * s, f[1] + 2 * s], [f[0] + 3.4 * s, f[1] + 1 * s]], '#c4442f');
    if (!LM) { const l = PX(x, y, z + 40 * s); E(l[0] - 0.5 * s, l[1], 1.6 * s, 1.6 * s, '#3a7bd5'); E(l[0] - 0.5 * s, l[1], 0.8 * s, 0.8 * s, '#ffffff'); }
    bo(x + 0.1 * s, y - 0.1 * s);
  }
  const SEG = {
    parking: {wall: '#dfe2e6', roof: '#b4bac4'}, terminal: {wall: '#eef3f8', roof: '#f5f7fb'}, cargo: {wall: '#e6e9ee', roof: '#9fb0c0'},
    hangar: {wall: '#e9edf1', roof: '#b7c3cf'}, lecture: {wall: '#c9775c', roof: '#8f949c'}, library: {wall: '#efe2c4', roof: '#a3a89f'},
    mc: {wall: '#f4f6f9', roof: '#c3ccd6'}, vab: {wall: '#eef1f4', roof: '#c9d0d8'},
  };
  P.seg = (p) => {
    const {x0, y0, x1, y1, h, st} = p, Sx = SEG[st] || SEG.mc, wl = Sx.wall, wr = sh(wl, -0.14);
    if (st === 'hangar') return hangarSeg(p, Sx);
    boxG(x0, y0, x1, y1, 0, h, wl, wr, null);
    const fac = (o) => { if (p.ey1) facade('Y', x0, x1, y1, 0, h, o); if (p.ex1) facade('X', y0, y1, x1, 0, h, o); };
    if (st === 'parking') {
      for (let z = 4; z < h - 2; z += 6.5) {
        if (p.ey1) win([PX(x0 + 0.02, y1, z), PX(x1 - 0.02, y1, z), PX(x1 - 0.02, y1, z + 3.4), PX(x0 + 0.02, y1, z + 3.4)], '#4f5666', hsh(x0, z) < 0.5, '#fff1c8');
        if (p.ex1) win([PX(x1, y1 - 0.02, z), PX(x1, y0 + 0.02, z), PX(x1, y0 + 0.02, z + 3.4), PX(x1, y1 - 0.02, z + 3.4)], '#434a59', hsh(y0, z) < 0.5, '#fff1c8');
      }
      if (!LM && p.ey1) for (let i = 1; i < 4; i++) { const xx = x0 + (x1 - x0) * i / 4; Ln([PX(xx, y1, 0), PX(xx, y1, h)], 'rgba(0,0,0,.12)', 0.8); }
      fT(x0, y0, x1, y1, h, Sx.roof);
      if (!LM) { for (let i = 1; i < 5; i++) { const xx = x0 + (x1 - x0) * i / 5; Ln([PX(xx, y0 + 0.08, h), PX(xx, y0 + 0.38, h)], '#ffffff', 0.6); Ln([PX(xx, y1 - 0.38, h), PX(xx, y1 - 0.08, h)], '#ffffff', 0.6); }
        for (let i = 0; i < 5; i++) if (hsh(x0 + i, y0) < 0.55) { const xx = x0 + (x1 - x0) * (i + 0.5) / 5, yy = hsh(i, x0) < 0.5 ? y0 + 0.22 : y1 - 0.22; box3(xx - 0.05, yy - 0.09, xx + 0.05, yy + 0.09, h, h + 3, cpickH(xx * 7 + yy, CPAL.car)); } }
    } else if (st === 'terminal') {
      fac({colW: 0.12, ww: 0.86, wh: 9, fl: 11, b: 3, t: 1, glass: '#8fc6e8', lit: 0.75, litC: '#fff1c8', shine: true});
      fT(x0, y0, x1, y1, h, Sx.roof);
      if (!LM) { fT(x0 + 0.15, y0 + 0.4, x1 - 0.15, y0 + 0.55, h + 0.2, '#bfe0f3'); }
      if (p.ey1) { box3(x0 - (p.ex0 ? 0.02 : 0), y1, x1 + (p.ex1 ? 0.02 : 0), y1 + 0.14, h - 1.5, h + 1, '#ffffff'); }
      if (p.ex1) box3(x1, y0 - (p.ey0 ? 0.02 : 0), x1 + 0.1, y1, h - 1.5, h + 1, '#ffffff');
      if (p.ey1 && p.ix === 1 && !LM) { const c = PX((x0 + x1) / 2, y1 + 0.14, h + 4.5);
        G.save(); G.translate(c[0], c[1]); G.transform(1, 0.5, 0, 1, 0, 0); G.fillStyle = cc('#2f6fd6'); G.fillRect(-19, -4.5, 38, 9); G.fillStyle = '#fff'; G.font = '900 5.4px -apple-system,system-ui,sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillText('✈ FLUGHAFEN', 0, 0.4); G.restore(); G.textBaseline = 'alphabetic'; }
      if (p.ey1 && p.ix !== 1) win([PX((x0 + x1) / 2 - 0.1, y1, 0), PX((x0 + x1) / 2 + 0.1, y1, 0), PX((x0 + x1) / 2 + 0.1, y1, 7), PX((x0 + x1) / 2 - 0.1, y1, 7)], '#cfe9f7', true, LIT2);
    } else if (st === 'cargo') {
      fY(x0, x1, y1, h - 4, h, '#2f6fd6'); fX(x1, y0, y1, h - 4, h, '#2659ad');
      if (p.ey1) { const c = (x0 + x1) / 2; F([PX(c - 0.3, y1, 0), PX(c + 0.3, y1, 0), PX(c + 0.3, y1, 13), PX(c - 0.3, y1, 13)], '#9aa6b2');
        if (!LM) for (let z = 2; z < 13; z += 2) Ln([PX(c - 0.3, y1, z), PX(c + 0.3, y1, z)], 'rgba(0,0,0,.12)', 0.6); }
      if (p.ex1) facade('X', y0, y1, x1, 0, h - 4, {colW: 0.12, ww: 0.6, wh: 3, fl: 30, b: 12, glass: '#7ea6c4', lit: 0.4});
      fT(x0, y0, x1, y1, h, Sx.roof); if (!LM) Ln([PX(x0, (y0 + y1) / 2, h), PX(x1, (y0 + y1) / 2, h)], 'rgba(255,255,255,.4)', 0.8);
    } else if (st === 'lecture' || st === 'library') {
      const lib = st === 'library';
      fac({colW: lib ? 0.2 : 0.16, ww: 0.42, wh: lib ? 12 : 7, fl: lib ? 15 : 10, b: 4, t: 4, glass: lib ? '#7f97b5' : '#6f8fb2', frame: '#fbf6ec', lit: 0.6});
      const band = lib ? '#fff8ea' : '#f6efe2';
      fY(x0, x1, y1, h - 3, h, band); fX(x1, y0, y1, h - 3, h, sh(band, -0.1)); fY(x0, x1, y1, 0, 2.5, sh(wl, -0.25)); fX(x1, y0, y1, 0, 2.5, sh(wl, -0.35));
      fT(x0, y0, x1, y1, h, Sx.roof);
      if (!LM) { if (p.ey1) Ln([PX(x0, y1, h + 0.3), PX(x1, y1, h + 0.3)], '#ffffff', 1); if (p.ex1) Ln([PX(x1, y0, h + 0.3), PX(x1, y1, h + 0.3)], '#ffffff', 1); }
      if (p.ey1 && p.ix === 1) { // Säulenportal mit Giebel
        const xa = x0 + 0.12, xb = x1 - 0.12, yp = y1 + 0.16;
        fT(xa - 0.04, y1, xb + 0.04, yp + 0.02, 1.5, '#f4efe6'); fY(xa - 0.04, xb + 0.04, yp + 0.02, 0, 1.5, '#ddd5c6');
        F([PX(xa + 0.1, y1, 0), PX(xb - 0.1, y1, 0), PX(xb - 0.1, y1, 9), PX(xa + 0.1, y1, 9)], '#7a4b33');
        for (let i = 0; i < 5; i++) { const cx = xa + (xb - xa) * i / 4; cyl(cx, yp - 0.04, 0.025, 1.5, h - 4, '#fffaf0'); }
        box3(xa - 0.04, y1, xb + 0.04, yp + 0.02, h - 4, h, '#fbf6ec');
        F([PX(xa - 0.04, yp + 0.02, h), PX(xb + 0.04, yp + 0.02, h), PX((xa + xb) / 2, yp + 0.02, h + 10)], '#f6efe2');
        F([PX(xb + 0.04, yp + 0.02, h), PX(xb + 0.04, y1, h), PX((xa + xb) / 2, y1, h + 10), PX((xa + xb) / 2, yp + 0.02, h + 10)], sh(Sx.roof, 0.05));
        if (!LM) { const c = PX((xa + xb) / 2, yp + 0.02, h + 3.5); E(c[0], c[1], 2.4, 2.4, lib ? '#c9a24a' : '#3f6fb5'); }
      }
    } else if (st === 'mc') {
      for (const z of [5, 13]) { if (p.ey1) win([PX(x0 + 0.03, y1, z), PX(x1 - 0.03, y1, z), PX(x1 - 0.03, y1, z + 5), PX(x0 + 0.03, y1, z + 5)], '#3f74b8', true, '#cfe6ff');
        if (p.ex1) win([PX(x1, y1 - 0.03, z), PX(x1, y0 + 0.03, z), PX(x1, y0 + 0.03, z + 5), PX(x1, y1 - 0.03, z + 5)], '#355f98', true, '#cfe6ff'); }
      if (!LM) { if (p.ey1) Ln([PX(x0, y1, 11.8), PX(x1, y1, 11.8)], '#3a7bd5', 1.2); if (p.ex1) Ln([PX(x1, y0, 11.8), PX(x1, y1, 11.8)], '#2f63ad', 1.2); }
      fT(x0, y0, x1, y1, h, Sx.roof); if (!p.mid) box3(x0 + 0.3, y0 + 0.3, x0 + 0.5, y0 + 0.5, h, h + 3, '#dfe5ec');
      if (p.ey1 && p.ix === 1 && !LM) { const c = PX((x0 + x1) / 2, y1, h - 4.5); G.save(); G.translate(c[0], c[1]); G.transform(1, 0.5, 0, 1, 0, 0); G.fillStyle = cc('#1d2a52'); G.fillRect(-16, -3.5, 32, 7); G.fillStyle = '#fff'; G.font = '900 5px -apple-system,system-ui,sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillText('MISSION CONTROL', 0, 0.3); G.restore(); G.textBaseline = 'alphabetic'; }
    } else if (st === 'vab') {
      if (!LM) { if (p.ey1) for (let i = 1; i < 6; i++) { const xx = x0 + (x1 - x0) * i / 6; Ln([PX(xx, y1, 0), PX(xx, y1, h)], 'rgba(60,70,90,.13)', 0.8); }
        if (p.ex1) for (let i = 1; i < 6; i++) { const yy = y0 + (y1 - y0) * i / 6; Ln([PX(x1, yy, 0), PX(x1, yy, h)], 'rgba(60,70,90,.13)', 0.8); }
        if (p.ey1) for (let z = 12; z < h; z += 12) Ln([PX(x0, y1, z), PX(x1, y1, z)], 'rgba(60,70,90,.1)', 0.6); }
      if (p.ey1 && p.ix === 1) { const xa = x0 + 0.22, xb = x1 - 0.22; F([PX(xa, y1, 0), PX(xb, y1, 0), PX(xb, y1, h - 10), PX(xa, y1, h - 10)], '#aeb8c4');
        if (!LM) for (let z = 4; z < h - 10; z += 4) Ln([PX(xa, y1, z), PX(xb, y1, z)], 'rgba(0,0,0,.1)', 0.6);
        win([PX(xa + 0.05, y1, 0), PX(xb - 0.05, y1, 0), PX(xb - 0.05, y1, 6), PX(xa + 0.05, y1, 6)], '#8f9bab', true, '#ffe9b0'); }
      if (p.ex1 && p.iy === 1 && !LM) { const c = PX(x1, (y0 + y1) / 2, h - 22); E(c[0], c[1], 11, 11, cc('#2f4fb0')); E(c[0], c[1], 9.5, 9.5, cc('#3a63d6'));
        G.strokeStyle = cc('#e8573f'); G.lineWidth = 1.6; G.beginPath(); G.ellipse(c[0], c[1], 12, 4.5, -0.4, 0, 6.2832); G.stroke();
        G.fillStyle = '#fff'; G.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 2 : 4.4; G.lineTo(c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr); } G.closePath(); G.fill(); }
      fT(x0, y0, x1, y1, h, Sx.roof);
      if (p.mid) { box3(x0 + 0.3, y0 + 0.3, x0 + 0.55, y0 + 0.5, h, h + 5, '#dfe5ec'); }
    }
    // Dachrand an den Außenkanten
    if (!LM && st !== 'terminal') { const rim = sh(wl, 0.18);
      if (p.ey1) Ln([PX(x0, y1, h), PX(x1, y1, h)], rim, 1.2); if (p.ex1) Ln([PX(x1, y0, h), PX(x1, y1, h)], rim, 1.2);
      if (p.ey0) Ln([PX(x0, y0, h), PX(x1, y0, h)], 'rgba(0,0,0,.12)', 1); if (p.ex0) Ln([PX(x0, y0, h), PX(x0, y1, h)], 'rgba(0,0,0,.12)', 1); }
  };
  function hangarSeg(p, Sx) {
    const {x0, y0, x1, y1, h} = p, hw = 10, n = 8, wl = Sx.wall, rf = Sx.roof;
    const zA = u => hw + (h - hw) * Math.sin(Math.PI * u), xA = u => x0 + (x1 - x0) * u;
    fX(x1, y0, y1, 0, hw, sh(wl, -0.14));
    fY(x0, x1, y1, 0, 1, sh(wl, -0.2));
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, sl = (zA(b) - zA(a));
      F([PX(xA(a), y0, zA(a)), PX(xA(b), y0, zA(b)), PX(xA(b), y1, zA(b)), PX(xA(a), y1, zA(a))], sh(rf, sl > 0 ? 0.1 + sl * 0.02 : sl * 0.03)); }
    if (!LM) { const q = []; for (let i = 0; i <= n; i++) q.push(PX(xA(i / n), y0 + 0.02, zA(i / n))); Ln(q, 'rgba(0,0,0,.12)', 0.8); }
    if (p.ey1) { // Giebel mit großem Tor
      G.beginPath(); const s0 = PX(x0, y1, 0); G.moveTo(s0[0], s0[1]); for (let i = 0; i <= n; i++) { const q = PX(xA(i / n), y1, zA(i / n)); G.lineTo(q[0], q[1]); } const e = PX(x1, y1, 0); G.lineTo(e[0], e[1]); G.closePath(); fillc(wl);
      const da = 0.12, db = 0.88, dz = 15; F([PX(xA(da), y1, 0), PX(xA(db), y1, 0), PX(xA(db), y1, dz), PX(xA(da), y1, dz)], '#9aa6b2');
      if (!LM) { for (let i = 1; i < 6; i++) { const xx = xA(da + (db - da) * i / 6); Ln([PX(xx, y1, 0), PX(xx, y1, dz)], 'rgba(0,0,0,.14)', 0.7); }
        Ln([PX(xA(0.3), y1, dz + 2.5), PX(xA(0.7), y1, dz + 2.5)], '#e8573f', 2); }
      win([PX(xA(0.2), y1, dz + 1), PX(xA(0.8), y1, dz + 1), PX(xA(0.75), y1, h - 3), PX(xA(0.25), y1, h - 3)], '#9cc8e6', hsh(x0, y1) < 0.6, '#ffe9b0');
    }
  }
  P.hotel = (p) => {
    const {x0, y0, x1, y1, h, wall, acc} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.13), null);
    fY(x0, x1, y1, 0, 5, sh(acc, 0.35)); fX(x1, y0, y1, 0, 5, sh(acc, 0.2));
    win([PX(x0 + 0.15, y1, 0), PX(x1 - 0.15, y1, 0), PX(x1 - 0.15, y1, 4.5), PX(x0 + 0.15, y1, 4.5)], '#9fd0ee', true, LIT2);
    const o = {colW: 0.15, ww: 0.62, wh: 5, fl: 8, b: 6.5, t: 2, glass: '#7fb6dc', lit: 0.6};
    facade('Y', x0, x1, y1, 5, h, o); facade('X', y0, y1, x1, 5, h, o);
    for (let z = 12; z < h - 1; z += 8) { // Balkone
      box3(x0 + 0.03, y1, x1 - 0.03, y1 + 0.07, z - 0.8, z + 0.2, '#ffffff'); box3(x1, y0 + 0.03, x1 + 0.07, y1 - 0.03, z - 0.8, z + 0.2, '#f2f2f2');
      if (!LM) { Ln([PX(x0 + 0.03, y1 + 0.07, z + 2.6), PX(x1 - 0.03, y1 + 0.07, z + 2.6)], acc, 0.8); Ln([PX(x1 + 0.07, y1 - 0.03, z + 2.6), PX(x1 + 0.07, y0 + 0.03, z + 2.6)], sh(acc, -0.15), 0.8); }
    }
    fT(x0, y0, x1, y1, h, sh(wall, 0.2)); fT(x0 + 0.04, y0 + 0.04, x1 - 0.04, y1 - 0.04, h, '#d9d2c4');
    if (p.roof === 'pool') { fT(x0 + 0.12, y0 + 0.12, x1 - 0.3, y1 - 0.3, h + 0.3, '#4fc1ec'); if (!LM) Ln([PX(x0 + 0.16, y0 + 0.2, h + 0.4), PX(x0 + 0.3, y0 + 0.2, h + 0.4)], 'rgba(255,255,255,.7)', 0.8);
      box3(x1 - 0.22, y0 + 0.15, x1 - 0.12, y0 + 0.2, h, h + 1.2, '#ffffff'); box3(x1 - 0.22, y0 + 0.28, x1 - 0.12, y0 + 0.33, h, h + 1.2, '#ffffff'); }
    else { umbrella(x0 + 0.3, y0 + 0.3, acc, h, 1); umbrella(x1 - 0.22, y1 - 0.25, '#ffffff', h, 1); }
    if (!LM) { const c = PX(x1, (y0 + y1) / 2, h - 5); F([[c[0] - 2, c[1] - 8], [c[0] + 2, c[1] - 10], [c[0] + 2, c[1] + 2], [c[0] - 2, c[1] + 4]], acc); }
  };
  P.bhouse = (p) => {
    const {x0, y0, x1, y1, h, wall, awn} = p;
    boxG(x0, y0, x1, y1, 0, h, wall, sh(wall, -0.13), null);
    win([PX(x0 + 0.06, y1, 1.5), PX(x1 - 0.2, y1, 1.5), PX(x1 - 0.2, y1, 7), PX(x0 + 0.06, y1, 7)], '#8fc3e6', true, LIT2);
    F([PX(x1 - 0.16, y1, 0), PX(x1 - 0.06, y1, 0), PX(x1 - 0.06, y1, 7), PX(x1 - 0.16, y1, 7)], '#6b4a35');
    if (h > 16) facade('Y', x0, x1, y1, 9, h, {colW: 0.18, ww: 0.5, wh: 5, fl: 8, b: 2, glass: '#7fb6dc', frame: '#ffffff', lit: 0.6});
    facade('X', y0, y1, x1, 0, h, {colW: 0.2, ww: 0.5, wh: 5, fl: 8, b: 2.5, glass: '#7fb6dc', frame: '#ffffff', lit: 0.5});
    const n = 7; for (let i = 0; i < n; i++) { const a = x0 + 0.02 + (x1 - x0 - 0.04) * i / n, b2 = x0 + 0.02 + (x1 - x0 - 0.04) * (i + 1) / n;
      F([PX(a, y1, 9.5), PX(b2, y1, 9.5), PX(b2, y1 + 0.12, 7), PX(a, y1 + 0.12, 7)], i % 2 ? '#ffffff' : awn); }
    fT(x0, y0, x1, y1, h, sh(wall, 0.18)); fT(x0 + 0.04, y0 + 0.04, x1 - 0.04, y1 - 0.04, h, '#cfc6b6');
    box3(x0 + 0.1, y0 + 0.3, x0 + 0.14, y1 - 0.15, h, h + 5, awn);
  };
  P.kiosk = (p) => {
    const {x, y, c} = p, a = 0.15, h = 11;
    box3(x - a, y - a, x + a, y + a, 0, h, '#fff6ea');
    win([PX(x - a + 0.04, y + a, 4), PX(x + a - 0.04, y + a, 4), PX(x + a - 0.04, y + a, 8.5), PX(x - a + 0.04, y + a, 8.5)], '#ffe9c4', true, LIT2);
    box3(x - a - 0.02, y + a, x + a + 0.02, y + a + 0.06, 3.5, 4.5, '#e8c9a0');
    for (let i = 0; i < 4; i++) { const u0 = x - a + 2 * a * i / 4, u1 = x - a + 2 * a * (i + 1) / 4; F([PX(u0, y + a, h + 1), PX(u1, y + a, h + 1), PX(u1, y + a + 0.1, h - 2), PX(u0, y + a + 0.1, h - 2)], i % 2 ? '#ffffff' : c);
      const v0 = y - a + 2 * a * i / 4, v1 = y - a + 2 * a * (i + 1) / 4; F([PX(x + a, v0, h + 1), PX(x + a, v1, h + 1), PX(x + a + 0.1, v1, h - 2), PX(x + a + 0.1, v0, h - 2)], i % 2 ? '#eeeeee' : sh(c, -0.12)); }
    fT(x - a, y - a, x + a, y + a, h, '#fdf2e0');
    // Riesiges Eis auf dem Dach
    const b = PX(x, y, h), t = [b[0], b[1] - 10];
    F([[b[0], b[1] + 0.5], [t[0] - 4.2, t[1]], [t[0] + 4.2, t[1]]], '#e0a560');
    if (!LM) { Ln([[b[0] - 1.5, b[1] - 3], [b[0] + 2.5, b[1] - 8]], '#b97f3c', 0.6); Ln([[b[0] + 1.5, b[1] - 3], [b[0] - 2.5, b[1] - 8]], '#b97f3c', 0.6); }
    E(t[0] - 1.8, t[1] - 1.5, 3.2, 3, '#ffb3c7'); E(t[0] + 2, t[1] - 1.8, 3, 2.8, '#fff3d6'); E(t[0], t[1] - 5, 3.2, 3, '#8a5a3c');
    if (!LM) { E(t[0] - 1, t[1] - 6.5, 1, 0.7, 'rgba(255,255,255,.5)'); E(t[0] + 0.2, t[1] - 8.3, 1, 1, '#e8573f'); }
    glow(t[0], t[1] - 3, 10, '255,190,220', 0.6);
  };
  P.umb = (p) => umbrella(p.x, p.y, p.c, 0, p.small);
  P.lifeg = (p) => {
    const {x, y} = p;
    [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]].forEach(q => box3(x + q[0] - 0.012, y + q[1] - 0.012, x + q[0] + 0.012, y + q[1] + 0.012, 0, 14, '#f4f4f4'));
    box3(x - 0.13, y - 0.13, x + 0.13, y + 0.13, 14, 21, '#ff5d5d');
    win([PX(x - 0.08, y + 0.13, 16), PX(x + 0.08, y + 0.13, 16), PX(x + 0.08, y + 0.13, 19.5), PX(x - 0.08, y + 0.13, 19.5)], '#bfe3f5', false);
    fT(x - 0.16, y - 0.16, x + 0.16, y + 0.16, 23, '#ffffff'); boxG(x - 0.16, y - 0.16, x + 0.16, y + 0.16, 21, 23, '#f2f2f2', '#dddddd', null);
    if (!LM) { const f = PX(x + 0.1, y - 0.1, 23); Ln([f, [f[0], f[1] - 9]], '#6b4a35', 0.8); F([[f[0], f[1] - 9], [f[0] + 6, f[1] - 7.5], [f[0], f[1] - 6]], '#ff3b30');
      for (let k = 0; k < 4; k++) { const z = 3 + k * 3; Ln([PX(x - 0.06, y + 0.22, z), PX(x + 0.06, y + 0.22, z)], '#e0e0e0', 0.8); } }
  };
  P.volley = (p) => {
    const {x, y} = p, a = PX(x - 0.35, y, 0), b = PX(x + 0.35, y, 0);
    Ln([a, [a[0], a[1] - 11]], '#f4f4f4', 1); Ln([b, [b[0], b[1] - 11]], '#f4f4f4', 1);
    if (!LM) { G.fillStyle = 'rgba(40,40,60,.18)'; G.beginPath(); G.moveTo(a[0], a[1] - 11); G.lineTo(b[0], b[1] - 11); G.lineTo(b[0], b[1] - 6); G.lineTo(a[0], a[1] - 6); G.fill();
      Ln([[a[0], a[1] - 11], [b[0], b[1] - 11]], '#ffffff', 1); const bl = PX(x + 0.1, y + 0.25, 16); E(bl[0], bl[1], 1.8, 1.8, '#ffd23f'); }
  };
  P.cupola = (p) => {
    const {x, y, z} = p, a = 0.13;
    boxG(x - a, y - a, x + a, y + a, z, z + 12, '#fbf6ec', '#e6dccb', '#f2ead9');
    const ck = PX(x, y + a, z + 7); E(ck[0], ck[1], 3.2, 3.2, '#ffffff'); if (!LM) { Ln([ck, [ck[0], ck[1] - 2.4]], '#333', 0.7); Ln([ck, [ck[0] + 1.8, ck[1] + 0.3]], '#333', 0.7); }
    cyl(x, y, 0.09, z + 12, z + 20, '#fbf6ec');
    const t = PX(x, y, z + 20); G.beginPath(); G.ellipse(t[0], t[1], 4.1, 6, 0, Math.PI, 0); G.closePath(); fillc('#6fb7a0');
    if (!LM) Ln([[t[0], t[1] - 6], [t[0], t[1] - 13]], '#c9a24a', 1);
    glow(ck[0], ck[1], 7, '255,236,170', 0.8);
  };
  P.dome = (p) => {
    const {x, y, z, rr, c} = p;
    const t = cyl(x, y, rr * 0.92, z, z + 10, '#f3e8cf', {bands: [[z + 9, '#fff8ea', 1.5]]});
    if (!LM) for (let k = 0; k < 7; k++) { const a = Math.PI * (0.12 + k * 0.127), wx = t[0] - Math.cos(a) * t[2] * 0.9, wy = t[1] + Math.sin(a) * t[3] * 0.9 + 7; F([[wx - 1.2, wy - 2], [wx + 1.2, wy - 2], [wx + 1.2, wy + 2.5], [wx - 1.2, wy + 2.5]], '#6d84a6'); }
    const rx = t[2], top = t[1] - rx * 0.95;
    G.beginPath(); G.moveTo(t[0] - rx, t[1]); G.bezierCurveTo(t[0] - rx, top + rx * 0.2, t[0] - rx * 0.5, top, t[0], top); G.bezierCurveTo(t[0] + rx * 0.5, top, t[0] + rx, top + rx * 0.2, t[0] + rx, t[1]); G.ellipse(t[0], t[1], rx, t[3], 0, 0, Math.PI); G.closePath();
    fillc(lg([t[0] - rx, top], [t[0] + rx, t[1]], [[0, sh(c, 0.35)], [0.45, c], [1, sh(c, -0.3)]]));
    if (!LM) { for (let k = -2; k <= 2; k++) { G.beginPath(); G.moveTo(t[0] + k * rx * 0.42, t[1] + t[3] * Math.sqrt(1 - (k * 0.42) ** 2) * 0.9); G.quadraticCurveTo(t[0] + k * rx * 0.36, top + 4, t[0], top); G.strokeStyle = cc('rgba(255,255,255,.28)'); G.lineWidth = 0.8; G.stroke(); } }
    const lt = [t[0], top]; F([[lt[0] - 2.4, lt[1] + 0.5], [lt[0] + 2.4, lt[1] + 0.5], [lt[0] + 2, lt[1] - 5], [lt[0] - 2, lt[1] - 5]], '#fff8ea');
    E(lt[0], lt[1] - 5, 2.6, 1.3, sh(c, -0.1)); if (!LM) Ln([[lt[0], lt[1] - 5], [lt[0], lt[1] - 10]], '#c9a24a', 1);
    glow(lt[0], lt[1] - 2, 8, '255,236,170', 0.8);
  };
  P.greenh = (p) => {
    const {x0, y0, x1, y1, h} = p;
    fT(x0, y0, x1, y1, 0.5, '#7fc26a');
    if (!LM) for (let k = 0; k < 6; k++) { const q = PX(x0 + 0.12 + (k % 3) * 0.25, y0 + 0.2 + Math.floor(k / 3) * 0.35, 0); E(q[0], q[1] - 4, 5, 4, k % 2 ? '#3f9b4a' : '#5cbf5e'); }
    if (LM) { boxG(x0, y0, x1, y1, 0, h, '#000', '#000', null); return; }
    fY(x0, x1, y1, 0, h, 'rgba(200,240,225,.55)'); fX(x1, y0, y1, 0, h, 'rgba(170,220,210,.55)');
    roofGable(x0, y0, x1, y1, h, 8, 'x', '#d5f2ea', 'rgba(200,240,225,.6)', 'rgba(170,220,210,.6)');
    for (let i = 0; i <= 6; i++) { const xx = x0 + (x1 - x0) * i / 6; Ln([PX(xx, y1, 0), PX(xx, y1, h)], 'rgba(255,255,255,.9)', 0.7); }
    for (let i = 0; i <= 5; i++) { const yy = y0 + (y1 - y0) * i / 5; Ln([PX(x1, yy, 0), PX(x1, yy, h)], 'rgba(255,255,255,.8)', 0.7); }
    Ln([PX(x0, y1, h), PX(x1, y1, h), PX(x1, y0, h)], '#ffffff', 1);
  };
  P.stands = (p) => {
    const {x0, y0, x1, y1, axis} = p, n = 4, cols = ['#e8573f', '#ffffff', '#3a7bd5', '#ffd23f'];
    for (let k = n - 1; k >= 0; k--) {
      if (axis === 'x') { const ya = y1 - (y1 - y0) * (k + 1) / n, yb = y1 - (y1 - y0) * k / n; boxG(x0, ya, x1, yb, 0, 3 + k * 3.2, '#c9ced6', '#aab1bc', cols[k]); }
      else { const xa = x1 - (x1 - x0) * (k + 1) / n, xb = x1 - (x1 - x0) * k / n; boxG(xa, y0, xb, y1, 0, 3 + k * 3.2, '#c9ced6', '#aab1bc', cols[k]); }
    }
    if (!LM) { const pts = axis === 'x' ? [PX(x0, y0, 16), PX(x1, y0, 16)] : [PX(x0, y0, 16), PX(x0, y1, 16)]; Ln(pts, '#ffffff', 1.4); }
  };
  P.flood = (p) => {
    const b = PX(p.x, p.y, 0), t = [b[0], b[1] - 56];
    Ln([b, t], '#9aa3ad', 1.4);
    F([[t[0] - 5, t[1] - 4], [t[0] + 5, t[1] - 4], [t[0] + 5, t[1] + 1], [t[0] - 5, t[1] + 1]], '#4b5168');
    if (!LM) for (let k = 0; k < 4; k++) E(t[0] - 3.6 + k * 2.4, t[1] - 1.5, 0.9, 0.9, '#fff7d6');
    glow(t[0], t[1] - 1.5, 26, '255,250,220', 0.9);
  };
  P.statue = (p) => {
    const {x, y} = p; box3(x - 0.07, y - 0.07, x + 0.07, y + 0.07, 0, 9, '#d9d3c7');
    const t = PX(x, y, 9); E(t[0], t[1] - 6, 2.4, 6, '#8a6a42'); E(t[0], t[1] - 13.5, 2, 2, '#9a7a4e'); F([[t[0] + 1, t[1] - 9], [t[0] + 5, t[1] - 10], [t[0] + 5, t[1] - 8], [t[0] + 1, t[1] - 7]], '#7a5a32');
  };
  P.obs = (p) => {
    const {x, y, rr, h} = p, t = cyl(x, y, rr, 0, h, '#f2f4f7', {bands: [[h - 2, 'rgba(0,0,0,.12)', 1]]});
    win([[t[0] - 2, t[1] + t[3] + h - 6], [t[0] + 2, t[1] + t[3] + h - 6], [t[0] + 2, t[1] + t[3] + h - 1], [t[0] - 2, t[1] + t[3] + h - 1]], '#3f74b8', false);
    F([[t[0] - 2.5, t[1] + t[3] + h], [t[0] + 2.5, t[1] + t[3] + h], [t[0] + 2.5, t[1] + t[3] + h - 7], [t[0] - 2.5, t[1] + t[3] + h - 7]], '#8a94a6');
    const rx = t[2] * 1.05, top = t[1] - rx * 0.95;
    G.beginPath(); G.moveTo(t[0] - rx, t[1]); G.bezierCurveTo(t[0] - rx, top + rx * 0.25, t[0] - rx * 0.55, top, t[0], top); G.bezierCurveTo(t[0] + rx * 0.55, top, t[0] + rx, top + rx * 0.25, t[0] + rx, t[1]); G.ellipse(t[0], t[1], rx, t[3], 0, 0, Math.PI); G.closePath();
    fillc(lg([t[0] - rx, 0], [t[0] + rx, 0], [[0, '#ffffff'], [0.5, '#dfe5ec'], [1, '#a9b4c2']]));
    const so = (hsh(x, y) - 0.5) * rx * 1.1, st = so * 0.35;
    F([[t[0] + st - 2, top + 1 + Math.abs(st) * 0.3], [t[0] + st + 2, top + 1 + Math.abs(st) * 0.3], [t[0] + so + 2.6, t[1] + 2], [t[0] + so - 1.6, t[1] + 2.5]], '#2b3046');
    if (!LM) { Ln([[t[0] + so * 0.6, t[1] - 4], [t[0] + so * 0.9 + 6, top - 4]], '#c9d0da', 2.2); }
    glow(t[0], t[1] + 2, 8, '170,200,255', 0.6);
  };
  P.dish = (p) => {
    const {x, y, z, s} = p, ped = p.ped || 6 * s, b = PX(x, y, z);
    if (p.ped) { box3(x - 0.05 * s, y - 0.05 * s, x + 0.05 * s, y + 0.05 * s, z, z + ped * 0.6, '#dfe5ec'); Ln([[b[0], b[1] - ped * 0.6], [b[0], b[1] - ped]], '#aab3bf', 2.5 * s); }
    else Ln([b, [b[0], b[1] - ped]], '#aab3bf', 2 * s);
    const c = [b[0] - 2 * s, b[1] - ped - 12 * s], ang = -0.55, sw = Math.sin((p.x + p.y) * 3) * 0.2;
    G.save(); G.translate(c[0], c[1]); G.rotate(ang + sw);
    G.beginPath(); G.ellipse(0, 0, 15 * s, 10 * s, 0, 0, 6.2832); fillc(lg([-15 * s, 0], [15 * s, 0], [[0, '#ffffff'], [1, '#b9c3cf']]));
    G.beginPath(); G.ellipse(1.5 * s, 0.5 * s, 12 * s, 7.6 * s, 0, 0, 6.2832); fillc('#e4e9ef');
    if (!LM) { G.strokeStyle = cc('#8a94a6'); G.lineWidth = 0.9; G.beginPath(); G.moveTo(-8 * s, 4 * s); G.lineTo(7 * s, -9 * s); G.moveTo(8 * s, 4 * s); G.lineTo(7 * s, -9 * s); G.stroke(); G.fillStyle = cc('#3d4258'); G.beginPath(); G.arc(7 * s, -9 * s, 1.4 * s, 0, 6.2832); G.fill(); }
    G.restore();
  };
  P.sphere = (p) => {
    const {x, y, rr, c} = p, b = PX(x, y, 0), R = rr * 44, cz = R + 3;
    E(b[0], b[1], R * 0.95, R * 0.48, '#c3cad3');
    for (const q of [[-0.75, -0.1], [0.75, -0.1], [-0.35, 0.35], [0.35, 0.35]]) F([[b[0] + q[0] * R - 0.9, b[1] + q[1] * R * 0.5], [b[0] + q[0] * R + 0.9, b[1] + q[1] * R * 0.5], [b[0] + q[0] * R * 0.85 + 0.9, b[1] - cz], [b[0] + q[0] * R * 0.85 - 0.9, b[1] - cz]], '#9aa3ad');
    G.beginPath(); G.arc(b[0], b[1] - cz, R, 0, 6.2832);
    if (LM) fillc('#000'); else { const g = G.createRadialGradient(b[0] - R * 0.35, b[1] - cz - R * 0.4, R * 0.1, b[0], b[1] - cz, R); g.addColorStop(0, LK ? col('#ffffff', true) : '#ffffff'); g.addColorStop(1, LK ? col('#a9b4c2', true) : '#a9b4c2'); G.fillStyle = g; G.fill(); }
    if (!LM) { G.beginPath(); G.ellipse(b[0], b[1] - cz, R, R * 0.3, 0, 0, Math.PI); G.strokeStyle = cc('rgba(0,0,0,.15)'); G.lineWidth = 1; G.stroke(); }
  };
  P.lab = (p) => {
    const {x0, y0, x1, y1, h} = p;
    boxG(x0, y0, x1, y1, 0, h, '#f4f7fa', '#d9e0e8', null);
    for (let z = 4; z < h - 3; z += 7) { win([PX(x0 + 0.04, y1, z), PX(x1 - 0.04, y1, z), PX(x1 - 0.04, y1, z + 3.6), PX(x0 + 0.04, y1, z + 3.6)], '#4f8fc9', hsh(x0, z) < 0.7, '#d8f0ff');
      win([PX(x1, y1 - 0.04, z), PX(x1, y0 + 0.04, z), PX(x1, y0 + 0.04, z + 3.6), PX(x1, y1 - 0.04, z + 3.6)], '#447fb6', hsh(y0, z) < 0.7, '#d8f0ff'); }
    fY(x0, x1, y1, h - 3, h, '#1fb6c9'); fX(x1, y0, y1, h - 3, h, '#1797a8');
    fT(x0, y0, x1, y1, h, '#e6ebf1'); box3(x0 + 0.15, y0 + 0.15, x0 + 0.4, y0 + 0.35, h, h + 5, '#cfd7e0'); cyl(x1 - 0.2, y0 + 0.25, 0.06, h, h + 8, '#b9c3cf');
  };
  P.ctower = (p) => {
    const {x, y} = p;
    box3(x - 0.24, y - 0.24, x + 0.24, y + 0.24, 0, 12, '#e9edf1');
    facade('Y', x - 0.24, x + 0.24, y + 0.24, 0, 12, {colW: 0.12, ww: 0.6, wh: 4, fl: 10, b: 3, glass: '#7fb6dc', lit: 0.6});
    cyl(x, y, 0.1, 12, 74, '#eef1f4', {bands: [[40, 'rgba(0,0,0,.08)', 1]]});
    const t = cyl(x, y, 0.2, 74, 76, '#dfe5ec');
    G.beginPath(); G.moveTo(t[0] - t[2] * 1.1, t[1] - 0); G.lineTo(t[0] - t[2] * 1.2, t[1] - 10); G.lineTo(t[0] + t[2] * 1.2, t[1] - 10); G.lineTo(t[0] + t[2] * 1.1, t[1]); G.ellipse(t[0], t[1], t[2] * 1.1, t[3] * 1.1, 0, 0, Math.PI); G.closePath();
    if (LM) lit(() => { G.fillStyle = '#bff0c8'; G.fill(); }); else fillc(lg([t[0] - 12, 0], [t[0] + 12, 0], [[0, '#7fd0c0'], [1, '#2f7f8a']]));
    if (!LM) for (let k = -3; k <= 3; k++) Ln([[t[0] + k * t[2] * 0.33, t[1] + 2 - Math.abs(k) * 0.4], [t[0] + k * t[2] * 0.36, t[1] - 10]], 'rgba(255,255,255,.55)', 0.7);
    E(t[0], t[1] - 10, t[2] * 1.3, t[3] * 1.3, '#f4f6f9'); E(t[0], t[1] - 12, t[2] * 0.8, t[3] * 0.8, '#dfe5ec');
    if (!LM) { Ln([[t[0], t[1] - 12], [t[0], t[1] - 30]], '#9aa5b5', 1); const r = [t[0] + 5, t[1] - 15]; F([[r[0] - 3, r[1]], [r[0] + 3, r[1] - 1.5], [r[0] + 3, r[1] + 0.5], [r[0] - 3, r[1] + 2]], '#ffffff'); }
  };
  P.firest = (p) => {
    const {x0, y0, x1, y1, h} = p;
    boxG(x0, y0, x1, y1, 0, h, '#fbfbfb', '#e1e3e6', null);
    for (let i = 0; i < 3; i++) { const a = x0 + 0.05 + i * 0.25, b = a + 0.2; F([PX(a, y1, 0), PX(b, y1, 0), PX(b, y1, 10), PX(a, y1, 10)], '#e0473c');
      if (!LM) for (let z = 2; z < 10; z += 2) Ln([PX(a, y1, z), PX(b, y1, z)], 'rgba(0,0,0,.14)', 0.5); }
    fY(x0, x1, y1, h - 3, h, '#e0473c'); fX(x1, y0, y1, h - 3, h, '#b93a31'); fT(x0, y0, x1, y1, h, '#d6dbe1');
    box3(x1 - 0.2, y0 + 0.1, x1 - 0.1, y0 + 0.2, h, h + 12, '#e0473c');
  };
  P.mast = (p) => {
    const b = PX(p.x, p.y, 0), t = [b[0], b[1] - p.h];
    if (LM) return;
    Ln([[b[0] - 3, b[1]], t, [b[0] + 3, b[1]]], '#c9d0da', 1); Ln([b, t], '#aab3bf', 0.8);
    for (let k = 1; k < 9; k++) { const f = k / 9, w = 3 * (1 - f); Ln([[b[0] - w, b[1] - p.h * f], [b[0] + w, b[1] - p.h * (f + 0.05)]], '#c9d0da', 0.5); }
  };
  P.rl = (p) => { const q = PX(p.x, p.y, 0.4); if (!LM) E(q[0], q[1], p.big ? 1.6 : 1, p.big ? 0.9 : 0.6, p.big ? '#ff6b6b' : '#ffffff'); glow(q[0], q[1], p.big ? 7 : 4.5, p.c === '#7dff9a' ? '120,255,150' : '255,245,210', 1); };
  P.servtower = (p) => {
    const {x, y} = p, a = 0.13, H = 140, c = '#e0603c';
    const leg = (lx, ly) => box3(lx - 0.018, ly - 0.018, lx + 0.018, ly + 0.018, 0, H, c);
    leg(x - a, y - a); leg(x + a, y - a);
    if (!LM) { for (let z = 0; z < H; z += 14) { Ln([PX(x - a, y + a, z), PX(x + a, y + a, z + 14)], sh(c, -0.15), 0.7); Ln([PX(x + a, y - a, z), PX(x + a, y + a, z + 14)], sh(c, -0.25), 0.7); Ln([PX(x + a, y + a, z), PX(x + a, y - a, z + 14)], sh(c, -0.25), 0.7); } }
    for (let z = 20; z < H; z += 24) boxG(x - a, y - a, x + a, y + a, z, z + 1.5, sh(c, 0.1), sh(c, -0.15), '#9aa3ad');
    box3(x - 0.02, y + a, x + 0.02, y + 0.33, 104, 107, '#9aa3ad'); box3(x - 0.02, y + a, x + 0.02, y + 0.3, 64, 66, '#9aa3ad');
    leg(x - a, y + a); leg(x + a, y + a);
    boxG(x - a - 0.02, y - a - 0.02, x + a + 0.02, y + a + 0.02, H, H + 4, '#9aa3ad', '#858d97', '#b9c0c9');
    if (!LM) Ln([PX(x, y, H + 4), PX(x, y, H + 14)], '#9aa3ad', 1);
    glow(PX(x, y + a, 60)[0], PX(x, y + a, 60)[1], 9, '255,214,140', 0.7);
  };
  P.rmodel = (p) => { const {x, y} = p; cyl(x, y, 0.1, 0, 4, '#c9d0da'); rocket(x, y, 4, 0.75); };
  P.windsock = (p) => {
    const b = PX(p.x, p.y, 0), t = [b[0], b[1] - 16]; Ln([b, t], '#9aa3ad', 1);
    for (let k = 0; k < 4; k++) F([[t[0] + k * 3, t[1] - 0.2 + k * 0.6], [t[0] + (k + 1) * 3, t[1] + (k + 1) * 0.6 - 0.2], [t[0] + (k + 1) * 3, t[1] + 3.2 - (k + 1) * 0.4], [t[0] + k * 3, t[1] + 3.2 - k * 0.4]], k % 2 ? '#ffffff' : '#ff7a1a');
  };
  P.plane = (p) => plane(p.x, p.y, 0, p.dir, p.s, p.liv, true);
  P.jetway = (p) => { box3(p.x - 0.06, p.y0, p.x + 0.06, p.y1, 7, 11.5, '#d6dce4'); box3(p.x - 0.02, p.y1 - 0.06, p.x + 0.02, p.y1 - 0.02, 0, 7, '#8a94a6');
    win([PX(p.x - 0.04, p.y1, 8), PX(p.x + 0.04, p.y1, 8), PX(p.x + 0.04, p.y1, 10.5), PX(p.x - 0.04, p.y1, 10.5)], '#3e5f80', true); };
  // Leuchtturm (statisch) auf Felseninsel
  function lighthouse(o) {
    const {x, y} = o, b = PX(x, y, -4);
    E(b[0] + 2, b[1] + 2, 30, 13, '#7d8794'); E(b[0] - 3, b[1] - 1, 24, 10, '#97a1ad'); E(b[0] + 6, b[1] - 3, 14, 6, '#aab3bf'); E(b[0] - 10, b[1] + 3, 8, 3.5, '#6fae6a');
    if (!LM) { E(b[0] + 18, b[1] + 6, 6, 2.5, 'rgba(255,255,255,.7)'); E(b[0] - 20, b[1] + 5, 5, 2, 'rgba(255,255,255,.6)'); }
    const seg = [[0.17, 0, 14, '#ffffff'], [0.155, 14, 28, '#e0473c'], [0.14, 28, 42, '#ffffff'], [0.125, 42, 56, '#e0473c'], [0.11, 56, 70, '#ffffff']];
    cyl(x, y, 0.2, -2, 0, '#c9c3b6');
    seg.forEach(s0 => cyl(x, y, s0[0], s0[1], s0[2], s0[3]));
    if (!LM) { const d = PX(x + 0.11, y + 0.11, 20); F([[d[0] - 1.2, d[1]], [d[0] + 1.2, d[1]], [d[0] + 1.2, d[1] - 5], [d[0] - 1.2, d[1] - 5]], '#3d4258'); }
    const g = cyl(x, y, 0.15, 70, 72, '#3d4258');
    if (!LM) { G.strokeStyle = cc('#3d4258'); G.lineWidth = 0.8; G.beginPath(); G.ellipse(g[0], g[1] - 3, g[2], g[3], 0, 0, Math.PI); G.stroke(); }
    const l = PX(x, y, 72); F([[l[0] - 4.5, l[1]], [l[0] + 4.5, l[1]], [l[0] + 4.5, l[1] - 8], [l[0] - 4.5, l[1] - 8]], '#fff3b0');
    if (LM) lit(() => { G.fillStyle = '#fff6c8'; G.fillRect(l[0] - 4.5, l[1] - 8, 9, 8); });
    if (!LM) { Ln([[l[0] - 1.5, l[1]], [l[0] - 1.5, l[1] - 8]], '#3d4258', 0.6); Ln([[l[0] + 1.5, l[1]], [l[0] + 1.5, l[1] - 8]], '#3d4258', 0.6); }
    F([[l[0] - 6, l[1] - 8], [l[0] + 6, l[1] - 8], [l[0], l[1] - 16]], '#c4442f'); F([[l[0], l[1] - 16], [l[0] + 6, l[1] - 8], [l[0] + 2, l[1] - 8]], '#a5372a');
    glow(l[0], l[1] - 4, 22, '255,240,170', 0.9);
  }

  // ---------------------------------------------------------------- Objekt-Ebene
  function bbox(o) {
    if (o.bb) return o.bb;
    let x0, x1, y0, y1;
    if (o.kind === 'lamp') { const p = PX(o.x, o.y, 0); x0 = p[0] - 20; x1 = p[0] + 20; y0 = p[1] - 30; y1 = p[1] + 12; }
    else if (o.kind === 'lh') { const p = PX(o.x, o.y, 0); x0 = p[0] - 40; x1 = p[0] + 40; y0 = p[1] - 120; y1 = p[1] + 24; }
    else if (o.kind === 'ship') { const a = PX(o.x0, o.y1, 0), b = PX(o.x1, o.y0, 0); x0 = a[0] - 20; x1 = b[0] + 20; y0 = Math.min(a[1], b[1]) - 60; y1 = Math.max(a[1], b[1]) + 40; }
    else {
      const p = PX(o.gx + 0.5, o.gy + 0.5, 0); let top = 40;
      if (o.kind === 'tile') o.t.parts.forEach(q => { top = Math.max(top, (q.top || 0) + (q.ant || 0) + (q.tier ? q.tier.h : 0) + 20); });
      if (o.kind === 'hqmain') top = 200;
      if (o.kind === 'room') top = 90;
      x0 = p[0] - 44; x1 = p[0] + 44 + (o.kind === 'tile' && o.t.parts.some(q => q.type === 'crane') ? 80 : 0);
      if (o.kind === 'tile' && o.t.parts.some(q => q.type === 'plane' || q.type === 'dish' || q.type === 'flood')) { x0 -= 40; x1 += 40; y1 += 30; } y0 = p[1] - top - 20; y1 = p[1] + 24;
      if (o.kind === 'hqmain' || o.kind === 'room') return [x0, y0, x1, y1]; // HQ: Höhe ändert sich
    }
    return (o.bb = [x0, y0, x1, y1]);
  }
  function drawObj(o) {
    LK = !S.districts[o.d];
    if (o.kind === 'tile') { const ps = o.t.parts; for (let k = 0; k < ps.length; k++) { const p = ps[k], f = P[p.type]; if (f) f(p); } }
    else if (o.kind === 'lamp') lamp(o);
    else if (o.kind === 'ship') ship(o);
    else if (o.kind === 'lh') lighthouse(o);
    else if (o.kind === 'hqmain') hqMain();
    else if (o.kind === 'room') roomBld(o);
    else if (o.kind === 'pad') pad(o);
    LK = false;
  }
  // Räumliches Raster (Spalten à 256 px) – damit beim Kachel-Rendern nicht alle Objekte geprüft werden müssen
  const BCW = 256; let bcols = null, bcolsN = 0;
  function buildCols() {
    bcols = new Map(); bcolsN = objects.length;
    objects.forEach((o, k) => { const b = bbox(o); for (let c = Math.floor(b[0] / BCW); c <= Math.floor(b[2] / BCW); c++) { let l = bcols.get(c); if (!l) bcols.set(c, l = []); l.push(k); } });
  }
  function drawObjects(rx0, ry0, rx1, ry1) {
    if (!bcols || bcolsN !== objects.length) buildCols();
    const c0 = Math.floor(rx0 / BCW), c1 = Math.floor(rx1 / BCW), idx = [];
    for (let c = c0; c <= c1; c++) { const l = bcols.get(c); if (l) for (const k of l) idx.push(k); }
    idx.sort((a, b) => a - b);
    let last = -1;
    for (const k of idx) { if (k === last) continue; last = k; const o = objects[k], b = bbox(o);
      if (b[2] < rx0 || b[0] > rx1 || b[3] < ry0 || b[1] > ry1) continue; drawObj(o); }
  }

  // ---------------------------------------------------------------- Boden-Ebene
  const GRASS = ['#9dd486', '#9dd486', '#b6cc9b', '#a6dd8c', '#a2d68e', '#a9d98a', '#a6d08e', '#9fd88a', '#b0cf9a'];
  function lotColor(t) {
    switch (t.lot) {
      case 'cobble': return '#ebe0cc'; case 'concrete': return '#d5dadf'; case 'industry': return '#d4cfc5';
      case 'lawn': return '#a8e08f'; case 'plaza': return '#e2e7ef'; case 'market': return '#efe4cf'; case 'park': return '#a3da8b';
      case 'sand': return '#f4e0aa'; case 'promenade': return '#eee2cc'; case 'tarmac': return '#a9afb9'; case 'runway': return '#6e7480';
      case 'campus': return '#e9e3d4'; case 'lawn2': return '#a6dc8c'; case 'field': return '#98d280'; case 'space': return '#dde1e6'; case 'pad': return '#c9cdd3';
    }
    return GRASS[t.d];
  }
  // Bodenmarkierungen der neuen Flächenarten
  function lotDetail(t) {
    const {gx, gy} = t;
    switch (t.lot) {
      case 'sand': {
        for (let k = 0; k < 7; k++) { const q = PX(gx + hsh(gx + k, gy) , gy + hsh(gy, gx + k * 3)); E(q[0], q[1], 1.6, 0.8, 'rgba(200,160,90,.18)'); }
        if (t.surf) { fT(gx + 0.72, gy, gx + 1, gy + 1, 0, '#e9d091'); fT(gx + 0.86, gy, gx + 1, gy + 1, 0, '#d9c084'); }
        break; }
      case 'promenade': { G.beginPath(); for (let k = 1; k < 4; k++) { const a = PX(gx + k / 4, gy), b = PX(gx + k / 4, gy + 1), c2 = PX(gx, gy + k / 4), d = PX(gx + 1, gy + k / 4); G.moveTo(a[0], a[1]); G.lineTo(b[0], b[1]); G.moveTo(c2[0], c2[1]); G.lineTo(d[0], d[1]); }
        G.strokeStyle = 'rgba(190,150,110,.16)'; G.lineWidth = 0.7; G.stroke(); break; }
      case 'tarmac': {
        Ln([PX(gx, gy + 0.5), PX(gx + 1, gy + 0.5)], 'rgba(0,0,0,.05)', 0.6); Ln([PX(gx + 0.5, gy), PX(gx + 0.5, gy + 1)], 'rgba(0,0,0,.05)', 0.6);
        if (t.taxi) { Ln([PX(gx, gy + 0.5), PX(gx + 1, gy + 0.5)], '#f2c230', 1.3); [0.06, 0.94].forEach(v => { const q = PX(gx + 0.5, gy + v); E(q[0], q[1], 1.2, 0.6, '#5aa0ff'); }); }
        if (t.stand) { Ln([PX(gx + 0.5, gy + 0.05), PX(gx + 0.5, gy + 1)], '#f2c230', 1.1); fT(gx + 0.1, gy + 0.02, gx + 0.9, gy + 0.08, 0, '#f2c230'); }
        break; }
      case 'runway': {
        const W = '#f4f6f8', dx = gx - C;
        if (t.rw === 0) { fT(gx, gy + 0.06, gx + 1, gy + 0.1, 0, W); fT(gx + 0.2, gy + 0.96, gx + 0.62, gy + 1, 0, W); }
        else { fT(gx, gy + 0.9, gx + 1, gy + 0.94, 0, W); fT(gx + 0.2, gy, gx + 0.62, gy + 0.04, 0, W); }
        if (dx === 7 || dx === 17) { const x0 = dx === 7 ? gx + 0.1 : gx + 0.55, x1 = x0 + 0.35; for (let k = 0; k < 4; k++) { const y0 = gy + 0.16 + k * 0.19; fT(x0, y0, x1, y0 + 0.1, 0, W); } }
        if (dx === 9 || dx === 15) { const x0 = gx + 0.15; fT(x0, gy + (t.rw ? 0.12 : 0.5), x0 + 0.5, gy + (t.rw ? 0.4 : 0.78), 0, W); }
        break; }
      case 'pad': {
        Ln([PX(gx, gy + 0.5), PX(gx + 1, gy + 0.5)], 'rgba(0,0,0,.06)', 0.6); Ln([PX(gx + 0.5, gy), PX(gx + 0.5, gy + 1)], 'rgba(0,0,0,.06)', 0.6);
        if (t.lix === 1 && t.liy === 1) { const p = PX(gx + 0.5, gy + 0.5); E(p[0], p[1], 26, 13, '#a9aeb6'); E(p[0], p[1], 22, 11, '#bfc3ca');
          G.strokeStyle = '#f2c230'; G.lineWidth = 2; G.setLineDash([5, 4]); G.beginPath(); G.ellipse(p[0], p[1], 24, 12, 0, 0, 6.2832); G.stroke(); G.setLineDash([]);
          fT(gx + 0.38, gy + 0.55, gx + 0.62, gy + 1.0, 0, '#3d4048'); fY(gx + 0.38, gx + 0.62, gy + 1.0, -3, 0, '#2a2d34'); }
        if (t.lix === 1 && t.liy === 2) fT(gx + 0.38, gy, gx + 0.62, gy + 0.6, 0, '#3d4048');
        if (t.lix === 0) fT(gx, gy, gx + 0.04, gy + 1, 0, '#f2c230'); if (t.lix === 2) fT(gx + 0.96, gy, gx + 1, gy + 1, 0, '#f2c230');
        if (t.liy === 0) fT(gx, gy, gx + 1, gy + 0.04, 0, '#f2c230'); if (t.liy === 2) fT(gx, gy + 0.96, gx + 1, gy + 1, 0, '#f2c230');
        break; }
      case 'space': case 'campus': { if (t.kind === 'bld' && hsh(gx, gy) < 0.5) { fT(gx + 0.06, gy + 0.9, gx + 0.94, gy + 0.96, 0, t.lot === 'space' ? '#c9d0da' : '#a6dc8c'); } break; }
    }
  }
  function bigGroundDraw(g) {
    if (g.type === 'rwnum') { LK = !S.districts[g.d]; const o = PX(g.x, g.y); G.save(); G.transform(1, 0.5, -1, 0.5, o[0], o[1]); G.rotate(g.rot);
      G.fillStyle = cc('#f4f6f8'); G.font = '900 20px -apple-system,system-ui,sans-serif'; G.textAlign = 'center'; G.textBaseline = 'middle'; G.fillText(g.text, 0, 0); G.restore(); G.textBaseline = 'alphabetic'; LK = false; return; }
    if (g.type !== 'stadium') return;
    LK = !S.districts[g.d];
    const cx = (g.x0 + g.x1) / 2, cy = (g.y0 + g.y1) / 2, rx = (g.x1 - g.x0) / 2 - 0.25, ry = (g.y1 - g.y0) / 2 - 0.3;
    const oval = (ax, ay, n) => { const pts = []; for (let k = 0; k < (n || 40); k++) { const a = k / (n || 40) * 6.2832; pts.push(PX(cx + Math.cos(a) * ax, cy + Math.sin(a) * ay, 0)); } return pts; };
    F(oval(rx, ry), '#d9735a');
    if (!LM) for (let l = 1; l < 4; l++) { const pts = oval(rx - l * 0.07, ry - l * 0.07); pts.push(pts[0]); Ln(pts, 'rgba(255,255,255,.55)', 0.6); }
    F(oval(rx - 0.3, ry - 0.3), '#7fc86a');
    const fx0 = cx - rx + 0.55, fx1 = cx + rx - 0.55, fy0 = cy - ry + 0.42, fy1 = cy + ry - 0.42;
    for (let i = 0; i < 6; i++) { const a = fx0 + (fx1 - fx0) * i / 6; if (i % 2) fT(a, fy0, a + (fx1 - fx0) / 6, fy1, 0, '#8fd47a'); }
    if (!LM) { Ln([PX(fx0, fy0), PX(fx1, fy0), PX(fx1, fy1), PX(fx0, fy1), PX(fx0, fy0)], '#ffffff', 1); Ln([PX(cx, fy0), PX(cx, fy1)], '#ffffff', 1);
      const c = PX(cx, cy); G.strokeStyle = cc('#ffffff'); G.lineWidth = 1; G.beginPath(); G.ellipse(c[0], c[1], 14, 7, 0, 0, 6.2832); G.stroke();
      [fx0, fx1].forEach(x => { Ln([PX(x, cy - 0.18, 0), PX(x, cy - 0.18, 5), PX(x, cy + 0.18, 5), PX(x, cy + 0.18, 0)], '#ffffff', 1.2); }); }
    LK = false;
  }
  function groundBase(t) {
    const {gx, gy} = t;
    LK = !S.districts[t.d];
    const e = 0.012;
    if (t.kind === 'water') { F([PX(gx - e, gy - e, -4), PX(gx + 1 + e, gy - e, -4), PX(gx + 1 + e, gy + 1 + e, -4), PX(gx - e, gy + 1 + e, -4)], '#62c3ee'); LK = false; return; }
    let c;
    if (t.kind === 'road') c = '#7d8496';
    else if (t.kind === 'hq') c = (gx + gy) % 2 ? '#e4e8f8' : '#dde2f5';
    else if (t.lot && t.kind !== 'park' || t.kind === 'bld' || t.kind === 'plaza' || (t.kind === 'park' && !t.edge)) c = lotColor(t);
    else c = GRASS[t.d];
    if (t.kind === 'grass' || (t.kind === 'park' && t.edge)) c = (gx + gy) % 2 ? sh(c, 0.04) : c;
    F([PX(gx - e, gy - e), PX(gx + 1 + e, gy - e), PX(gx + 1 + e, gy + 1 + e), PX(gx - e, gy + 1 + e)], c);
    if (t.kind === 'bld' && t.lot === 'cobble' && !LM) { // Pflaster-Fugen
      G.beginPath(); for (let k = 1; k < 6; k++) { const a = PX(gx + k / 6, gy), b = PX(gx + k / 6, gy + 1), c2 = PX(gx, gy + k / 6), d = PX(gx + 1, gy + k / 6); G.moveTo(a[0], a[1]); G.lineTo(b[0], b[1]); G.moveTo(c2[0], c2[1]); G.lineTo(d[0], d[1]); }
      G.strokeStyle = 'rgba(160,130,90,.12)'; G.lineWidth = 0.6; G.stroke();
    }
    if (t.lot && !LM) lotDetail(t);
    if (t.kind === 'plaza' && gx - C === -4) { const p = PX(gx + 0.5, gy + 0.5); for (let r = 3; r >= 1; r--) E(p[0], p[1], r * 9, r * 4.5, r % 2 ? '#e6d8bd' : '#efe4cf'); }
    if (t.kind === 'hq') { const p = PX(gx + 0.5, gy + 0.5); if (!LK) { G.strokeStyle = 'rgba(120,130,190,.18)'; G.lineWidth = 0.7; G.beginPath();
      for (let k = 1; k < 4; k++) { const a = PX(gx + k / 4, gy), b = PX(gx + k / 4, gy + 1), c2 = PX(gx, gy + k / 4), d = PX(gx + 1, gy + k / 4); G.moveTo(a[0], a[1]); G.lineTo(b[0], b[1]); G.moveTo(c2[0], c2[1]); G.lineTo(d[0], d[1]); } G.stroke(); } }
    if (t.kind === 'industry' || t.lot === 'industry') { if (!LM) { const a = PX(gx + 0.05, gy + 0.97), b = PX(gx + 0.95, gy + 0.97); Ln([a, b], '#f0c419', 1); } }
    LK = false;
  }
  function roadMarks(t) {
    const {gx, gy} = t, sw = 0.13, band = '#e3e6ee', curb = '#b5bccb';
    LK = !S.districts[t.d];
    if (t.sw[0]) { fT(gx, gy, gx + sw, gy + 1, 1.5, band); fX(gx + sw, gy, gy + 1, 0, 1.5, curb); }
    if (t.sw[2]) { fT(gx, gy, gx + 1, gy + sw, 1.5, band); fY(gx, gx + 1, gy + sw, 0, 1.5, curb); }
    if (t.sw[1]) { fT(gx + 1 - sw, gy, gx + 1, gy + 1, 1.5, band); Ln([PX(gx + 1 - sw, gy, 1.5), PX(gx + 1 - sw, gy + 1, 1.5)], curb, 0.8); }
    if (t.sw[3]) { fT(gx, gy + 1 - sw, gx + 1, gy + 1, 1.5, band); Ln([PX(gx, gy + 1 - sw, 1.5), PX(gx + 1, gy + 1 - sw, 1.5)], curb, 0.8); }
    if (t.inter) {
      const T = (x, y) => tiles[y] && tiles[y][x];
      const nr = (x, y) => { const q = T(x, y); return q && q.kind !== 'road'; };
      if (nr(gx - 1, gy - 1)) fT(gx, gy, gx + sw, gy + sw, 1.5, band);
      if (nr(gx + 1, gy - 1)) fT(gx + 1 - sw, gy, gx + 1, gy + sw, 1.5, band);
      if (nr(gx - 1, gy + 1)) fT(gx, gy + 1 - sw, gx + sw, gy + 1, 1.5, band);
      if (nr(gx + 1, gy + 1)) fT(gx + 1 - sw, gy + 1 - sw, gx + 1, gy + 1, 1.5, band);
      // Gullydeckel
      const p = PX(gx + 0.5, gy + 0.5); E(p[0], p[1], 2.4, 1.2, 'rgba(0,0,0,.18)');
    } else {
      G.setLineDash([4, 4]);
      if (t.rc) Ln([PX(gx + 0.5, gy + 0.08), PX(gx + 0.5, gy + 0.92)], 'rgba(255,255,255,.75)', 1);
      else Ln([PX(gx + 0.08, gy + 0.5), PX(gx + 0.92, gy + 0.5)], 'rgba(255,255,255,.75)', 1);
      G.setLineDash([]);
      (t.zebra || []).forEach(z => {
        for (let i = 0; i < 5; i++) {
          const a = 0.17 + i * 0.14, b = a + 0.07;
          if (z === '-y') fT(gx + a, gy + 0.03, gx + b, gy + 0.2, 0, '#f2f3f5');
          if (z === '+y') fT(gx + a, gy + 0.8, gx + b, gy + 0.97, 0, '#f2f3f5');
          if (z === '-x') fT(gx + 0.03, gy + a, gx + 0.2, gy + b, 0, '#f2f3f5');
          if (z === '+x') fT(gx + 0.8, gy + a, gx + 0.97, gy + b, 0, '#f2f3f5');
        }
      });
    }
    LK = false;
  }
  function groundItems(t) {
    const {gx, gy} = t;
    LK = !S.districts[t.d];
    if (t.kind === 'water') {
      const T = (x, y) => tiles[y] && tiles[y][x];
      const l = T(gx - 1, gy), b = T(gx, gy - 1);
      if (l && l.kind === 'beach') { fX(gx, gy, gy + 1, -4, 0, '#dcc386'); if (!LM) { const ph = time0(gx, gy); Ln([PX(gx + 0.04, gy, -3.6), PX(gx + 0.1, gy + 0.3 + ph, -3.6), PX(gx + 0.05, gy + 0.65, -3.6), PX(gx + 0.1, gy + 1, -3.6)], 'rgba(255,255,255,.85)', 1.4); } }
      else if (l && l.kind !== 'water') { fX(gx, gy, gy + 1, -4, 0, '#a9b3bf'); Ln([PX(gx, gy, 0), PX(gx, gy + 1, 0)], '#eef1f4', 1.2); }
      if (b && b.kind !== 'water') { fY(gx, gx + 1, gy, -4, 0, '#c3ccd6'); Ln([PX(gx, gy, 0), PX(gx + 1, gy, 0)], '#eef1f4', 1.2); }
      if (t.pierFull || t.deck) {
        const y0 = t.deck ? gy - 0.01 : gy + 0.36, y1 = t.deck ? gy + 1.01 : gy + 0.64, x0 = gx - 0.01, x1 = gx + 1.01;
        for (let k = 0; k < 3; k++) { const x = gx + 0.2 + k * 0.3; box3(x - 0.018, y1 - 0.03, x + 0.018, y1, -4, 1.5, '#6b4a35'); }
        boxG(x0, y0, x1, y1, 0.3, 1.5, '#c49564', '#a87c50', '#d6a874');
        if (!LM) { for (let k = 1; k < 8; k++) { const x = gx + k / 8; Ln([PX(x, y0, 1.5), PX(x, y1, 1.5)], 'rgba(90,60,30,.22)', 0.5); }
          if (t.pierFull) { Ln([PX(x0, y0 + 0.02, 4.5), PX(x1, y0 + 0.02, 4.5)], '#ffffff', 0.8); Ln([PX(x0, y1 - 0.02, 4.5), PX(x1, y1 - 0.02, 4.5)], '#ffffff', 0.8); } }
      }
      if (t.pier) {
        const y0 = gy + 0.42, y1 = gy + 0.58, x1 = gx + 0.78;
        for (let k = 0; k < 4; k++) { const x = gx + 0.15 + k * 0.2; box3(x - 0.015, y1 - 0.015, x + 0.015, y1 + 0.015, -4, 1, '#6b4a35'); }
        boxG(gx, y0, x1, y1, 0, 1.2, '#c49564', '#a87c50', '#d6a874');
        if (!LM) for (let k = 1; k < 10; k++) { const x = gx + x1 * 0 + (x1 - gx) * k / 10; Ln([PX(x, y0, 1.2), PX(x, y1, 1.2)], 'rgba(90,60,30,.25)', 0.5); }
        const bp = PX(x1 - 0.05, y0 + 0.03, 1.2); E(bp[0], bp[1] - 1, 1.3, 0.8, '#3d4258');
      }
    }
    // Poller an der Kaimauer
    if (t.kind !== 'water' && t.d === 1) { const r = tiles[gy][gx + 1]; if (r && r.kind === 'water') for (let k = 0; k < 3; k++) { const p = PX(gx + 0.94, gy + 0.2 + k * 0.3, 0); E(p[0], p[1] - 1.2, 1.4, 0.8, '#3d4258'); F([[p[0] - 1.4, p[1] - 1.2], [p[0] + 1.4, p[1] - 1.2], [p[0] + 1.4, p[1]], [p[0] - 1.4, p[1]]], '#3d4258'); } }
    for (const g of t.ground) {
      if (g.type === 'pool') {
        fT(g.x0 - 0.02, g.y0 - 0.02, g.x1 + 0.02, g.y1 + 0.02, 0, '#f4f1ea');
        fT(g.x0, g.y0, g.x1, g.y1, 0, '#4fc1ec');
        fY(g.x0, g.x1, g.y0, -2, 0, '#3aa6d6'); fX(g.x0, g.y0, g.y1, -2, 0, '#2f95c4');
        if (!LM) { Ln([PX(g.x0 + 0.05, g.y0 + 0.08), PX(g.x0 + 0.2, g.y0 + 0.08)], 'rgba(255,255,255,.6)', 0.8); Ln([PX(g.x0 + 0.15, g.y0 + 0.15), PX(g.x0 + 0.32, g.y0 + 0.15)], 'rgba(255,255,255,.5)', 0.8); }
      } else if (g.type === 'bed') { const p = PX(g.x, g.y); E(p[0], p[1], 7, 3.5, '#8a6a4a'); if (!LM) for (let k = 0; k < 7; k++) E(p[0] - 5 + (k * 1.7) % 10, p[1] - 1.5 + (k * 1.3) % 3, 1.2, 0.9, k % 3 ? g.c : '#ffffff'); }
      else if (g.type === 'path') {
        const c = '#e8dcc3';
        if (g.dir === 'x') fT(gx, gy + 0.44, gx + 1, gy + 0.56, 0, c); else fT(gx + 0.44, gy, gx + 0.56, gy + 1, 0, c);
        if (g.curve) fT(gx + 0.44, gy + 0.44, gx + 0.56, gy + 1, 0, c);
      } else if (g.type === 'pond') { const p = PX(g.x, g.y); E(p[0], p[1], 15, 7.5, '#cdbf9e'); E(p[0], p[1], 13, 6.3, '#5fc0ec'); E(p[0] - 3, p[1] - 1, 5, 2, 'rgba(255,255,255,.35)'); E(p[0] + 4, p[1] + 1, 2, 1, '#6cc070'); }
      else if (g.type === 'fence') { for (let k = 0; k <= 10; k++) { const x = g.x0 + (g.x1 - g.x0) * k / 10, p = PX(x, g.y); Ln([p, [p[0], p[1] - 3.5]], '#ffffff', 0.9); }
        Ln([PX(g.x0, g.y, 2.6), PX(g.x1, g.y, 2.6)], '#ffffff', 0.8); }
      else if (g.type === 'drive') fT(g.x0, g.y0, g.x1, g.y1, 0, '#d9d4cb');
      else if (g.type === 'towel') { const a = g.axis === 'x' ? [0.14, 0.06] : [0.06, 0.14]; fT(g.x - a[0], g.y - a[1], g.x + a[0], g.y + a[1], 0.2, g.c);
        if (!LM) fT(g.axis === 'x' ? g.x - 0.02 : g.x - a[0], g.axis === 'x' ? g.y - a[1] : g.y - 0.02, g.axis === 'x' ? g.x + 0.02 : g.x + a[0], g.axis === 'x' ? g.y + a[1] : g.y + 0.02, 0.25, '#ffffff'); }
      else if (g.type === 'castle') { box3(g.x - 0.05, g.y - 0.05, g.x + 0.05, g.y + 0.05, 0, 3, '#e2c486'); box3(g.x - 0.02, g.y - 0.02, g.x + 0.02, g.y + 0.02, 3, 6, '#e8cc90');
        if (!LM) { const q = PX(g.x, g.y, 6); Ln([q, [q[0], q[1] - 4]], '#6b4a35', 0.5); F([[q[0], q[1] - 4], [q[0] + 3, q[1] - 3.2], [q[0], q[1] - 2.4]], '#ff5d6c'); } }
      else if (g.type === 'carts') { box3(g.x, g.y, g.x + 0.1, g.y + 0.08, 0.4, 3.5, '#f2c230'); for (let k = 1; k < 4; k++) box3(g.x + k * 0.12, g.y, g.x + k * 0.12 + 0.1, g.y + 0.08, 0.4, 3, k % 2 ? '#c9d0da' : '#7aa0c0'); }
      else if (g.type === 'qpath') { const c = '#efe6cf';
        if (g.ix === 1) fT(gx + 0.42, gy, gx + 0.58, gy + 1, 0, c); if (g.iy === 1) fT(gx, gy + 0.42, gx + 1, gy + 0.58, 0, c);
        if (g.ix === 1 && g.iy === 1) { const p = PX(gx + 0.5, gy + 0.5); E(p[0], p[1], 20, 10, c); E(p[0], p[1], 13, 6.5, '#ff9fb8'); E(p[0], p[1], 9, 4.5, '#a6dc8c'); } }
      else if (g.type === 'disc') { const p = PX(g.x, g.y); E(p[0], p[1], 22, 11, '#cfd5dd'); E(p[0], p[1], 18, 9, '#e7ebf0'); }
      else if (g.type === 'truck') { box3(g.x - 0.08, g.y - 0.06, g.x + 0.08, g.y + 0.06, 0.5, 5, g.c); box3(g.x + 0.09, g.y - 0.06, g.x + 0.26, g.y + 0.06, 0.5, 7, '#eef0f3'); }
    }
    LK = false;
  }
  function shadowOf(t) {
    for (const p of t.parts) {
      if (!p.sh) continue;
      const [x0, y0, x1, y1] = p.fp, s = p.sh * 0.012;
      if (p.type === 'silo' || p.type === 'chimney' || p.type === 'tank') {
        const r = p.rr * 0.85, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        F([PX(cx - r, cy - r), PX(cx + r + s, cy - r - s), PX(cx + r + s, cy + r - s), PX(cx + r, cy + r), PX(cx - r, cy + r)], 'rgba(40,50,95,.13)');
        continue;
      }
      const hull = s2 => [PX(x0, y0), PX(x0 + s2, y0 - s2), PX(x1 + s2, y0 - s2), PX(x1 + s2, y1 - s2), PX(x1, y1), PX(x0, y1)];
      F(hull(s), 'rgba(40,50,95,.10)'); F(hull(s * 0.55), 'rgba(40,50,95,.08)');
    }
  }
  function slabSides() {
    for (let k = 0; k < N; k++) {
      const a = tiles[k][N - 1], b = tiles[N - 1][k];
      LK = !S.districts[a.d];
      const za = a.kind === 'water' ? -4 : 0;
      if (a.kind === 'water') fX(N, k, k + 1, -9, za, '#3d9fd4');
      fX(N, k, k + 1, -22, a.kind === 'water' ? -9 : za - 2.5, '#b98b5c'); if (a.kind !== 'water') fX(N, k, k + 1, za - 2.5, za, '#7cb866');
      LK = !S.districts[b.d];
      const zb = b.kind === 'water' ? -4 : 0;
      if (b.kind === 'water') fY(k, k + 1, N, -9, zb, '#4aaee0');
      fY(k, k + 1, N, -22, b.kind === 'water' ? -9 : zb - 2.5, '#d0a575'); if (b.kind !== 'water') fY(k, k + 1, N, zb - 2.5, zb, '#8fcf75');
    }
    LK = false;
  }
  function drawGround(rx0, ry0, rx1, ry1) {
    const vis = [];
    // nur Felder im passenden Rauten-Ausschnitt prüfen (u = gx − gy, v = gx + gy)
    const u0 = Math.floor((rx0 - 40) / 32) - 1, u1 = Math.ceil((rx1 + 40) / 32) + 1, v0 = Math.floor((ry0 - 30) / 16) - 2, v1 = Math.ceil((ry1 + 30) / 16) + 1;
    for (let gy = 0; gy < N; gy++) for (let gx = Math.max(0, u0 + gy, v0 - gy); gx < N && gx <= u1 + gy && gx <= v1 - gy; gx++) {
      const p = PX(gx + 0.5, gy + 0.5);
      if (p[0] + 40 < rx0 || p[0] - 40 > rx1 || p[1] + 30 < ry0 || p[1] - 30 > ry1) continue;
      vis.push(tiles[gy][gx]);
    }
    // Schatten der Insel
    if (!LM) { const a = PX(0, N, -22), b = PX(N, N, -22), c = PX(N, 0, -22); G.fillStyle = 'rgba(30,60,90,.12)'; G.beginPath(); G.moveTo(a[0] - 10, a[1] + 4); G.lineTo(b[0], b[1] + 18); G.lineTo(c[0] + 10, c[1] + 4); G.lineTo(c[0], c[1] - 10); G.lineTo(a[0], a[1] - 10); G.fill(); }
    vis.forEach(groundBase);
    vis.forEach(t => { if (t.kind === 'road') roadMarks(t); });
    vis.forEach(groundItems);
    for (const g of bigGround) { const a = PX(g.x0, g.y0), b = PX(g.x1, g.y1), l = PX(g.x0, g.y1), r = PX(g.x1, g.y0);
      if (r[0] < rx0 || l[0] > rx1 || b[1] < ry0 || a[1] > ry1) continue; bigGroundDraw(g); }
    vis.forEach(t => { if (t.parts && t.parts.length) { LK = !S.districts[t.d]; shadowOf(t); LK = false; } });
    // Schatten der Zentrale
    LK = false;
    const hs = hqH() * 0.012; F([PX(C - 0.92, C - 0.92), PX(C - 0.92 + hs, C - 0.92 - hs), PX(C - 0.08 + hs, C - 0.92 - hs), PX(C - 0.08 + hs, C - 0.08 - hs), PX(C - 0.08, C - 0.08), PX(C - 0.92, C - 0.08)], 'rgba(40,50,95,.12)');
    slabSides();
    // HQ-Gelände: Leuchtrand
    const hq = [PX(C - 1, C - 1, 0.2), PX(C + 2, C - 1, 0.2), PX(C + 2, C + 2, 0.2), PX(C - 1, C + 2, 0.2)];
    G.beginPath(); G.moveTo(hq[0][0], hq[0][1]); hq.forEach(q => G.lineTo(q[0], q[1])); G.closePath(); G.strokeStyle = 'rgba(94,240,255,.7)'; G.lineWidth = 1.6; G.stroke();
    // gesperrte Viertel: leichter Schleier
    G.fillStyle = 'rgba(70,76,120,.16)';
    for (const t of vis) if (!S.districts[t.d]) { path([PX(t.gx, t.gy), PX(t.gx + 1, t.gy), PX(t.gx + 1, t.gy + 1), PX(t.gx, t.gy + 1)]); G.fill(); }
  }

  // ---------------------------------------------------------------- Zwischenspeicher (Kacheln)
  // Statische Ebenen werden in 512×512-Pixel-Kacheln der aktuellen Zoomstufe vorgerendert und
  // wiederverwendet (LRU). Beim Verschieben werden nur neu sichtbare Kacheln gezeichnet; während
  // einer Zoom-Bewegung werden die alten Kacheln skaliert, danach in der neuen Stufe neu gerendert.
  const CPX = 512, MAXC = 60;
  const WB = {x0: -N * 32 - 30, x1: N * 32 + 30, y0: -260, y1: N * 32 + 40};
  const chunks = new Map(), pool = [];
  const stats = {rebuilds: 0, lights: 0, chunks: 0};
  let curS = 0, lastZoom = 0, zoomStamp = 0, key = '', frameNo = 0;
  function freeChunk(c) { if (pool.length < 8) pool.push(c.cv); else { c.cv.width = 0; c.cv.height = 0; } }
  function clearChunks(layer) { for (const [k, c] of chunks) if (!layer || c.layer === layer) { freeChunk(c); chunks.delete(k); } }
  function renderChunk(layer, s, i, j) {
    const cw = CPX / s, x0 = i * cw, y0 = j * cw, x1 = x0 + cw, y1 = y0 + cw;
    const ls = layer === "l" && s > 2 ? s / 2 : s, px = Math.round(cw * ls);
    const cv = pool.pop() || document.createElement('canvas');
    if (cv.width !== px || cv.height !== px) { cv.width = px; cv.height = px; }
    G = cv.getContext('2d'); G.setTransform(1, 0, 0, 1, 0, 0); G.globalCompositeOperation = 'source-over'; G.clearRect(0, 0, px, px);
    G.setTransform(ls, 0, 0, ls, -x0 * ls, -y0 * ls);
    const t0 = performance.now();
    if (layer === 'g') drawGround(x0, y0, x1, y1);
    else if (layer === 'o') drawObjects(x0, y0, x1, y1);
    else { LM = true; G.globalCompositeOperation = 'destination-out'; drawObjects(x0, y0, x1, y1); G.globalCompositeOperation = 'source-over'; LM = false; stats.lights++; }
    stats['t' + layer] = (stats['t' + layer] || 0) + performance.now() - t0;
    G = ctx; stats.chunks++;
    return {cv, layer, s, i, j, ls, used: frameNo};
  }
  function getChunk(layer, s, i, j, build) {
    const k = layer + '|' + s + '|' + i + '|' + j; let c = chunks.get(k);
    if (!c && build) { c = renderChunk(layer, s, i, j); chunks.set(k, c); }
    if (c) c.used = frameNo;
    return c;
  }
  function range(s) {
    const cw = CPX / s, vw = W / zoom, vh = H / zoom;
    const vx0 = Math.max(cam.x - vw / 2, WB.x0), vx1 = Math.min(cam.x + vw / 2, WB.x1), vy0 = Math.max(cam.y - vh / 2, WB.y0), vy1 = Math.min(cam.y + vh / 2, WB.y1);
    return [Math.floor(vx0 / cw), Math.floor(vx1 / cw), Math.floor(vy0 / cw), Math.floor(vy1 / cw)];
  }
  function ensure() {
    frameNo++;
    const now = performance.now(), s = zoom * dpr;
    if (zoom !== lastZoom) { lastZoom = zoom; zoomStamp = now; }
    const dk = S.districts.join(''), rk = ROOMS.map(r => S.rooms[r.id]).join(',');
    if (dk !== key.split('|')[0] || !key) { clearChunks(); stats.rebuilds++; }
    else if (rk !== key.split('|')[1]) { // nur die Kacheln rund um die Zentrale neu zeichnen
      const xa = (C - 1 - (C + 2)) * 32 - 50, xb = (C + 2 - (C - 1)) * 32 + 50, ya = (2 * C - 2) * 16 - 280, yb = (2 * C + 4) * 16 + 30;
      for (const [k2, c] of chunks) { const cw = CPX / c.s, x0 = c.i * cw, y0 = c.j * cw; if (x0 < xb && x0 + cw > xa && y0 < yb && y0 + cw > ya) { freeChunk(c); chunks.delete(k2); } }
    }
    key = dk + '|' + rk;
    if (!curS) curS = s;
    pendS = (now - zoomStamp > 160 && Math.abs(curS - s) / s > 0.004) ? s : 0;
    const r = range(curS); if ((r[1] - r[0] + 1) * (r[3] - r[2] + 1) > 40) { curS = s; pendS = 0; }
  }
  let pendS = 0;
  function drawLayer(layer, budget) {
    const s = curS, cw = CPX / s, r = range(s), k = zoom * dpr / s;
    const bx = dpr * (W / 2 - cam.x * zoom), by = dpr * (H / 2 - cam.y * zoom), crisp = Math.abs(k - 1) < 1e-4;
    let n = budget === undefined ? 1e9 : budget;
    for (let j = r[2]; j <= r[3]; j++) for (let i = r[0]; i <= r[1]; i++) {
      const c = getChunk(layer, s, i, j, n > 0 ? (chunks.has(layer + '|' + s + '|' + i + '|' + j) || n-- > 0) : false);
      if (!c) continue;
      if (crisp) ctx.drawImage(c.cv, Math.round(bx) + i * CPX, Math.round(by) + j * CPX, CPX, CPX);
      else { const xa = Math.round(bx + i * cw * zoom * dpr), xb = Math.round(bx + (i + 1) * cw * zoom * dpr), ya = Math.round(by + j * cw * zoom * dpr), yb = Math.round(by + (j + 1) * cw * zoom * dpr);
        ctx.drawImage(c.cv, xa, ya, xb - xa, yb - ya); }
    }
  }
  // Neue Zoomstufe schrittweise vorbereiten, Ränder vorab rendern, alte Kacheln verwerfen
  function prefetch(night) {
    const okI = (i, cw) => i * cw < WB.x1 && (i + 1) * cw > WB.x0, okJ = (j, cw) => j * cw < WB.y1 && (j + 1) * cw > WB.y0;
    const layers = night ? ['g', 'o', 'l'] : ['g', 'o'];
    if (pendS) {
      const s = pendS, r = range(s), cw = CPX / s; let n = 4, missing = 0;
      for (let j = r[2]; j <= r[3]; j++) for (let i = r[0]; i <= r[1]; i++) for (const layer of layers) {
        if (chunks.has(layer + '|' + s + '|' + i + '|' + j)) { chunks.get(layer + '|' + s + '|' + i + '|' + j).used = frameNo; continue; }
        if (n-- > 0) getChunk(layer, s, i, j, true); else missing++;
      }
      if (!missing) { curS = s; pendS = 0; }
    } else {
      const s = curS, r = range(s), cw = CPX / s;
      outer: for (let j = r[2] - 1; j <= r[3] + 1; j++) for (let i = r[0] - 1; i <= r[1] + 1; i++) {
        if (!okI(i, cw) || !okJ(j, cw)) continue;
        for (const layer of layers) if (!chunks.has(layer + '|' + s + '|' + i + '|' + j)) { getChunk(layer, s, i, j, true); break outer; }
      }
    }
    if (chunks.size > MAXC) {
      const list = [...chunks.entries()].filter(e => e[1].used < frameNo).sort((a, b) => a[1].used - b[1].used);
      for (let n = 0; n < list.length && chunks.size > MAXC; n++) { freeChunk(list[n][1]); chunks.delete(list[n][0]); }
    }
  }
  function invalidate() { key = ''; }

  // ---------------------------------------------------------------- Tag & Nacht
  const smooth = x => x * x * (3 - 2 * x);
  function nightAmt() {
    const p = (time / DAY_LEN) % 1;
    if (p < 0.5) return 0; if (p < 0.62) return smooth((p - 0.5) / 0.12);
    if (p < 0.88) return 1; return 1 - smooth((p - 0.88) / 0.12);
  }

  // ---------------------------------------------------------------- Bewegliches
  function time0(gx, gy) { return hsh(gx, gy) * 0.1; }
  const tileAt = (x, y) => { const r = tiles[Math.floor(y)]; return r && r[Math.floor(x)]; };
  function vehicle(c, x, y) {
    const ax = c.axis === 'x', dir = c.v > 0 ? 1 : -1;
    const L = c.type === 'bus' ? 0.6 : c.type === 'van' ? 0.38 : 0.32, Wd = c.type === 'bus' ? 0.2 : 0.17;
    const hl = L / 2, hw = Wd / 2;
    const x0 = ax ? x - hl : x - hw, x1 = ax ? x + hl : x + hw, y0 = ax ? y - hw : y - hl, y1 = ax ? y + hw : y + hl;
    const col0 = c.type === 'taxi' ? '#ffd23f' : c.type === 'bus' ? '#ff8a3d' : c.c;
    fT(x0 - 0.02, y0 - 0.02, x1 + 0.04, y1 + 0.02, 0, 'rgba(20,25,45,.22)');
    if (c.type === 'bus') {
      boxG(x0, y0, x1, y1, 1, 11, col0, sh(col0, -0.2), sh(col0, 0.25));
      if (ax) { fY(x0 + 0.04, x1 - 0.04, y1, 5.5, 9, '#2e4466'); fX(x1, y0 + 0.02, y1 - 0.02, 5.5, 9, '#3c5a86'); }
      else { fX(x1, y0 + 0.04, y1 - 0.04, 5.5, 9, '#2e4466'); fY(x0 + 0.02, x1 - 0.02, y1, 5.5, 9, '#3c5a86'); }
      return;
    }
    const bh = c.type === 'van' ? 6 : 4.2;
    boxG(x0, y0, x1, y1, 1, bh, col0, sh(col0, -0.22), sh(col0, 0.12));
    // Kabine (nach hinten versetzt)
    const f0 = c.type === 'van' ? 0.0 : 0.22, f1 = c.type === 'van' ? 0.68 : 0.72, ins = 0.02;
    let cx0, cx1, cy0, cy1;
    if (ax) { const a = dir > 0 ? x0 + L * (1 - f1) : x0 + L * f0, b = dir > 0 ? x0 + L * (1 - f0) : x0 + L * f1; cx0 = Math.min(a, b); cx1 = Math.max(a, b); cy0 = y0 + ins; cy1 = y1 - ins; if (c.type === 'van') { if (dir > 0) cx1 = x1 - 0.02; else cx0 = x0 + 0.02; } }
    else { const a = dir > 0 ? y0 + L * (1 - f1) : y0 + L * f0, b = dir > 0 ? y0 + L * (1 - f0) : y0 + L * f1; cy0 = Math.min(a, b); cy1 = Math.max(a, b); cx0 = x0 + ins; cx1 = x1 - ins; if (c.type === 'van') { if (dir > 0) cy1 = y1 - 0.02; else cy0 = y0 + 0.02; } }
    const ch = c.type === 'van' ? 9 : 7.2;
    boxG(cx0, cy0, cx1, cy1, bh, ch, '#40577a', '#2f4260', sh(col0, 0.2));
    if (c.type === 'taxi') { const p = PX((cx0 + cx1) / 2, (cy0 + cy1) / 2, ch); F([[p[0] - 2, p[1]], [p[0] + 2, p[1]], [p[0] + 2, p[1] - 2], [p[0] - 2, p[1] - 2]], '#ffffff'); }
  }
  function drawCars(dt, rx0, ry0, rx1, ry1) {
    for (const c of cars) {
      c.pos += c.v * dt; if (c.pos < 0) c.pos += N; if (c.pos > N) c.pos -= N;
      const lane = c.v > 0 ? 0.32 : 0.68;
      const gx = c.axis === 'x' ? c.pos : c.line + (c.v > 0 ? 0.68 : 0.32), gy = c.axis === 'x' ? c.line + lane : c.pos;
      const t = tileAt(gx, gy); if (!t || t.kind !== 'road') continue;
      const p = PX(gx, gy); if (p[0] < rx0 - 30 || p[0] > rx1 + 30 || p[1] < ry0 - 30 || p[1] > ry1 + 30) continue;
      c.sx = gx; c.sy = gy; c.vis = true;
      LK = !S.districts[t.d]; vehicle(c, gx, gy); LK = false;
    }
  }
  function drawPeds(dt, rx0, ry0, rx1, ry1) {
    for (const q of peds) {
      q.pos += q.v * dt; if (q.pos < 0) q.pos += N; if (q.pos > N) q.pos -= N;
      const gx = q.axis === 'x' ? q.pos : q.line + q.off, gy = q.axis === 'x' ? q.line + q.off : q.pos;
      const t = tileAt(gx, gy); if (!t || t.kind !== 'road' || !S.districts[t.d]) continue;
      const p = PX(gx, gy, 1.5); if (p[0] < rx0 - 20 || p[0] > rx1 + 20 || p[1] < ry0 - 20 || p[1] > ry1 + 20) continue;
      const X = p[0], Y = p[1], sw = Math.sin(time * 9 + q.ph) * 1.3, bob = Math.abs(Math.cos(time * 9 + q.ph)) * 0.4;
      G.fillStyle = 'rgba(20,25,45,.2)'; G.beginPath(); G.ellipse(X + 0.6, Y, 2, 1, 0, 0, 6.2832); G.fill();
      G.strokeStyle = q.p; G.lineWidth = 1.1; G.lineCap = 'round'; G.beginPath(); G.moveTo(X - 0.5, Y - 3); G.lineTo(X - 0.5 + sw * 0.6, Y - 0.2); G.moveTo(X + 0.5, Y - 3); G.lineTo(X + 0.5 - sw * 0.6, Y - 0.2); G.stroke();
      G.fillStyle = q.c; G.beginPath(); G.ellipse(X, Y - 4.6 - bob, 1.4, 2, 0, 0, 6.2832); G.fill();
      G.fillStyle = q.skin; G.beginPath(); G.arc(X, Y - 7.3 - bob, 1.25, 0, 6.2832); G.fill();
      G.lineCap = 'butt';
    }
  }
  function drawWater(rx0, ry0, rx1, ry1) {
    G.lineWidth = 1.1; G.lineCap = 'round'; G.strokeStyle = 'rgba(255,255,255,.5)'; G.beginPath();
    for (const t of waterTiles) {
      const gx = t.gx, gy = t.gy, c0 = PX(gx + 0.5, gy + 0.5, -4);
      if (c0[0] < rx0 - 50 || c0[0] > rx1 + 50 || c0[1] < ry0 - 40 || c0[1] > ry1 + 40) continue;
      for (let k = 0; k < 2; k++) {
        const ph = time * 0.6 + gx * 1.7 + gy * 2.3 + k * 3.1, f = (ph % 3) / 3, a = Math.sin(f * Math.PI);
        if (a < 0.2) continue;
        const p = PX(gx + 0.25 + k * 0.45, gy + 0.3 + k * 0.35 + f * 0.15, -4);
        if (p[0] < rx0 - 20 || p[0] > rx1 + 20 || p[1] < ry0 - 20 || p[1] > ry1 + 20) continue;
        G.moveTo(p[0] - 4 * a, p[1]); G.lineTo(p[0] + 4 * a, p[1]);
      }
    }
    G.stroke(); G.lineCap = 'butt';
  }
  function drawBoats(dt, rx0, ry0, rx1, ry1) {
    for (const b of boats) {
      b.pos += b.v * dt;
      const lo = b.lo || C - 9.3, hi = b.hi || C + 9.3; if (b.pos > hi) { b.v = -Math.abs(b.v); } if (b.pos < lo) { b.v = Math.abs(b.v); }
      const p = PX(b.x, b.pos, 0); if (p[0] < rx0 - 60 || p[0] > rx1 + 60 || p[1] < ry0 - 60 || p[1] > ry1 + 60) continue;
      LK = !S.districts[b.d == null ? 1 : b.d]; boat(b);
    }
    LK = false;
  }
  function drawSmoke() {
    for (const s of smokers) {
      if (!S.districts[s.d]) continue;
      for (let k = 0; k < 5; k++) {
        const ph = (time * 0.28 + k / 5 + s.ph) % 1, p = PX(s.x, s.y, s.z + ph * 46);
        ctx.fillStyle = `rgba(${226 - k * 5},${228 - k * 5},${236 - k * 4},${0.75 * (1 - ph) * Math.min(1, ph * 6)})`;
        ctx.beginPath(); ctx.arc(p[0] + ph * 22 + Math.sin(time + k) * 1.5, p[1], 3 + ph * 10, 0, 6.2832); ctx.fill();
      }
    }
    for (const f of fountains) {
      if (!S.districts[f.d]) continue;
      const b = PX(f.x, f.y, 12);
      ctx.fillStyle = 'rgba(200,240,255,.9)';
      for (let k = 0; k < 10; k++) { const ph = (time * 1.4 + k / 10) % 1, a = k / 10 * 6.2832;
        const x = b[0] + Math.cos(a) * ph * 9, y = b[1] - 6 * Math.sin(ph * Math.PI) + Math.sin(a) * ph * 4.5 + ph * 8;
        ctx.beginPath(); ctx.arc(x, y, 0.9, 0, 6.2832); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(b[0], b[1] - 3, 1.2, 4, 0, 0, 6.2832); ctx.fill();
    }
  }
  function drawBeacons(night) {
    const on = Math.sin(time * 3) > 0.2;
    for (const b of beacons) {
      if (!S.districts[b.d]) continue;
      const p = PX(b.x, b.y, b.z), o = Math.sin(time * 3 + b.ph) > 0.2;
      ctx.fillStyle = o ? '#ff4d6d' : '#7a2030'; ctx.beginPath(); ctx.arc(p[0], p[1], 1.6, 0, 6.2832); ctx.fill();
      if (o && night > 0.05) { ctx.fillStyle = `rgba(255,80,100,${0.35 * night})`; ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, 6.2832); ctx.fill(); }
    }
    // Zentrale: Mast-Licht
    const lvl = Object.values(S.rooms).reduce((a, b) => a + b, 0), Ht = hqH(), split = lvl >= 12 ? Ht * 0.72 : Ht, top = lvl >= 12 ? Ht : split;
    const t = PX(C - 0.5, C - 0.5, top + 23);
    ctx.fillStyle = on ? '#ff4d6d' : '#5a1020'; ctx.beginPath(); ctx.arc(t[0], t[1], 2.4, 0, 6.2832); ctx.fill();
    if (on) { ctx.fillStyle = 'rgba(255,77,109,.25)'; ctx.beginPath(); ctx.arc(t[0], t[1], 7, 0, 6.2832); ctx.fill(); }
    return t;
  }
  function searchlights(night) {
    if (night < 0.05) return;
    const lvl = Object.values(S.rooms).reduce((a, b) => a + b, 0), top = hqH();
    const o = PX(C - 0.5, C - 0.5, top + 2);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 2; k++) {
      const a = -Math.PI / 2 + Math.sin(time * 0.5 + k * 2.2) * 0.7, len = 260, w = 0.07;
      const g = ctx.createLinearGradient(o[0], o[1], o[0] + Math.cos(a) * len, o[1] + Math.sin(a) * len);
      g.addColorStop(0, `rgba(180,230,255,${0.32 * night})`); g.addColorStop(1, 'rgba(180,230,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(o[0], o[1]);
      ctx.lineTo(o[0] + Math.cos(a - w) * len, o[1] + Math.sin(a - w) * len); ctx.lineTo(o[0] + Math.cos(a + w) * len, o[1] + Math.sin(a + w) * len); ctx.fill();
    }
    ctx.restore();
  }
  function headlights(night) {
    if (night < 0.05) return;
    ctx.fillStyle = `rgba(255,240,190,${0.9 * night})`;
    for (const c of cars) {
      if (!c.vis) continue; c.vis = false;
      const t = tileAt(c.sx, c.sy); if (!t || !S.districts[t.d]) continue;
      const dir = c.v > 0 ? 1 : -1, L = c.type === 'bus' ? 0.3 : 0.17;
      const fx = c.axis === 'x' ? c.sx + dir * L : c.sx, fy = c.axis === 'x' ? c.sy : c.sy + dir * L;
      const p = PX(fx, fy, 2.6);
      ctx.beginPath(); ctx.arc(p[0], p[1], 1.1, 0, 6.2832); ctx.fill();
      const q = PX(fx + (c.axis === 'x' ? dir * 0.35 : 0), fy + (c.axis === 'x' ? 0 : dir * 0.35), 0);
      const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 9); g.addColorStop(0, `rgba(255,235,170,${0.28 * night})`); g.addColorStop(1, 'rgba(255,235,170,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(q[0], q[1], 9, 4.5, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = `rgba(255,240,190,${0.9 * night})`;
    }
  }
  function idleBadge() {
    const idle = rt.filter((r, i) => S.heroes[i].own && r.st === 'idle').length; if (!idle) return;
    const p = PX(C - 0.9, C - 0.5, hqH() * 0.72);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.arc(p[0] - 14, p[1] + 1, 8, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(p[0] - 14, p[1], 8, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#063'; ctx.font = '900 9px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(idle, p[0] - 14, p[1] + 0.5); ctx.textBaseline = 'alphabetic';
  }

  // ---------------------------------------------------------------- Große bewegte Objekte der neuen Viertel
  const inView = (x0, y0, x1, y1, v) => !(x1 < v[0] || x0 > v[2] || y1 < v[1] || y0 > v[3]);
  function drawWheel(v, night) {
    const {x, y} = WHEEL, hz = 50, R = 1.15, Rz = 46, b = PX(x, y, 0);
    if (!inView(b[0] - 70, b[1] - hz - 60, b[0] + 70, b[1] + 20, v)) return;
    LK = !S.districts[5];
    const ang = LK ? 0 : time * 0.16, n = 12;
    const pt = (a, dx) => PX(x + (dx || 0), y + Math.cos(a) * R, hz + Math.sin(a) * Rz);
    const legs = dx => { const h = PX(x + dx, y, hz); Ln([PX(x + dx, y - 0.55, 1.5), h, PX(x + dx, y + 0.55, 1.5)], '#e8edf3', 2.4); Ln([PX(x + dx, y - 0.3, 22), PX(x + dx, y + 0.3, 22)], '#e8edf3', 1.2); };
    legs(-0.16);
    const rim = dx => { G.beginPath(); for (let k = 0; k <= 36; k++) { const q = pt(k / 36 * 6.2832, dx); k ? G.lineTo(q[0], q[1]) : G.moveTo(q[0], q[1]); } G.strokeStyle = cc('#ffffff'); G.lineWidth = 1.6; G.stroke(); };
    rim(-0.07);
    G.beginPath(); for (let k = 0; k < n; k++) { const a = ang + k / n * 6.2832, h = PX(x, y, hz), q = pt(a, -0.07), q2 = pt(a, 0.07); G.moveTo(h[0], h[1]); G.lineTo(q[0], q[1]); G.moveTo(h[0], h[1]); G.lineTo(q2[0], q2[1]); }
    G.strokeStyle = cc('rgba(235,240,248,.9)'); G.lineWidth = 0.7; G.stroke();
    rim(0.07);
    const gc = ['#ff6b6b', '#ffd23f', '#3a9bd5', '#2ecc71', '#ff9f43', '#e84393'];
    for (let k = 0; k < n; k++) { const a = ang + k / n * 6.2832, q = pt(a, 0);
      Ln([q, [q[0], q[1] + 3]], '#9aa3ad', 0.7);
      const c = cc(gc[k % gc.length]); G.fillStyle = c; G.beginPath(); G.moveTo(q[0] - 3.2, q[1] + 3); G.lineTo(q[0] + 3.2, q[1] + 3); G.lineTo(q[0] + 2.6, q[1] + 8); G.lineTo(q[0] - 2.6, q[1] + 8); G.closePath(); G.fill();
      G.fillStyle = cc('#dff3ff'); G.fillRect(q[0] - 2.2, q[1] + 4, 4.4, 1.8); }
    const h = PX(x, y, hz); E(h[0], h[1], 3, 3, '#c9d0da'); E(h[0], h[1], 1.4, 1.4, '#e8573f');
    legs(0.16);
    if (night > 0.05 && !LK) { G.save(); G.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 24; k++) { const q = pt(ang * 0.5 + k / 24 * 6.2832, 0.07), on = (k + Math.floor(time * 4)) % 3 === 0;
        G.fillStyle = `rgba(${on ? '255,120,200' : '255,220,140'},${0.8 * night})`; G.beginPath(); G.arc(q[0], q[1], on ? 2.2 : 1.4, 0, 6.2832); G.fill(); }
      G.restore(); }
    LK = false;
  }
  // Flugzeuge: Start (Richtung +x) und Landung (aus +x kommend) im Wechsel, Zyklus 70 s
  function drawPlanes(v, night) {
    if (!S.districts[6]) return;
    const T = 70, t = time % T, ry = RUNWAY.y, list = [];
    if (t < 20) { // Start
      const u = t, xs = RUNWAY.x0 + 0.6 + 0.045 * u * u, lift = Math.max(0, xs - (C + 13.5)), z = lift * lift * 9 + lift * 10;
      list.push({x: xs, z, dir: 'x', a: Math.min(1, u / 0.8, (20 - u) / 1.5), gear: z < 30});
    } else if (t > 30 && t < 58) { // Landung
      const u = t - 30, touch = 13, xt = C + 16.2;
      let xs, z;
      if (u < touch) { const k = (touch - u); xs = xt + k * 1.25; z = k * k * 0.55 + k * 4.2; }
      else { const w = u - touch; xs = Math.max(C + 8.6, xt - 1.25 * w + 0.042 * w * w); z = 0; }
      list.push({x: xs, z, dir: 'x-', a: Math.min(1, u / 1.5, (28 - u) / 1.2), gear: z < 50});
    }
    for (const q of list) {
      const p = PX(q.x, ry, q.z); if (!inView(p[0] - 60, p[1] - 40, p[0] + 60, p[1] + 50 + q.z, v)) continue;
      G.globalAlpha = Math.max(0, q.a); plane(q.x, ry, q.z, q.dir, 1.15, '#2f6fd6', q.gear);
      const on = Math.sin(time * 6) > 0; const tip = PX(q.x - 0.18 * 1.15, ry + 0.6, q.z + 4);
      G.fillStyle = on ? '#ff4d6d' : '#7a2030'; G.beginPath(); G.arc(tip[0], tip[1], 1.3, 0, 6.2832); G.fill();
      if (night > 0.05) { const n0 = PX(q.x + (q.dir === 'x' ? 0.6 : -0.6), ry, q.z + 3); G.save(); G.globalCompositeOperation = 'lighter';
        const g = G.createRadialGradient(n0[0], n0[1], 0, n0[0], n0[1], 18); g.addColorStop(0, `rgba(255,245,200,${0.55 * night})`); g.addColorStop(1, 'rgba(255,245,200,0)'); G.fillStyle = g; G.beginPath(); G.arc(n0[0], n0[1], 18, 0, 6.2832); G.fill(); G.restore(); }
      G.globalAlpha = 1;
    }
  }
  // Rakete: steht auf der Rampe und startet ab und zu (Zyklus 150 s)
  function drawRocket(v, night) {
    const {x, y} = ROCKET, b = PX(x, y, 0), open = !!S.districts[8], T = 150, t = open ? (time + 95) % T : 0;
    let z = 0, a = 1, fire = 0, shake = 0;
    if (t > 120 && t < 124) { fire = (t - 120) / 4; shake = 1; }
    else if (t >= 124 && t < 142) { const u = t - 124; z = 4 * u * u + 6 * u; fire = 1; }
    else if (t >= 142) a = 0;
    else if (t < 3) a = t / 3;
    // Rauchwolken an der Rampe
    if (open && t > 120 && t < T) {
      const age = t - 120, k = Math.min(1, age / 3), fade = Math.max(0, 1 - Math.max(0, age - 14) / 16);
      if (inView(b[0] - 120, b[1] - 80, b[0] + 120, b[1] + 40, v) && fade > 0) {
        for (let i = 0; i < 14; i++) { const h1 = hsh(i, 3.1), h2 = hsh(i, 7.7), side = i % 2 ? 1 : -1, sp = (0.6 + h1) * k * (1 + age * 0.08);
          const px = b[0] + side * (12 + h2 * 50) * sp, py = b[1] + 4 - h1 * 16 * sp - age * 0.6 * h2, r = (8 + h1 * 12) * (0.5 + 0.5 * k) * (1 + age * 0.04);
          G.fillStyle = `rgba(${236 - i * 2},${238 - i * 2},${242 - i},${0.8 * fade})`; G.beginPath(); G.arc(px, py, r, 0, 6.2832); G.fill(); }
      }
      if (z > 0) { // Rauchsäule
        const top = PX(x, y, z), bot = PX(x, y, 0);
        if (inView(top[0] - 30, top[1] - 20, top[0] + 30, bot[1], v)) {
          const g = G.createLinearGradient(0, top[1], 0, bot[1]); g.addColorStop(0, 'rgba(255,240,220,.9)'); g.addColorStop(0.2, `rgba(240,242,246,${0.85 * fade})`); g.addColorStop(1, `rgba(230,233,240,${0.6 * fade})`);
          G.fillStyle = g; G.beginPath(); G.moveTo(top[0] - 4, top[1]); G.lineTo(top[0] + 4, top[1]); G.lineTo(bot[0] + 16, bot[1]); G.lineTo(bot[0] - 16, bot[1]); G.closePath(); G.fill(); }
      }
    }
    if (a <= 0) return;
    const rb = PX(x, y, z); if (!inView(rb[0] - 40, rb[1] - 110, rb[0] + 40, rb[1] + 90, v)) return;
    LK = !open; G.globalAlpha = a;
    if (fire > 0) { // Flamme
      const fl = (z > 0 ? 34 : 14 * fire) * (1 + Math.sin(time * 40) * 0.08);
      G.save(); G.globalCompositeOperation = 'lighter';
      let g = G.createRadialGradient(rb[0], rb[1] + 2, 0, rb[0], rb[1] + 2, fl * 0.9); g.addColorStop(0, 'rgba(255,240,180,.95)'); g.addColorStop(1, 'rgba(255,120,40,0)');
      G.fillStyle = g; G.beginPath(); G.arc(rb[0], rb[1] + 2, fl * 0.9, 0, 6.2832); G.fill();
      G.fillStyle = 'rgba(255,200,90,.95)'; G.beginPath(); G.moveTo(rb[0] - 4, rb[1]); G.quadraticCurveTo(rb[0], rb[1] + fl * 1.4, rb[0] + 4, rb[1]); G.fill();
      G.fillStyle = 'rgba(255,255,230,.95)'; G.beginPath(); G.moveTo(rb[0] - 2, rb[1]); G.quadraticCurveTo(rb[0], rb[1] + fl * 0.8, rb[0] + 2, rb[1]); G.fill();
      G.restore();
    }
    const sx = shake ? Math.sin(time * 60) * 0.004 : 0;
    rocket(x + sx, y - sx, z, 1);
    G.globalAlpha = 1; LK = false;
    if (open && t < 120 && !LM) { // Dampf beim Betanken
      for (let i = 0; i < 3; i++) { const ph = (time * 0.4 + i / 3) % 1, q = PX(x + 0.08, y + 0.08, 30 + i * 12); G.fillStyle = `rgba(255,255,255,${0.5 * (1 - ph)})`; G.beginPath(); G.arc(q[0] + ph * 12, q[1] - ph * 6, 2 + ph * 5, 0, 6.2832); G.fill(); }
    }
  }
  function drawLighthouseBeam(v, night) {
    if (night < 0.05 || !S.districts[5]) return;
    const l = PX(C + 17.5, C - 16.5, 76); if (!inView(l[0] - 220, l[1] - 120, l[0] + 220, l[1] + 120, v)) return;
    const a = time * 1.2, len = 190, w = 0.12, dx = Math.cos(a), dy = Math.sin(a) * 0.5;
    G.save(); G.globalCompositeOperation = 'lighter';
    const g = G.createLinearGradient(l[0], l[1], l[0] + dx * len, l[1] + dy * len); g.addColorStop(0, `rgba(255,245,190,${0.45 * night})`); g.addColorStop(1, 'rgba(255,245,190,0)');
    G.fillStyle = g; G.beginPath(); G.moveTo(l[0], l[1]); G.lineTo(l[0] + Math.cos(a - w) * len, l[1] + Math.sin(a - w) * len * 0.5); G.lineTo(l[0] + Math.cos(a + w) * len, l[1] + Math.sin(a + w) * len * 0.5); G.closePath(); G.fill();
    G.fillStyle = `rgba(255,250,210,${0.8 * night})`; G.beginPath(); G.arc(l[0], l[1], 5, 0, 6.2832); G.fill();
    G.restore();
  }
  // ---------------------------------------------------------------- Bild zeichnen
  function frame(dt) {
    ensure();
    const night = nightAmt();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Himmel
    const sky = ctx.createLinearGradient(0, 0, 0, cvs.height);
    const mixc = (a, b, f) => { const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16); return `rgb(${Math.round((A >> 16) * (1 - f) + (B >> 16) * f)},${Math.round((A >> 8 & 255) * (1 - f) + (B >> 8 & 255) * f)},${Math.round((A & 255) * (1 - f) + (B & 255) * f)})`; };
    sky.addColorStop(0, mixc('#a4dcf2', '#1d2552', night)); sky.addColorStop(1, mixc('#d4f0e2', '#3b4683', night));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cvs.width, cvs.height);
    drawLayer('g');
    const z = dpr * zoom, tx = dpr * (W / 2 - cam.x * zoom), ty = dpr * (H / 2 - cam.y * zoom);
    ctx.setTransform(z, 0, 0, z, tx, ty);
    const rx0 = cam.x - W / 2 / zoom, rx1 = cam.x + W / 2 / zoom, ry0 = cam.y - H / 2 / zoom, ry1 = cam.y + H / 2 / zoom;
    G = ctx;
    drawWater(rx0, ry0, rx1, ry1);
    drawCars(dt, rx0, ry0, rx1, ry1);
    drawPeds(dt, rx0, ry0, rx1, ry1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawLayer('o');
    ctx.setTransform(z, 0, 0, z, tx, ty);
    G = ctx; drawBoats(dt, rx0, ry0, rx1, ry1);
    const vw = [rx0, ry0, rx1, ry1], nA = night;
    drawWheel(vw, nA); drawRocket(vw, nA); drawPlanes(vw, nA);
    drawSmoke();
    // Nacht
    if (night > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const dk = 4 * night * (1 - night);
      const r = Math.round(255 - 138 * night), g = Math.round((255 - 128 * night) * (1 - 0.1 * dk)), b = Math.round((255 - 62 * night) * (1 - 0.22 * dk));
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(1, night * 1.15); drawLayer('l', 3); ctx.globalAlpha = 1;
      ctx.setTransform(z, 0, 0, z, tx, ty);
      headlights(night);
    } else cars.forEach(c => c.vis = false);
    drawBeacons(night);
    drawLighthouseBeam([rx0, ry0, rx1, ry1], night);
    searchlights(night);
    idleBadge();
    prefetch(night > 0.01);
  }
  return {frame, invalidate, nightAmt, hqH, stats};
})();
function invalidateCity() { City.invalidate(); }

function draw(dt) {
  City.frame(dt);
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (W / 2 - cam.x * zoom), dpr * (H / 2 - cam.y * zoom));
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
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  bubbles.length = 0; lockLabels = [];
  const hq = iso(C + 0.5, C + 0.5); hqScreen = toScreen(hq.x, hq.y - 20);
  drawIncidents(ctx, dt);
  // Viertel-Schilder
  for (let k = 0; k < NDIST; k++) {
    if (districtOpen(k)) continue;
    const D = districtInfo(k), c = DISTRICT_CENTER[k], p = iso(c[0] + 0.5, c[1] + 0.5), s = toScreen(p.x, p.y - 30);
    if (s.y < 84 || s.y > H - 80 || s.x < -60 || s.x > W + 60) continue; // nicht unter HUD/Leiste
    const real = typeof DISTRICTS !== 'undefined' && !!DISTRICTS[k], cost = D.cost || 0;
    label.x = s.x;
    const w = label(s.x, s.y, `🔒 ${D.name} · ${fmt(cost)} ⭐`, real && S.pts >= cost ? '#159a66' : 'rgba(12,17,40,.85)', true);
    if (real) lockLabels.push({x: label.x, y: s.y, w, k});
  }
  FX.drawScreen(ctx, dt);
  Game.emit('drawScreen', {ctx, dt});
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
}
