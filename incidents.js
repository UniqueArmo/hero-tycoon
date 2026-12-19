'use strict';
/* incidents.js – Notruf-Blasen auf dem Bildschirm (Gameplay-Agent) */
function rrect(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
// ==== Freie Fläche auf dem Bildschirm: Blasen nie unter HUD (oben), Leiste (unten links) oder Panel (rechts)
const SAFE = {t: -1, top: 80, bottom: 10, dockR: 290, dockTop: 0, right: 0};
function safeArea() {
  if (SAFE.t >= 0 && Math.abs(time - SAFE.t) < 0.5) return SAFE;
  SAFE.t = time;
  try {
    const hud = document.getElementById('hud'), tools = document.getElementById('tools'), dock = document.getElementById('dock'), panel = document.getElementById('panel');
    let top = 0, rightX = 0;
    [hud, tools].forEach(e => { if (!e) return; const r = e.getBoundingClientRect(); if (!r.height || r.top > H / 2) return;
      if (r.height > 70 && e === tools) rightX = Math.max(rightX, W - r.left + 4); // Werkzeug-Spalte (Panel offen) → rechts freihalten
      else top = Math.max(top, r.bottom); });
    SAFE.top = (top || 70) + 6;
    const dr = dock && dock.getBoundingClientRect();
    if (dr && dr.width) { SAFE.dockR = dr.right + 6; SAFE.dockTop = dr.top - 6; } else { SAFE.dockR = 0; SAFE.dockTop = H; }
    const open = panel && !panel.classList.contains('closed');
    SAFE.right = Math.max(open ? panel.getBoundingClientRect().width : 0, rightX);
  } catch (e) { SAFE.top = 80; SAFE.dockR = 290; SAFE.dockTop = H - 75; SAFE.right = 0; }
  return SAFE;
}
// Ist ein Bildschirmpunkt (Gebäude) sichtbar – also nicht außerhalb, nicht unter Panel?
function onScreen(x, y, m) { const A = safeArea(); m = m || 0; return x > -m && x < W - A.right + m && y > -m && y < H + m; }
// Blasenmitte in die freie Fläche einklemmen (r = Radius inkl. Spitze)
function clampBubble(x, y, r) {
  const A = safeArea();
  x = clamp(x, r + 6, W - A.right - r - 6);
  y = clamp(y, A.top + r + 4, H - r - 14);
  if (x - r < A.dockR && y + r + 10 > A.dockTop) {
    // über die Leiste schieben – oder seitlich daneben, wenn das näher ist
    const up = A.dockTop - r - 10, right = A.dockR + r;
    if (y - up < right - x || right > W - A.right - r - 6) y = Math.max(A.top + r + 4, up); else x = right;
  }
  return {x, y};
}
const CHEER_FX = [];
Game.on('cheer', ({inc}) => CHEER_FX.push({inc, t: 0.6, ox: (Math.random() - 0.5) * 26}));
function drawIncidents(ctx, dt) {
  incidents.forEach(inc => {
    const t = tiles[inc.gy] && tiles[inc.gy][inc.gx]; if (!t) return;
    const p = iso(inc.gx + 0.5, inc.gy + 0.5);
    const g = toScreen(p.x, p.y);
    inc._vis = onScreen(g.x, g.y, 20); inc._sx = null;
    if (!inc._vis) return;                      // außerhalb → Randpfeil (features.js)
    if (inc.big) { drawBigIncident(ctx, inc, t, p, g); return; }
    const s = toScreen(p.x, p.y - (t.h || 20) - 14);
    const bob = inc.hero < 0 ? Math.sin(time * 5 + inc.gx) * 3 : 0, r = 17;
    const cp = clampBubble(s.x, s.y - r + bob, r + 8), x = cp.x, y = cp.y;
    inc._sx = x; inc._sy = y;
    // Rauch/Warnung am Gebäude
    ctx.fillStyle = 'rgba(255,93,108,.25)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, 26 * zoom, 13 * zoom, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x, y + 2, r + 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = inc.hero >= 0 ? '#ffffff' : (inc.life < 10 && Math.sin(time * 12) > 0 ? '#ffd0d4' : '#ffffff');
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 6, y + r - 3); ctx.lineTo(x, y + r + 7); ctx.lineTo(x + 6, y + r - 3); ctx.fill();
    // Ring: verbleibende Zeit bzw. Fortschritt
    let frac, rc;
    if (inc.hero >= 0) { const h = rt[inc.hero]; frac = h.st === 'work' ? h.t / h.dur : 0; rc = HEROES[inc.hero].c2; }
    else { frac = inc.life / inc.maxLife; rc = inc.life < 10 ? '#ff5d6c' : '#ffb02e'; }
    ctx.strokeStyle = rc; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, r - 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((TYPES[inc.type] || {}).icon || '❗', x, y + 1);
    // Viertel-Notruf: kleines Abzeichen
    if (TYPES[inc.type] && TYPES[inc.type].d != null) { ctx.font = '10px sans-serif'; ctx.fillText(DISTRICTS[TYPES[inc.type].d].icon || '⭐', x + r - 2, y - r + 3); }
    // Spezialist unterwegs/im Einsatz: Stern
    if (inc.hero >= 0 && isSpecial(inc.hero, inc.type) && skillLvl(inc.hero) > 0) { ctx.font = '10px sans-serif'; ctx.fillText('🎓', x - r + 2, y - r + 3); }
    bubbles.push({x, y, r: r + 8, inc, busy: inc.hero >= 0});
  });
  // Anfeuern: Effekte
  for (let k = CHEER_FX.length - 1; k >= 0; k--) {
    const f = CHEER_FX[k]; f.t -= dt;
    if (f.t <= 0 || f.inc._sx == null) { CHEER_FX.splice(k, 1); continue; }
    const a = f.t / 0.6, x = f.inc._sx, y = f.inc._sy;
    ctx.globalAlpha = a; ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 20 + (1 - a) * 18, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '900 12px -apple-system,system-ui,sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ty = y - 30 - (1 - a) * 22; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(20,24,60,.85)'; ctx.lineJoin = 'round';
    ctx.strokeText('💪 schneller!', x + f.ox, ty); ctx.fillText('💪 schneller!', x + f.ox, ty); ctx.globalAlpha = 1;
  }
  // Hinweis: Anfeuern (einmalig, solange noch nie angefeuert)
  if (S.tut >= 2 && !(S.stats.cheers > 0) && S.solved >= 2 && S.solved < 40) {
    const b = bubbles.find(b => b.busy && b.inc.hero >= 0 && rt[b.inc.hero].st === 'work');
    if (b) { ctx.font = '22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('👆', b.x + 12, b.y + 30 + Math.sin(time * 7) * 4);
      label(clamp(b.x, 90, W - 90), Math.max(safeArea().top + 14, b.y - 36), 'Tippen = anfeuern! 💪', '#d4a017'); }
  }
  // Tutorial-Hinweis
  if (S.tut === 0 && incidents.length) {
    const b = bubbles.find(b => !b.busy);
    if (b) { ctx.font = '26px sans-serif'; ctx.fillText('👆', b.x + 10, b.y + 32 + Math.sin(time * 6) * 4);
      label(clamp(b.x, 90, W - 90), Math.max(safeArea().top + 14, b.y - 34), 'Tippe auf den Notruf!', '#7c5cff'); }
  }
  // Erster Großeinsatz: Hinweis
  const firstBig = S.stats.big === 0 && incidents.find(i => i.big && i.team.length < i.need && i._sx != null);
  if (firstBig && firstBig._sx != null) {
    ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('👆', firstBig._sx + 14, firstBig._sy + 44 + Math.sin(time * 6) * 4);
    label(clamp(firstBig._sx, 125, W - 125), Math.max(safeArea().top + 14, firstBig._sy - 58), `Mehrmals tippen: ${firstBig.need} Helden nötig!`, '#e0762f');
  }
}
// Großeinsatz: große goldene Blase, Teamanzeige „1/3 🦸“, Name
function drawBigIncident(ctx, inc, t, p, g) {
  const B = BIG[inc.bi], open = inc.team.length < inc.need, full = !open;
  const s = toScreen(p.x, p.y - (t.h || 20) - 18);
  const bob = open ? Math.sin(time * 4 + inc.gx) * 3 : 0, r = 23;
  const cp = clampBubble(s.x, s.y - r + bob, r + 20), x = cp.x, y = cp.y;
  inc._sx = x; inc._sy = y;
  // pulsierende Warnzone am Boden
  const pu = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.fillStyle = `rgba(255,120,40,${0.18 + 0.15 * pu})`; ctx.beginPath(); ctx.ellipse(g.x, g.y, (38 + 6 * pu) * zoom, (19 + 3 * pu) * zoom, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,90,40,.7)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.ellipse(g.x, g.y, 44 * zoom, 22 * zoom, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  // Glühen
  const gl = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.9);
  gl.addColorStop(0, 'rgba(255,190,60,.55)'); gl.addColorStop(1, 'rgba(255,190,60,0)');
  ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, Math.PI * 2); ctx.fill();
  // Blase
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x, y + 2.5, r + 1.5, 0, Math.PI * 2); ctx.fill();
  const bg = ctx.createLinearGradient(x, y - r, x, y + r);
  const warn = open && inc.life < 15 && Math.sin(time * 12) > 0;
  bg.addColorStop(0, warn ? '#ffd0d4' : '#fff6d8'); bg.addColorStop(1, warn ? '#ff9aa6' : '#ffd36b');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 7, y + r - 3); ctx.lineTo(x, y + r + 9); ctx.lineTo(x + 7, y + r - 3); ctx.fill();
  ctx.strokeStyle = '#b8560f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // Ring: Zeit (offen) bzw. Fortschritt (Team komplett)
  const frac = full ? inc.prog : inc.life / inc.maxLife;
  ctx.strokeStyle = full ? '#2bd18f' : (inc.life < 15 ? '#ff5d6c' : '#ff7a1a'); ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, frac)); ctx.stroke();
  ctx.font = '24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(B.icon, x, y + 1);
  // Team-Anzeige: Punkte für jeden Platz + „1/3 🦸“
  const ty = y + r + 16, txt = `${inc.team.length}/${inc.need} 🦸`;
  ctx.font = '900 12px -apple-system,system-ui,sans-serif';
  const w = ctx.measureText(txt).width + 18;
  ctx.fillStyle = full ? 'rgba(21,154,102,.95)' : 'rgba(176,58,20,.95)'; rrect(ctx, x - w / 2, ty - 10, w, 20, 10); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(txt, x, ty + 1);
  for (let k = 0; k < inc.need; k++) {
    const hx = x - (inc.need - 1) * 9 + k * 18, hy = y - r - 9, hi = inc.team[k];
    ctx.fillStyle = hi != null ? HEROES[hi].c1 : 'rgba(255,255,255,.35)';
    ctx.strokeStyle = hi != null ? '#fff' : 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // Name (beim Zoomen nah oder solange offen)
  const hint = S.stats.big === 0;
  if (open && !hint) {
    ctx.font = '800 10px -apple-system,system-ui,sans-serif';
    const nm = 'GROSSEINSATZ · ' + B.name, nw = ctx.measureText(nm).width + 14;
    ctx.fillStyle = 'rgba(12,17,40,.82)'; rrect(ctx, x - nw / 2, y - r - 32, nw, 15, 7.5); ctx.fill();
    ctx.fillStyle = '#ffcf4a'; ctx.fillText(nm, x, y - r - 24);
  }
  bubbles.push({x, y, r: r + 12, inc, busy: !open});
}
