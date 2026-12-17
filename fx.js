'use strict';
/* fx.js – Helden-Figuren, Effekte, Partikel, Punktzahlen (Helden-&-Effekte-Agent) */
const pops = [], parts = [];
function burstAt(x, y, c, n) {
  for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 90;
    parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 50, t: 0.6 + Math.random() * 0.4, c}); }
}
const FX = {
  // Weltkoordinaten (Kamera-Transform aktiv)
  drawWorld(ctx, dt) {
    for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.t -= dt; if (p.t <= 0) { parts.splice(k, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  },
  // Bildschirmkoordinaten
  drawScreen(ctx, dt) {
    ctx.font = '900 15px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center';
    for (let k = pops.length - 1; k >= 0; k--) { const p = pops[k]; p.t -= dt; if (p.t <= 0) { pops.splice(k, 1); continue; }
      p.wy -= 30 * dt; const s = toScreen(p.wx, p.wy); ctx.globalAlpha = Math.min(1, p.t * 1.5);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.strokeText(p.text, s.x, s.y); ctx.fillStyle = '#ffd23f'; ctx.fillText(p.text, s.x, s.y); }
    ctx.globalAlpha = 1;
  },
  drawHero(ctx, x, y, i, h) { heroSprite(x, y, i, h); },
  // Effekt am Einsatzort (Weltkoordinaten), z. B. Flammen, Rauch, Wasser
  drawIncidentWorld(ctx, inc, dt) {},
};
Game.on('solved', ({inc, hero, value}) => {
  const p = iso(inc.gx + 0.5, inc.gy + 0.5);
  pops.push({wx: p.x, wy: p.y - 40, text: '+' + fmt(value) + ' ⭐', t: 1.3});
  burstAt(p.x, p.y - 30, HEROES[hero].c1, 14);
});
Game.on('buy', e => {
  if (e.kind === 'room') { const slot = HQ_SLOTS[ROOMS.indexOf(e.room)], p = iso(C + slot[0] + 0.5, C + slot[1] + 0.5); burstAt(p.x, p.y - 20, e.room.color, 26); }
  if (e.kind === 'recruit') { const p = iso(HQ_POS.x, HQ_POS.y); burstAt(p.x, p.y - 60, HEROES[e.hero].c1, 30); }
});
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

