'use strict';
/* core.js – Ereignisbus & Hilfsfunktionen. Alle Module hängen sich hier ein. */
const Game = {
  _h: {},
  on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); },
  tapHandlers: [], // Funktionen (x, y) => true, wenn der Tipp verbraucht wurde
  emit(ev, data) { (this._h[ev] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(ev, e); } }); },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = id => document.getElementById(id);
// ==== Zahlen
const UNITS = ['', 'Tsd', 'Mio', 'Mrd', 'Bio', 'Brd', 'Trio'];
function fmt(n) {
  if (n < 1000) return Math.floor(n).toLocaleString('de-DE');
  if (n < 1e5) return Math.floor(n).toLocaleString('de-DE');
  const e = Math.min(Math.floor(Math.log10(n) / 3), UNITS.length - 1), v = n / Math.pow(10, 3 * e);
  return v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0).replace('.', ',') + ' ' + UNITS[e];
}
function fmtS(s) { return s < 10 ? s.toFixed(1).replace('.', ',') + ' s' : Math.round(s) + ' s'; }

