'use strict';
/* incidents.js – Notruf-Blasen auf dem Bildschirm (Gameplay-Agent) */
function rrect(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
function drawIncidents(ctx, dt) {
  incidents.forEach(inc => {
    const t = tiles[inc.gy][inc.gx], p = iso(inc.gx + 0.5, inc.gy + 0.5);
    const g = toScreen(p.x, p.y);
    if (inc.big) { drawBigIncident(ctx, inc, t, p, g); return; }
    const s = toScreen(p.x, p.y - (t.h || 20) - 14);
    const bob = inc.hero < 0 ? Math.sin(time * 5 + inc.gx) * 3 : 0, r = 17;
    const x = s.x, y = s.y - r + bob;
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
    ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(TYPES[inc.type].icon, x, y + 1);
    if (inc.hero < 0) bubbles.push({x, y, r: r + 8, inc});
  });
  // Tutorial-Hinweis
  if (S.tut === 0 && incidents.length) {
    const b = bubbles[0];
    if (b) { ctx.font = '26px sans-serif'; ctx.fillText('👆', b.x + 10, b.y + 32 + Math.sin(time * 6) * 4);
      label(b.x, b.y - 34, 'Tippe auf den Notruf!', '#7c5cff'); }
  }
  // Erster Großeinsatz: Hinweis
  const firstBig = S.stats.big === 0 && incidents.find(i => i.big && i.team.length < i.need);
  if (firstBig && firstBig._sx != null) {
    ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('👆', firstBig._sx + 14, firstBig._sy + 44 + Math.sin(time * 6) * 4);
    label(clamp(firstBig._sx, 125, W - 125), Math.max(70, firstBig._sy - 58), `Mehrmals tippen: ${firstBig.need} Helden nötig!`, '#e0762f');
  }
}
// Großeinsatz: große goldene Blase, Teamanzeige „1/3 🦸“, Name
function drawBigIncident(ctx, inc, t, p, g) {
  const B = BIG[inc.bi], open = inc.team.length < inc.need, full = !open;
  const s = toScreen(p.x, p.y - (t.h || 20) - 18);
  const bob = open ? Math.sin(time * 4 + inc.gx) * 3 : 0, r = 23;
  const x = s.x, y = s.y - r + bob;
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
  if (open) bubbles.push({x, y, r: r + 12, inc});
}
