'use strict';
/* incidents.js – Notruf-Blasen auf dem Bildschirm (Gameplay-Agent) */
function drawIncidents(ctx, dt) {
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
}
