'use strict';
/* arcade.js – bindet die Spielhalle (minigames.js) ins Spiel ein: Knopf 🎮 oben rechts, Belohnung in ⭐.
   Eigene Daten nur in localStorage 'ht_arcade' (berührt den Spielstand nicht, außer ⭐ gutzuschreiben). */
(function () {
  const KEY = 'ht_arcade', COOLDOWN = 3 * 60 * 1000, STAR_F = [0, 1, 2, 4];
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const store = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} };

  // Einkommen des Spielers: ⭐ aus gelösten Notrufen der letzten 3 Minuten (ohne Mini-Spiele, Aufträge, Erfolge)
  const WIN = 3 * 60 * 1000, t0 = Date.now(), hist = [];
  if (typeof Game !== 'undefined') Game.on('solved', e => { if (e && e.value > 0) hist.push([Date.now(), e.value]); });
  function incomePerMin() {
    const now = Date.now();
    while (hist.length && now - hist[0][0] > WIN) hist.shift();
    const sum = hist.reduce((a, h) => a + h[1], 0);
    const mins = Math.max(1, Math.min(WIN, now - t0) / 60000); // am Anfang nicht hochrechnen
    return sum / mins;
  }
  // 3 Sterne = etwa 1 Minute Einkommen, 2 Sterne = 30 s, 1 Stern = 15 s
  function base() { return Math.max(4, incomePerMin() * 0.25); }
  function ready(kind) { const t = load()[kind] || 0; return Date.now() - t >= COOLDOWN; }
  function info(kind) {
    const full = Math.round(base() * 4);
    if (ready(kind)) return `Bis zu +${fmt(full)} ⭐`;
    const s = Math.ceil((COOLDOWN - (Date.now() - (load()[kind] || 0))) / 1000);
    return `Volle Belohnung in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function reward(r) {
    if (!r || r.aborted || !r.stars) return 0;
    let v = base() * STAR_F[r.stars];
    if (!ready(r.kind)) v *= 0.2;
    else { const o = load(); o[r.kind] = Date.now(); store(o); }
    v = Math.max(1, Math.round(v));
    S.pts += v; S.total += v; if (typeof S.eraTotal === 'number') S.eraTotal += v;
    try { save(); updateUI(true); } catch (e) {}
    return fmt(v) + ' ⭐';
  }
  function open() {
    try { closePanel && closePanel(); } catch (e) {}
    MiniGames.openHub({info, reward});
  }
  function addButton() {
    const tools = document.getElementById('tools');
    if (!tools || document.getElementById('btnArcade')) return;
    const b = document.createElement('button');
    b.id = 'btnArcade'; b.setAttribute('aria-label', 'Spielhalle'); b.innerHTML = '<span>🎮</span>';
    b.onclick = open;
    tools.insertBefore(b, document.getElementById('btnSettings') || null);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  window.Arcade = {open};
})();
