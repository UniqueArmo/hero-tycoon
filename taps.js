'use strict';
/* taps.js – zuverlässige Knöpfe auf dem Handy (Koordinator).
   Problem: iOS verwirft den "click", wenn der Finger beim Tippen minimal rutscht oder knapp neben dem Knopf landet.
   Lösung: Knöpfe der festen Leisten lösen schon beim Loslassen (pointerup) aus, mit Toleranz; der native Klick danach wird ignoriert. */
(function () {
  const SEL = '#tools button, #dock button, #panel header button, .q-btn';
  const PAD = 10, MOVE = 28;
  let st = null, swallowUntil = 0, synth = false;
  function findBtn(x, y, target) {
    const direct = target && target.closest && target.closest(SEL);
    if (direct) return direct;
    let best = null, bd = 1e9; // knapp daneben getippt → nächster Knopf innerhalb der Toleranz
    document.querySelectorAll(SEL).forEach(b => {
      const r = b.getBoundingClientRect(); if (!r.width) return;
      const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy);
      if (d <= PAD && d < bd) { bd = d; best = b; }
    });
    return best;
  }
  function blocked() { // ein Fenster liegt darüber
    return ['modal', 'start'].some(id => { const e = document.getElementById(id); return e && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none' && getComputedStyle(e).pointerEvents !== 'none' && e.getBoundingClientRect().height > 0; })
      || [...document.querySelectorAll('.q-win, #iosGuide, .gcard')].some(e => !e.classList.contains('q-hidden') && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0)
      || !!document.querySelector('.mg-root:not(.mg-hidden)');
  }
  document.addEventListener('pointerdown', e => {
    st = null;
    if (!e.isPrimary || blocked()) return;
    const b = findBtn(e.clientX, e.clientY, e.target);
    if (!b) return;
    st = {b, x: e.clientX, y: e.clientY, id: e.pointerId};
    if (!(e.target.closest && e.target.closest(SEL))) { e.stopPropagation(); e.preventDefault(); } // Tipp knapp daneben nicht an die Karte geben
  }, true);
  document.addEventListener('pointerup', e => {
    const s = st; st = null;
    if (!s || e.pointerId !== s.id) return;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE) return;
    if (!document.body.contains(s.b)) return;
    swallowUntil = performance.now() + 450;
    synth = true; try { s.b.click(); } finally { synth = false; }
    if (!(e.target.closest && e.target.closest(SEL))) e.stopPropagation();
  }, true);
  document.addEventListener('pointercancel', () => { st = null; }, true);
  document.addEventListener('click', e => { // nativen Doppel-Klick schlucken
    if (synth) return;
    if (performance.now() < swallowUntil) { swallowUntil = 0; e.stopPropagation(); e.preventDefault(); } // auch wenn inzwischen ein Fenster darüber liegt
  }, true);
})();
