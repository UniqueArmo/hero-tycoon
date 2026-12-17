/* Hero Tycoon – Heldenzentrale
   Idle-Tycoon im Querformat. Alle Helden und Schurken sind eigene Figuren. */
'use strict';

// ---------------------------------------------------------------- Daten
const HEROES = [
  {name:'Volta',      power:'Elektrizität', job:'Stromausfall beheben',    cost:4,           r:1.07, time:1,    rev:1,
   c1:'#ffd23f', c2:'#1fb6c9', skin:'#f1c7a1', hair:'spiky',  hc:'#2b2f6b', mask:'#1a1f4d', emblem:'bolt'},
  {name:'Granit',     power:'Steinhaut',    job:'Einsturz abstützen',      cost:60,          r:1.15, time:3,    rev:60,
   c1:'#a3a7b8', c2:'#e0762f', skin:'#8d6e63', hair:'helmet', hc:'#6b6f80', mask:null,      emblem:'mountain'},
  {name:'Aqualis',    power:'Wasser',       job:'Hafenbrand löschen',      cost:720,         r:1.14, time:6,    rev:540,
   c1:'#2f8cff', c2:'#3de0d0', skin:'#e7b993', hair:'long',   hc:'#0f3b7a', mask:'#0b2d63', emblem:'wave'},
  {name:'Pyra',       power:'Feuer',        job:'Eisregen schmelzen',      cost:8640,        r:1.13, time:12,   rev:4320,
   c1:'#ff5a36', c2:'#ffb02e', skin:'#f0c09b', hair:'flame',  hc:'#ff7a1a', mask:'#5a1206', emblem:'flame'},
  {name:'Echo',       power:'Schall',       job:'Geiselnahme auflösen',    cost:103680,      r:1.12, time:24,   rev:51840,
   c1:'#9b5cff', c2:'#ff6bd6', skin:'#c98e6a', hair:'bob',    hc:'#1c0f33', mask:'#ff6bd6', emblem:'rings'},
  {name:'Frostwacht', power:'Eis',          job:'Vulkanlava stoppen',      cost:1244160,     r:1.11, time:60,   rev:622080,
   c1:'#9fe6ff', c2:'#3a7bd5', skin:'#f3d4c2', hair:'short',  hc:'#e8f6ff', mask:'#3a7bd5', emblem:'snow'},
  {name:'Tempus',     power:'Zeit',         job:'Zugunglück zurückspulen', cost:14929920,    r:1.10, time:150,  rev:7464960,
   c1:'#2ecc71', c2:'#d4af37', skin:'#b07a55', hair:'short',  hc:'#2b1b0f', mask:'#145a32', emblem:'hourglass'},
  {name:'Nova',       power:'Licht',        job:'Finsternis erhellen',     cost:179159040,   r:1.09, time:400,  rev:89579520,
   c1:'#fff1b8', c2:'#ffb703', skin:'#f6d2b8', hair:'long',   hc:'#ffe680', mask:null,      emblem:'star'},
  {name:'Nebula',     power:'Kosmos',       job:'Meteor umlenken',         cost:2149908480,  r:1.08, time:1200, rev:1074954240,
   c1:'#ff5fa2', c2:'#6a3df0', skin:'#9c6b4e', hair:'bun',    hc:'#ff9ad5', mask:'#2a0f4f', emblem:'spiral'},
  {name:'Omen',       power:'Schatten',     job:'Dimensionsriss schließen',cost:25798901760, r:1.07, time:3600, rev:29668737024,
   c1:'#3d3d5c', c2:'#00e5a8', skin:'#d9b8a0', hair:'hood',   hc:'#1b1b2f', mask:'#0a0a14', emblem:'moon'},
];
const MANAGER_COST = [1e3, 1.5e4, 1e5, 5e5, 1.2e6, 1e7, 1.11e8, 5.55e8, 1e10, 1e11];
const MILESTONES   = [10, 25, 50, 100, 150, 200, 300, 400, 500];

const HQ = [
  {name:'Garage',          cost:0},
  {name:'Wache',           cost:2.5e3},
  {name:'Hochhaus',        cost:1e5},
  {name:'Heldenturm',      cost:5e6},
  {name:'Zitadelle',       cost:5e8},
  {name:'Wolkenfestung',   cost:1e11},
  {name:'Orbitalstation',  cost:5e13},
];
const AREAS = [
  {name:'Altstadt',   cost:0,    sky:['#151c45','#4b3474','#e9846a'], far:'#2a2c5e', near:'#1a1d44', win:'#ffd27a', ground:'#14173a'},
  {name:'Hafen',      cost:2e6,  sky:['#0d2747','#2c6a92','#a6dbe6'], far:'#2a4d6e', near:'#173450', win:'#fff0b0', ground:'#102538'},
  {name:'Wüstenstadt',cost:5e9,  sky:['#36203f','#c3613a','#ffc76b'], far:'#8a5a3e', near:'#5c3727', win:'#ffe1a0', ground:'#a8703f'},
  {name:'Ozeanbasis', cost:1e13, sky:['#022336','#0a5d72','#3cb8bb'], far:'#0f4a5c', near:'#083244', win:'#9ff7ff', ground:'#04304a'},
  {name:'Mondbasis',  cost:5e16, sky:['#020312','#0c0f30','#2b1a55'], far:'#2c2f4a', near:'#1d2036', win:'#8fe3ff', ground:'#3a3e57'},
];
const VILLAINS = [
  {name:'Dr. Rost',     c:'#c46a2b', kind:'robot'},
  {name:'Die Ranke',    c:'#3fae5a', kind:'plant'},
  {name:'Kobaltkaiser', c:'#3b5bdb', kind:'crown'},
  {name:'Glitch',       c:'#ff3cac', kind:'pixel'},
  {name:'Krakon',       c:'#7b2cbf', kind:'squid'},
];
const BUY_MODES = [1, 10, 100, 'Max'];
const SAVE_KEY = 'herotycoon_v1';
const OFFLINE_CAP = 8 * 3600;

// ---------------------------------------------------------------- Zustand
function freshState(keep) {
  return {
    money: 0, era: 0, total: keep ? keep.total : 0,
    stars: keep ? keep.stars : 0, starsEarned: keep ? keep.starsEarned : 0,
    eras: keep ? keep.eras : 0,
    heroes: HEROES.map((_, i) => ({lvl: i === 0 ? 1 : 0, prog: 0, run: false, mgr: false})),
    hq: 0, area: 0, mode: 0, tut: keep ? 2 : 0,
    threatIn: 90, last: Date.now(),
  };
}
let S = freshState();
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    S = Object.assign(freshState(), d);
    S.heroes = HEROES.map((_, i) => Object.assign({lvl: 0, prog: 0, run: false, mgr: false}, d.heroes && d.heroes[i]));
  } catch (e) { /* Spielstand defekt → neu */ }
}
function save() {
  S.last = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {}
}

// ---------------------------------------------------------------- Rechnen
const msCount = lvl => MILESTONES.filter(m => lvl >= m).length;
const nextMs  = lvl => MILESTONES.find(m => lvl < m);
function areaMult() { return Math.pow(2, S.area); }
function globalMult() { return Math.pow(2, S.hq) * areaMult() * (1 + 0.05 * S.stars); }
function heroTime(i) { return HEROES[i].time / Math.pow(2, msCount(S.heroes[i].lvl)); }
function heroRev(i)  { return HEROES[i].rev * S.heroes[i].lvl * globalMult(); }
function heroIps(i)  { return S.heroes[i].lvl ? heroRev(i) / heroTime(i) : 0; }
function autoIps()   { let s = 0; S.heroes.forEach((h, i) => { if (h.mgr) s += heroIps(i); }); return s; }
function potIps()    { let s = 0; S.heroes.forEach((h, i) => s += heroIps(i)); return s; }
function costFor(i, n) {
  const H = HEROES[i], L = S.heroes[i].lvl;
  return H.cost * Math.pow(H.r, L) * (Math.pow(H.r, n) - 1) / (H.r - 1);
}
function maxAfford(i) {
  const H = HEROES[i], L = S.heroes[i].lvl;
  const n = Math.floor(Math.log(S.money * (H.r - 1) / (H.cost * Math.pow(H.r, L)) + 1) / Math.log(H.r));
  return Math.max(0, n);
}
function buyAmount(i) {
  const m = BUY_MODES[S.mode];
  if (S.heroes[i].lvl === 0) return 1;
  if (m === 'Max') return Math.max(1, maxAfford(i));
  return m;
}
function earn(v) { S.money += v; S.era += v; S.total += v; }
function claimableStars() { return Math.max(0, Math.floor(Math.sqrt(S.total / 1e7)) - S.starsEarned); }

// ---------------------------------------------------------------- Zahlen
const UNITS = ['', 'Tsd', 'Mio', 'Mrd', 'Bio', 'Brd', 'Trio', 'Trd', 'Quad', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function fmt(n) {
  if (!isFinite(n)) return '∞';
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : Math.floor(n).toString();
  let e = Math.floor(Math.log10(n) / 3);
  let v = n / Math.pow(10, 3 * e);
  let u = UNITS[e];
  if (!u) { const k = e - UNITS.length; u = String.fromCharCode(97 + Math.floor(k / 26) % 26) + String.fromCharCode(97 + k % 26); }
  return v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0).replace('.', ',') + ' ' + u;
}
function fmtTime(s) {
  if (s < 1) return '<1 s';
  if (s < 60) return Math.ceil(s) + ' s';
  if (s < 3600) return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  return Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' m';
}

// ---------------------------------------------------------------- Porträts (SVG, selbst gezeichnet)
const EMBLEMS = {
  bolt:     '<path d="M52 76 L44 87 L50 87 L47 95 L57 83 L51 83 L54 76Z" fill="#fff"/>',
  mountain: '<path d="M41 92 L48 80 L51 85 L54 81 L60 92Z" fill="#fff"/>',
  wave:     '<path d="M41 86 q4.5-6 9 0 t9 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
  flame:    '<path d="M50 76 C57 82 57 89 50 93 C43 89 44 83 47.5 80 C47.5 84 49.5 86 50.5 84 C52 82 50.5 79 50 76Z" fill="#fff"/>',
  rings:    '<circle cx="50" cy="85" r="2.2" fill="#fff"/><path d="M45 80 a7 7 0 0 0 0 10 M55 80 a7 7 0 0 1 0 10" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>',
  snow:     '<g stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M50 77v16M43 81l14 8M57 81l-14 8"/></g>',
  hourglass:'<path d="M44 77 H56 L50 85 L56 93 H44 L50 85Z" fill="#fff"/>',
  star:     '<path d="M50 76 L52.6 82 L59 82.4 L54 86.4 L55.6 92.6 L50 89 L44.4 92.6 L46 86.4 L41 82.4 L47.4 82Z" fill="#fff"/>',
  spiral:   '<path d="M50 85 m0 0 a2 2 0 1 1 3 -1 a5 5 0 1 1 -8 -3 a8 8 0 1 1 11 -2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>',
  moon:     '<path d="M53 77 A8.5 8.5 0 1 0 53 93 A6.5 6.5 0 1 1 53 77Z" fill="#fff"/>',
};
function hairSVG(h) {
  const c = h.hc;
  switch (h.hair) {
    case 'spiky': return `<path d="M32 46 C30 30 38 22 50 22 C62 22 70 30 68 46 L65 36 L66 26 L60 32 L58 19 L52 28 L47 16 L44 28 L37 20 L37 32 L31 28Z" fill="${c}"/>`;
    case 'long':  return `<path d="M31 46 C29 26 40 21 50 21 C62 21 71 28 69 46 C70 58 72 66 76 72 L62 70 C66 60 66 50 64 38 C56 36 44 33 38 40 C35 50 35 60 39 70 L24 72 C28 64 31 56 31 46Z" fill="${c}"/>`;
    case 'short': return `<path d="M33 42 C32 27 41 22 50 22 C61 22 69 28 67 42 C63 33 56 30 49 31 C42 31 37 35 33 42Z" fill="${c}"/>`;
    case 'bob':   return `<path d="M31 48 C28 28 40 21 50 21 C61 21 72 28 69 48 L69 58 L62 58 L63 37 C55 33 44 33 37 37 L38 58 L31 58Z" fill="${c}"/>`;
    case 'bun':   return `<circle cx="50" cy="17" r="8" fill="${c}"/><path d="M32 44 C31 28 40 22 50 22 C61 22 69 28 68 44 C63 34 57 31 50 31 C43 31 37 34 32 44Z" fill="${c}"/>`;
    case 'flame': return `<path d="M32 44 C28 30 36 25 38 14 C42 22 44 22 46 10 C50 20 54 18 57 8 C59 20 63 20 66 14 C68 24 72 32 68 44 C62 34 56 31 50 31 C43 31 37 34 32 44Z" fill="${c}"/><path d="M38 36 C40 28 44 28 46 22 C48 28 52 28 55 20 C56 28 60 28 62 36 C57 32 44 31 38 36Z" fill="#ffd166"/>`;
    case 'helmet':return `<path d="M30 50 C28 28 38 19 50 19 C62 19 72 28 70 50 L66 50 L66 44 L34 44 L34 50Z" fill="${c}"/><path d="M36 26 l5 4 M58 24 l4 5 M48 21 l1 5" stroke="rgba(0,0,0,.25)" stroke-width="2"/><rect x="33" y="38" width="34" height="9" rx="4" fill="${h.c2}"/>`;
    case 'hood':  return `<path d="M26 64 C24 34 36 16 50 16 C64 16 76 34 74 64 L66 66 C68 48 64 36 50 34 C36 36 32 48 34 66Z" fill="${c}"/>`;
  }
  return '';
}
function portraitSVG(i, locked) {
  const h = HEROES[i], id = 'p' + i + (locked ? 'l' : '');
  if (locked) {
    return `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#1b2147"/>
      <path d="M14 100 Q18 72 36 68 Q50 74 64 68 Q82 72 86 100Z" fill="#2a3263"/>
      <ellipse cx="50" cy="44" rx="16" ry="19" fill="#2a3263"/>
      <text x="50" y="53" font-size="26" font-weight="900" fill="#4b5594" text-anchor="middle" font-family="sans-serif">?</text></svg>`;
  }
  const eyes = h.mask
    ? `<path d="M32 40 Q50 33 68 40 L67 49 Q58 51 52.5 46 L47.5 46 Q42 51 33 49Z" fill="${h.mask}"/>
       <path d="M38.5 43.5 Q43 40.5 47 43.5 Q43 46 38.5 43.5Z M53 43.5 Q57 40.5 61.5 43.5 Q57 46 53 43.5Z" fill="#fff"/>`
    : `<ellipse cx="43" cy="43" rx="3.2" ry="2.4" fill="#fff"/><ellipse cx="57" cy="43" rx="3.2" ry="2.4" fill="#fff"/>
       <circle cx="43.4" cy="43.3" r="1.6" fill="#22253f"/><circle cx="57.4" cy="43.3" r="1.6" fill="#22253f"/>
       <path d="M39 38.5 q4-2 8 0 M53 38.5 q4-2 8 0" stroke="#3a2a22" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
  const front = (h.hair === 'hood') ? '' : hairSVG(h);
  const back = (h.hair === 'hood') ? hairSVG(h) : '';
  return `<svg viewBox="0 0 100 100">
  <defs>
    <radialGradient id="${id}b" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="${h.c2}" stop-opacity=".95"/><stop offset="1" stop-color="#0d1230"/></radialGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${h.c1}"/><stop offset="1" stop-color="${shade(h.c1, -0.35)}"/></linearGradient>
    <linearGradient id="${id}k" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(h.skin, 0.08)}"/><stop offset="1" stop-color="${shade(h.skin, -0.12)}"/></linearGradient>
  </defs>
  <rect width="100" height="100" fill="url(#${id}b)"/>
  <circle cx="50" cy="46" r="34" fill="${h.c2}" opacity=".18"/>
  <path d="M8 100 Q12 70 30 65 L70 65 Q88 70 92 100Z" fill="${shade(h.c2, -0.3)}"/>
  ${back}
  <path d="M16 100 Q19 75 36 69 Q50 76 64 69 Q81 75 84 100Z" fill="url(#${id}s)"/>
  <path d="M36 69 Q50 76 64 69 L60 74 Q50 80 40 74Z" fill="${h.c2}"/>
  <rect x="43.5" y="56" width="13" height="14" rx="4" fill="${shade(h.skin, -0.18)}"/>
  <ellipse cx="33.5" cy="46" rx="3" ry="4.5" fill="${shade(h.skin, -0.08)}"/><ellipse cx="66.5" cy="46" rx="3" ry="4.5" fill="${shade(h.skin, -0.08)}"/>
  <ellipse cx="50" cy="44" rx="16.5" ry="19.5" fill="url(#${id}k)"/>
  ${eyes}
  <path d="M46 55.5 Q50 58.5 54 55.5" stroke="${shade(h.skin, -0.45)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  ${front}
  <circle cx="50" cy="85" r="10.5" fill="${shade(h.c1, -0.45)}" stroke="${h.c2}" stroke-width="1.6"/>
  ${EMBLEMS[h.emblem]}
</svg>`;
}
function villainSVG(v) {
  const extra = {
    robot: `<rect x="47" y="8" width="6" height="12" fill="#888"/><circle cx="50" cy="8" r="4" fill="#ff4d4d"/><rect x="30" y="58" width="40" height="6" rx="2" fill="rgba(0,0,0,.35)"/>`,
    plant: `<path d="M30 28 C20 10 40 8 42 24Z M70 28 C80 10 60 8 58 24Z" fill="#2c7f40"/>`,
    crown: `<path d="M30 26 L34 10 L42 20 L50 6 L58 20 L66 10 L70 26Z" fill="#ffd23f"/>`,
    pixel: `<rect x="22" y="30" width="8" height="8" fill="#43e0ff"/><rect x="70" y="50" width="8" height="8" fill="#43e0ff"/><rect x="64" y="20" width="6" height="6" fill="#fff"/>`,
    squid: `<path d="M30 68 q-6 14 -14 16 M40 72 q-2 14 -8 20 M60 72 q2 14 8 20 M70 68 q6 14 14 16" stroke="${v.c}" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  }[v.kind];
  return `<svg viewBox="0 0 100 100">${extra}
  <circle cx="50" cy="48" r="26" fill="${v.c}"/>
  <path d="M34 40 L46 46 L34 48Z M66 40 L54 46 L66 48Z" fill="#fff"/>
  <path d="M38 62 Q50 54 62 62" stroke="#1a0a12" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
}
function shade(hex, p) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const t = p < 0 ? 0 : 255, a = Math.abs(p);
  r = Math.round((t - r) * a + r); g = Math.round((t - g) * a + g); b = Math.round((t - b) * a + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// ---------------------------------------------------------------- UI
const $ = id => document.getElementById(id);
let tab = 'heroes', refs = [];

function setTab(t) {
  tab = t;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $('panelTitle').textContent = {heroes:'Helden', managers:'Einsatzleiter', hq:'Zentrale & Gebiete', era:'Neue Ära'}[t];
  $('buyMode').classList.toggle('hidden', t !== 'heroes');
  render();
}
function visibleHeroes() {
  // alle gekauften + der nächste freischaltbare + ein „?"-Teaser
  const out = [];
  let locked = 0;
  for (let i = 0; i < HEROES.length; i++) {
    if (S.heroes[i].lvl > 0) out.push(i);
    else if (locked < 2) { out.push(i); locked++; }
  }
  return out;
}

function render() {
  const list = $('list');
  list.innerHTML = '';
  refs = [];
  if (tab === 'heroes') renderHeroes(list);
  else if (tab === 'managers') renderManagers(list);
  else if (tab === 'hq') renderHQ(list);
  else renderEra(list);
  updateUI(true);
}

function renderHeroes(list) {
  let shownLocked = 0;
  visibleHeroes().forEach(i => {
    const H = HEROES[i], st = S.heroes[i];
    const row = document.createElement('div');
    row.className = 'row';
    if (st.lvl === 0) {
      shownLocked++;
      const teaser = shownLocked === 2;
      row.classList.add('locked');
      row.innerHTML = `<div class="portrait">${portraitSVG(i, true)}</div>
        <div class="mid"><div class="name">${teaser ? '???' : H.name}<small>${teaser ? 'Noch geheim' : H.power}</small></div>
        <div class="meta"><span>${teaser ? 'Schalte zuerst den vorherigen Helden frei' : 'Einsatz: ' + H.job}</span></div></div>
        ${teaser ? '' : '<button class="buy"><small>Rekrutieren</small><b></b></button>'}`;
      const btn = row.querySelector('.buy');
      if (btn) btn.onclick = () => buyHero(i);
      refs.push({i, locked: true, teaser, btn, cost: btn && btn.querySelector('b')});
    } else {
      row.innerHTML = `<div class="portrait">${portraitSVG(i)}<div class="lvl">Lv <span></span></div></div>
        <div class="mid">
          <div class="name">${H.name}<small>${H.job}</small></div>
          <div class="pbar"><i style="background:linear-gradient(90deg,${H.c2},${H.c1})"></i><b></b></div>
          <div class="meta"><span class="t"></span><span class="m"></span></div>
          <div class="ms"><i></i></div>
        </div>
        <button class="buy"><small></small><b></b></button>`;
      const p = row.querySelector('.portrait');
      const go = () => { startHero(i); p.classList.add('bump'); setTimeout(() => p.classList.remove('bump'), 90); };
      p.onclick = go;
      row.querySelector('.mid').onclick = go;
      const btn = row.querySelector('.buy');
      btn.onclick = () => buyHero(i);
      refs.push({i, row, btn, portrait: p,
        lvl: row.querySelector('.lvl span'), bar: row.querySelector('.pbar'), fill: row.querySelector('.pbar i'),
        val: row.querySelector('.pbar b'), t: row.querySelector('.t'), m: row.querySelector('.m'),
        ms: row.querySelector('.ms i'), qty: btn.querySelector('small'), cost: btn.querySelector('b')});
      if (i === 0 && S.tut === 0) {
        const f = document.createElement('div'); f.className = 'tapme'; f.textContent = '👆'; row.appendChild(f);
      }
    }
    list.appendChild(row);
  });
}

function renderManagers(list) {
  const info = document.createElement('div');
  info.className = 'info';
  info.textContent = 'Ein Einsatzleiter schickt seinen Helden automatisch los – auch wenn du offline bist.';
  list.appendChild(info);
  HEROES.forEach((H, i) => {
    if (S.heroes[i].lvl === 0 && !(i > 0 && S.heroes[i - 1].lvl > 0)) return;
    const row = document.createElement('div');
    row.className = 'row' + (S.heroes[i].lvl ? '' : ' locked');
    row.innerHTML = `<div class="portrait">${portraitSVG(i, !S.heroes[i].lvl)}</div>
      <div class="mid"><div class="name">Leiter für ${S.heroes[i].lvl ? H.name : '???'}</div>
      <div class="meta"><span>${S.heroes[i].lvl ? 'Startet ' + H.name + ' automatisch' : 'Held zuerst rekrutieren'}</span></div></div>
      <button class="buy"><small>Einstellen</small><b>${fmt(MANAGER_COST[i])}</b></button>`;
    const btn = row.querySelector('.buy');
    btn.onclick = () => buyManager(i);
    refs.push({i, kind: 'mgr', btn});
    list.appendChild(row);
  });
}

function renderHQ(list) {
  const sec = (t) => { const d = document.createElement('div'); d.className = 'section'; d.textContent = t; list.appendChild(d); };
  sec('Zentrale');
  const cur = document.createElement('div');
  cur.className = 'info';
  cur.innerHTML = `Aktuell: <b style="color:#fff">${HQ[S.hq].name}</b> (Stufe ${S.hq + 1}/${HQ.length}) · Bonus ×${fmt(Math.pow(2, S.hq))}`;
  list.appendChild(cur);
  if (S.hq < HQ.length - 1) {
    const n = HQ[S.hq + 1];
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="portrait" style="background:#2a3263;display:flex;align-items:center;justify-content:center;font-size:28px">🏗️</div>
      <div class="mid"><div class="name">Ausbau: ${n.name}</div><div class="meta"><span>Alle Einnahmen ×2 · Zentrale wächst</span></div></div>
      <button class="buy"><small>Ausbauen</small><b>${fmt(n.cost)}</b></button>`;
    const btn = row.querySelector('.buy');
    btn.onclick = buyHQ;
    refs.push({kind: 'hq', btn, cost: n.cost});
    list.appendChild(row);
  }
  sec('Gebiete');
  AREAS.forEach((A, i) => {
    const row = document.createElement('div');
    row.className = 'row' + (i > S.area ? ' locked' : '');
    const owned = i <= S.area;
    row.innerHTML = `<div class="portrait" style="background:linear-gradient(${A.sky[0]},${A.sky[1]},${A.sky[2]})"></div>
      <div class="mid"><div class="name">${A.name}</div><div class="meta"><span>${i === 0 ? 'Startgebiet' : 'Alle Einnahmen ×2 · neue Kulisse'}</span></div></div>
      <button class="buy ${owned ? 'done' : ''}"><small>${owned ? 'Erobert' : 'Expandieren'}</small><b>${owned ? '✓' : fmt(A.cost)}</b></button>`;
    const btn = row.querySelector('.buy');
    if (!owned && i === S.area + 1) { btn.onclick = buyArea; refs.push({kind: 'area', btn, cost: A.cost}); }
    else if (!owned) { btn.classList.add('off'); btn.querySelector('small').textContent = 'Gesperrt'; }
    list.appendChild(row);
  });
}

function renderEra(list) {
  const c = claimableStars();
  list.innerHTML = `
    <div class="info">Starte eine neue Ära: Helden, Zentrale und Gebiete werden zurückgesetzt.
      Dafür bekommst du <b style="color:#fff">Legenden-Sterne ⭐</b> – jeder Stern gibt <b style="color:#fff">+5 % Einnahmen für immer</b>.</div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:4px">
      <div class="meta"><span>Sterne jetzt</span><span>⭐ ${fmt(S.stars)} (+${fmt(S.stars * 5)} %)</span></div>
      <div class="meta"><span>Einnahmen gesamt</span><span>💰 ${fmt(S.total)}</span></div>
      <div class="meta"><span>Einnahmen diese Ära</span><span>💰 ${fmt(S.era)}</span></div>
      <div class="meta"><span>Abgeschlossene Ären</span><span>${S.eras}</span></div>
    </div>
    <div class="info" style="text-align:center">Beim Neustart bekommst du<br><span class="big">+${fmt(c)} ⭐</span></div>
    <button class="wide ${c > 0 ? '' : 'off'}" id="eraBtn">${c > 0 ? 'Neue Ära starten' : 'Noch keine Sterne – verdiene mehr!'}</button>
    <div class="info" style="text-align:center;font-size:10px">Nächster Stern bei ${fmt(Math.pow(S.starsEarned + c + 1, 2) * 1e7)} Gesamteinnahmen</div>`;
  $('eraBtn').onclick = () => {
    if (claimableStars() <= 0) return;
    modal(`<h3>Neue Ära starten?</h3><p>Du bekommst <b>+${fmt(claimableStars())} ⭐</b>. Helden, Leiter, Zentrale und Gebiete werden zurückgesetzt.</p>
      <div class="btnrow"><button id="mNo">Abbrechen</button><button class="primary" id="mYes">Los geht's!</button></div>`);
    $('mNo').onclick = closeModal;
    $('mYes').onclick = () => { prestige(); closeModal(); };
  };
}

let lastUi = 0;
function updateUI(force) {
  const now = performance.now();
  // Fortschrittsbalken jedes Frame
  refs.forEach(r => {
    if (r.locked || r.kind || !r.fill) return;
    const st = S.heroes[r.i], t = heroTime(r.i), fast = t < 0.2 && (st.mgr || st.run);
    r.bar.classList.toggle('fast', fast);
    if (!fast) r.fill.style.transform = `scaleX(${st.run || st.mgr ? Math.min(1, st.prog) : 0})`;
  });
  if (!force && now - lastUi < 100) return;
  lastUi = now;
  $('money').textContent = fmt(S.money);
  $('ips').textContent = fmt(autoIps());
  $('stars').textContent = fmt(S.stars);
  $('areaName').textContent = AREAS[S.area].name + ' · ' + HQ[S.hq].name;

  refs.forEach(r => {
    if (r.kind === 'mgr') {
      const st = S.heroes[r.i];
      if (st.mgr) { r.btn.className = 'buy done'; r.btn.innerHTML = '<small>Im Dienst</small><b>✓</b>'; }
      else r.btn.classList.toggle('off', !st.lvl || S.money < MANAGER_COST[r.i]);
      return;
    }
    if (r.kind === 'hq' || r.kind === 'area') { r.btn.classList.toggle('off', S.money < r.cost); return; }
    if (r.teaser) return;
    const i = r.i, st = S.heroes[i];
    const n = buyAmount(i), c = costFor(i, n);
    r.btn.classList.toggle('off', S.money < c);
    r.cost.textContent = fmt(c);
    if (r.locked) return;
    r.qty.textContent = 'Kaufen ×' + n;
    r.lvl.textContent = st.lvl;
    r.val.textContent = '+' + fmt(heroRev(i));
    const t = heroTime(i);
    if (t < 0.2 && (st.mgr || st.run)) r.t.textContent = fmt(heroIps(i)) + '/Sek.';
    else if (st.run || st.mgr) r.t.textContent = '⏱ ' + fmtTime((1 - st.prog) * t);
    else r.t.textContent = st.mgr ? '' : '👆 Tippen für Einsatz';
    const nm = nextMs(st.lvl), prev = MILESTONES[MILESTONES.indexOf(nm) - 1] || 0;
    r.m.textContent = nm ? `Lv ${nm}: 2× Tempo` : 'Alle Meilensteine!';
    r.ms.style.width = nm ? ((st.lvl - prev) / (nm - prev) * 100) + '%' : '100%';
  });

  // Hinweis-Punkte auf Tabs
  const mgrAff = HEROES.some((_, i) => S.heroes[i].lvl && !S.heroes[i].mgr && S.money >= MANAGER_COST[i]);
  const hqAff = (S.hq < HQ.length - 1 && S.money >= HQ[S.hq + 1].cost) || (S.area < AREAS.length - 1 && S.money >= AREAS[S.area + 1].cost);
  dot('managers', mgrAff); dot('hq', hqAff); dot('era', claimableStars() >= Math.max(1, S.stars));
}
function dot(t, on) {
  const b = document.querySelector(`#tabs button[data-tab="${t}"]`);
  let d = b.querySelector('.dot');
  if (on && !d) { d = document.createElement('i'); d.className = 'dot'; b.appendChild(d); }
  if (!on && d) d.remove();
}

let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); toastT = 2.6; }
function modal(html) { $('modalCard').innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); }

// ---------------------------------------------------------------- Aktionen
function startHero(i) {
  const st = S.heroes[i];
  if (!st.lvl || st.run || st.mgr) return;
  st.run = true; st.prog = 0;
  newTarget(i);
  if (S.tut === 0) { S.tut = 1; render(); }
}
function buyHero(i) {
  const n = buyAmount(i), c = costFor(i, n);
  if (S.money < c || n < 1) return;
  const before = S.heroes[i].lvl, msBefore = msCount(before);
  S.money -= c;
  S.heroes[i].lvl += n;
  if (before === 0) { toast(`🦸 ${HEROES[i].name} ist dem Team beigetreten!`); burst(hqTop().x, hqTop().y, HEROES[i].c1, 30); render(); return; }
  if (msCount(S.heroes[i].lvl) > msBefore) { toast(`⚡ Meilenstein! ${HEROES[i].name} ist jetzt doppelt so schnell`); }
  updateUI(true);
}
function buyManager(i) {
  const st = S.heroes[i];
  if (!st.lvl || st.mgr || S.money < MANAGER_COST[i]) return;
  S.money -= MANAGER_COST[i]; st.mgr = true;
  if (!st.run) { st.prog = 0; newTarget(i); }
  toast(`📋 ${HEROES[i].name} rückt jetzt automatisch aus`);
  render();
}
function buyHQ() {
  const n = HQ[S.hq + 1];
  if (!n || S.money < n.cost) return;
  S.money -= n.cost; S.hq++;
  toast(`🏢 Zentrale ausgebaut: ${n.name}! Einnahmen ×2`);
  const p = hqTop(); burst(p.x, p.y, '#ffd23f', 60);
  render();
}
function buyArea() {
  const n = AREAS[S.area + 1];
  if (!n || S.money < n.cost) return;
  S.money -= n.cost; S.area++;
  buildScene();
  toast(`🗺️ Neues Gebiet: ${n.name}! Einnahmen ×2`);
  render();
}
function prestige() {
  const c = claimableStars();
  const keep = {total: S.total, stars: S.stars + c, starsEarned: S.starsEarned + c, eras: S.eras + 1};
  S = freshState(keep);
  threat = null; $('threat').classList.add('hidden');
  buildScene(); setTab('heroes');
  toast(`⭐ Neue Ära! +${fmt(c)} Sterne`);
  save();
}

// ---------------------------------------------------------------- Spiellogik
function tick(dt) {
  S.heroes.forEach((st, i) => {
    if (!st.lvl || !(st.run || st.mgr)) return;
    const t = heroTime(i);
    st.prog += dt / t;
    if (st.prog >= 1) {
      let cycles = Math.floor(st.prog);
      if (!st.mgr) { cycles = 1; st.prog = 0; st.run = false; }
      else st.prog -= cycles;
      const v = heroRev(i) * cycles;
      earn(v);
      payoutFx(i, v);
      if (st.mgr) newTarget(i);
    }
  });
  // Bedrohungen
  const owned = S.heroes.filter(h => h.lvl).length;
  if (!threat && owned >= 2) {
    S.threatIn -= Math.min(dt, 1);
    if (S.threatIn <= 0) spawnThreat();
  }
  if (threat) {
    threat.time -= Math.min(dt, 1);
    threat.hp -= threat.dps * Math.min(dt, 1);
    if (threat.hp <= 0) winThreat();
    else if (threat.time <= 0) loseThreat();
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
}

let threat = null;
function spawnThreat() {
  const v = VILLAINS[Math.floor(Math.random() * VILLAINS.length)];
  const ips = Math.max(potIps(), 1);
  threat = {v, max: ips * 15 + 30, hp: ips * 15 + 30, dps: ips * 0.25, tap: ips * 0.25 + 1, time: 20, reward: ips * 60 + 100, hit: 0};
  $('threatIcon').innerHTML = villainSVG(v);
  $('threatName').textContent = v.name + ' greift an!';
  $('threat').classList.remove('hidden');
}
function hitThreat(x, y) {
  if (!threat) return;
  threat.hp -= threat.tap; threat.hit = 0.15;
  burst(x, y, '#ffffff', 6);
  pops.push({x, y, text: '💥', t: 0.6, c: '#fff'});
}
function winThreat() {
  earn(threat.reward);
  toast(`🏆 ${threat.v.name} besiegt! +${fmt(threat.reward)}`);
  burst(cvsW * 0.5, cvsH * 0.3, threat.v.c, 50);
  endThreat();
}
function loseThreat() { toast(`💨 ${threat.v.name} ist entkommen …`); endThreat(); }
function endThreat() { threat = null; $('threat').classList.add('hidden'); S.threatIn = 150 + Math.random() * 90; }

// ---------------------------------------------------------------- Stadt (Canvas)
const cvs = $('city'), ctx = cvs.getContext('2d');
let cvsW = 0, cvsH = 0, dpr = 1, scene = null;
const missions = [], pops = [], parts = [];
let time = 0;

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function resize() {
  const r = cvs.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cvsW = r.width; cvsH = r.height;
  cvs.width = Math.round(cvsW * dpr); cvs.height = Math.round(cvsH * dpr);
  buildScene();
}
function groundY() { return cvsH * (S.area === 3 ? 0.78 : 0.84); }
function buildScene() {
  if (!cvsW) return;
  const A = AREAS[S.area], R = rng(1000 + S.area * 77), gy = groundY();
  const far = [], near = [], stars = [];
  for (let x = -10; x < cvsW + 10;) { const w = 18 + R() * 30; far.push({x, w, h: cvsH * (0.18 + R() * 0.32)}); x += w + 2; }
  for (let x = -10; x < cvsW + 10;) {
    const w = 22 + R() * 34, h = cvsH * (0.10 + R() * 0.26);
    const wins = [];
    for (let wy = 8; wy < h - 6; wy += 9) for (let wx = 5; wx < w - 6; wx += 8) if (R() < 0.42) wins.push([wx, wy, R()]);
    if (Math.abs(x + w / 2 - cvsW / 2) > 52) near.push({x, w, h, wins, roof: R()});
    x += w + 3 + R() * 6;
  }
  for (let k = 0; k < 70; k++) stars.push({x: R() * cvsW, y: R() * gy * 0.7, s: R() * 1.4 + 0.3, p: R() * 6});
  const sky = ctx.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, A.sky[0]); sky.addColorStop(0.6, A.sky[1]); sky.addColorStop(1, A.sky[2]);
  scene = {far, near, stars, sky, R};
  S.heroes.forEach((_, i) => newTarget(i));
}
function newTarget(i) {
  if (!scene) return;
  const b = scene.near[Math.floor(Math.random() * scene.near.length)];
  missions[i] = {x: b.x + b.w / 2, y: groundY() - b.h - 4};
}
function hqHeight() { return [34, 60, 95, 125, 140, 140, 140][S.hq] * (cvsH / 330); }
function hqTop() { return {x: cvsW / 2, y: groundY() - hqHeight()}; }

function payoutFx(i, v) {
  const m = missions[i] || hqTop(), now = time;
  const st = S.heroes[i];
  if (st._lastPop && now - st._lastPop < 0.35) return;
  st._lastPop = now;
  const p = heroTime(i) >= 0.6 ? hqTop() : m;
  pops.push({x: p.x + (Math.random() - 0.5) * 30, y: p.y - 6, text: '+' + fmt(v), t: 1.1, c: '#ffd23f'});
}
function burst(x, y, c, n) {
  for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 140;
    parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, t: 0.7 + Math.random() * 0.5, c}); }
}

function draw(dt) {
  if (!scene) return;
  const A = AREAS[S.area], gy = groundY();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = scene.sky; ctx.fillRect(0, 0, cvsW, cvsH);

  // Sterne
  if (S.area === 0 || S.area === 4 || S.area === 3) {
    scene.stars.forEach(s => { ctx.globalAlpha = (S.area === 3 ? 0.25 : 0.55) + 0.4 * Math.sin(time * 1.5 + s.p);
      ctx.fillStyle = '#fff'; ctx.fillRect(s.x, s.y, s.s, s.s); });
    ctx.globalAlpha = 1;
  }
  // Himmelskörper
  if (S.area === 4) {
    const ex = cvsW * 0.18, ey = cvsH * 0.2, er = cvsH * 0.09;
    const g = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.1, ex, ey, er);
    g.addColorStop(0, '#7fd3ff'); g.addColorStop(0.6, '#2c6bd6'); g.addColorStop(1, '#0d2a6b');
    ctx.fillStyle = g; circle(ex, ey, er); ctx.fill();
    ctx.fillStyle = 'rgba(80,200,120,.7)'; circle(ex - er * 0.2, ey + er * 0.1, er * 0.35); ctx.fill();
  } else if (S.area === 2) {
    ctx.fillStyle = 'rgba(255,230,160,.9)'; circle(cvsW * 0.8, gy * 0.42, cvsH * 0.07); ctx.fill();
  } else if (S.area === 0) {
    ctx.fillStyle = 'rgba(255,240,220,.85)'; circle(cvsW * 0.82, gy * 0.25, cvsH * 0.04); ctx.fill();
  }

  // Hintergrund-Skyline
  ctx.fillStyle = A.far;
  scene.far.forEach(b => {
    if (S.area === 2) { rr(b.x, gy - b.h * 0.8, b.w, b.h * 0.8, 6); }
    else if (S.area === 4) { ctx.beginPath(); ctx.ellipse(b.x + b.w / 2, gy, b.w * 0.6, b.h * 0.35, 0, Math.PI, 0); ctx.fill(); }
    else ctx.fillRect(b.x, gy - b.h, b.w, b.h);
  });
  if (S.area === 2) { // Dünen
    ctx.fillStyle = '#c98a4e'; ctx.beginPath(); ctx.moveTo(0, gy);
    for (let x = 0; x <= cvsW; x += 20) ctx.lineTo(x, gy - 18 - 12 * Math.sin(x * 0.015)); ctx.lineTo(cvsW, gy); ctx.fill();
  }
  // Vordergrund-Gebäude
  scene.near.forEach(b => {
    const top = gy - b.h;
    ctx.fillStyle = A.near;
    if (S.area === 4) { ctx.beginPath(); ctx.arc(b.x + b.w / 2, gy, Math.min(b.w, b.h) * 0.55, Math.PI, 0); ctx.fill(); }
    else if (S.area === 2) rr(b.x, top, b.w, b.h, 4);
    else { ctx.fillRect(b.x, top, b.w, b.h); if (b.roof > 0.7) ctx.fillRect(b.x + b.w / 2 - 1, top - 10, 2, 10); }
    if (S.area !== 4) b.wins.forEach(w => {
      const on = Math.sin(time * 0.3 + w[2] * 50) > -0.6;
      ctx.fillStyle = on ? A.win : 'rgba(255,255,255,.06)'; ctx.globalAlpha = on ? 0.55 + w[2] * 0.4 : 1;
      ctx.fillRect(b.x + w[0], top + w[1], 4, 5);
    });
    ctx.globalAlpha = 1;
  });
  if (S.area === 4) { // Kuppelfenster
    scene.near.forEach(b => { ctx.fillStyle = 'rgba(143,227,255,.35)'; ctx.beginPath(); ctx.arc(b.x + b.w / 2, gy, Math.min(b.w, b.h) * 0.4, Math.PI, 0); ctx.fill(); });
  }

  // Boden / Wasser
  if (S.area === 1 || S.area === 3) {
    const wg = ctx.createLinearGradient(0, gy, 0, cvsH);
    wg.addColorStop(0, S.area === 1 ? '#1f5f86' : '#0b6f88'); wg.addColorStop(1, '#061a2e');
    ctx.fillStyle = wg; ctx.fillRect(0, gy, cvsW, cvsH - gy);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) { const y = gy + 6 + k * 9; ctx.beginPath();
      for (let x = 0; x <= cvsW; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.05 + time * 2 + k) * 1.5); ctx.stroke(); }
    if (S.area === 1) { // Kräne
      ctx.strokeStyle = '#0f2a40'; ctx.lineWidth = 3;
      [0.12, 0.88].forEach(f => { const x = cvsW * f; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - cvsH * 0.35);
        ctx.lineTo(x + (f < 0.5 ? 40 : -40), gy - cvsH * 0.35); ctx.stroke(); });
    }
  } else {
    ctx.fillStyle = A.ground; ctx.fillRect(0, gy, cvsW, cvsH - gy);
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    for (let x = (time * 30) % 28 - 28; x < cvsW; x += 28) ctx.fillRect(x, gy + (cvsH - gy) * 0.45, 14, 2);
  }

  drawHQ(gy);
  drawMissions();
  if (threat) drawVillain();

  // Partikel & Zahlen
  for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.t -= dt; if (p.t <= 0) { parts.splice(k, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.c; circle(p.x, p.y, 2.2); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.font = '800 13px -apple-system,system-ui,sans-serif';
  for (let k = pops.length - 1; k >= 0; k--) { const p = pops[k]; p.t -= dt; if (p.t <= 0) { pops.splice(k, 1); continue; }
    p.y -= 28 * dt; ctx.globalAlpha = Math.min(1, p.t * 1.6);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.c; ctx.fillText(p.text, p.x, p.y); }
  ctx.globalAlpha = 1;
  if (pops.length > 40) pops.splice(0, pops.length - 40);
}

function drawHQ(gy) {
  const s = cvsH / 330, cx = cvsW / 2, L = S.hq, accent = '#7c5cff', glow = '#3de0d0';
  const blink = (Math.sin(time * 4) > 0);
  // Energiekuppel (ab Zitadelle)
  if (L >= 4) {
    const r = 120 * s;
    const g = ctx.createRadialGradient(cx, gy, r * 0.6, cx, gy, r);
    g.addColorStop(0, 'rgba(61,224,208,0)'); g.addColorStop(1, `rgba(61,224,208,${0.18 + 0.06 * Math.sin(time * 2)})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, gy, r, Math.PI, 0); ctx.fill();
  }
  if (L === 0) {
    const w = 64 * s, h = 34 * s;
    ctx.fillStyle = '#3a3f6e'; rr(cx - w / 2, gy - h, w, h, 3);
    ctx.fillStyle = '#2a2e55'; ctx.fillRect(cx - w * 0.32, gy - h * 0.7, w * 0.64, h * 0.7);
    ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 1;
    for (let y = gy - h * 0.62; y < gy; y += 4 * s) { ctx.beginPath(); ctx.moveTo(cx - w * 0.3, y); ctx.lineTo(cx + w * 0.3, y); ctx.stroke(); }
    ctx.fillStyle = '#ffd23f'; rr(cx - 12 * s, gy - h - 3 * s, 24 * s, 9 * s, 3);
    ctx.fillStyle = '#1a1d44'; ctx.font = `900 ${7 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('HQ', cx, gy - h + 4 * s);
    return;
  }
  if (L === 1) {
    const w = 70 * s, h = 64 * s;
    ctx.fillStyle = '#7a3e3e'; rr(cx - w / 2, gy - h, w, h, 3);
    ctx.fillStyle = '#5c2c2c'; ctx.fillRect(cx - w / 2, gy - h, w, 6 * s);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { ctx.fillStyle = (r + c + Math.floor(time)) % 5 ? '#ffd27a' : '#3a2020';
      ctx.fillRect(cx - w / 2 + 8 * s + c * 15 * s, gy - h + 12 * s + r * 15 * s, 8 * s, 9 * s); }
    ctx.fillStyle = '#2a1515'; ctx.fillRect(cx - 7 * s, gy - 14 * s, 14 * s, 14 * s);
    ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx + w / 3, gy - h); ctx.lineTo(cx + w / 3, gy - h - 18 * s); ctx.stroke();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(cx + w / 3, gy - h - 18 * s); ctx.lineTo(cx + w / 3 + 12 * s, gy - h - 14 * s); ctx.lineTo(cx + w / 3, gy - h - 10 * s); ctx.fill();
    return;
  }
  // Turm-Stufen
  const h = hqHeight(), wB = (L === 2 ? 58 : 50) * s, wT = (L === 2 ? 58 : 34) * s, top = gy - h;
  if (L >= 4) { // Seitenflügel
    ctx.fillStyle = '#26306a';
    rr(cx - wB / 2 - 38 * s, gy - 70 * s, 40 * s, 70 * s, 6); rr(cx + wB / 2 - 2 * s, gy - 70 * s, 40 * s, 70 * s, 6);
    ctx.fillStyle = 'rgba(61,224,208,.6)';
    for (let k = 0; k < 4; k++) { ctx.fillRect(cx - wB / 2 - 32 * s, gy - 60 * s + k * 14 * s, 28 * s, 3 * s); ctx.fillRect(cx + wB / 2 + 4 * s, gy - 60 * s + k * 14 * s, 28 * s, 3 * s); }
  }
  const tg = ctx.createLinearGradient(cx - wB / 2, 0, cx + wB / 2, 0);
  tg.addColorStop(0, '#2e3a7a'); tg.addColorStop(0.5, '#4b5bb3'); tg.addColorStop(1, '#232c63');
  ctx.fillStyle = tg; ctx.beginPath();
  ctx.moveTo(cx - wB / 2, gy); ctx.lineTo(cx - wT / 2, top); ctx.lineTo(cx + wT / 2, top); ctx.lineTo(cx + wB / 2, gy); ctx.fill();
  // Fensterreihen
  const rows = Math.floor(h / (9 * s));
  for (let r = 1; r < rows; r++) {
    const y = top + r * 9 * s, f = r / rows, w = wT + (wB - wT) * f;
    ctx.fillStyle = (r % 4 === 0 && L >= 3) ? glow : `rgba(180,210,255,${0.25 + 0.2 * Math.sin(time + r)})`;
    ctx.fillRect(cx - w / 2 + 4 * s, y, w - 8 * s, (r % 4 === 0 && L >= 3) ? 2 * s : 4 * s);
  }
  // Dach
  ctx.fillStyle = '#1b2250'; ctx.fillRect(cx - wT / 2 - 4 * s, top - 4 * s, wT + 8 * s, 5 * s);
  ctx.fillStyle = '#ffd23f'; circle(cx, top - 12 * s, 8 * s); ctx.fill();
  ctx.fillStyle = '#1a1d44'; ctx.font = `900 ${10 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('H', cx, top - 8.5 * s);
  ctx.fillStyle = blink ? '#ff4d6d' : '#5a1020'; circle(cx + wT / 2, top - 6 * s, 2.2 * s); ctx.fill(); circle(cx - wT / 2, top - 6 * s, 2.2 * s); ctx.fill();
  // Wolkenfestung
  if (L >= 5) {
    const fy = top - 46 * s + Math.sin(time * 1.2) * 4 * s;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    [[-30, 6, 16], [-12, 0, 20], [10, 2, 18], [28, 7, 14]].forEach(c => { circle(cx + c[0] * s, fy + c[1] * s + 14 * s, c[2] * s); ctx.fill(); });
    ctx.fillStyle = '#4b5bb3'; rr(cx - 16 * s, fy - 22 * s, 32 * s, 30 * s, 6);
    ctx.fillStyle = glow; ctx.fillRect(cx - 12 * s, fy - 14 * s, 24 * s, 3 * s); ctx.fillRect(cx - 12 * s, fy - 6 * s, 24 * s, 3 * s);
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(cx - 6 * s, fy - 22 * s); ctx.lineTo(cx, fy - 34 * s); ctx.lineTo(cx + 6 * s, fy - 22 * s); ctx.fill();
  }
  // Orbitalstation
  if (L >= 6) {
    const oy = cvsH * 0.13, ox = cvsW / 2;
    const bg = ctx.createLinearGradient(0, oy, 0, top);
    bg.addColorStop(0, 'rgba(61,224,208,.35)'); bg.addColorStop(1, 'rgba(61,224,208,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(ox - 4 * s, oy); ctx.lineTo(ox + 4 * s, oy); ctx.lineTo(ox + 16 * s, top - 70 * s); ctx.lineTo(ox - 16 * s, top - 70 * s); ctx.fill();
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(Math.sin(time * 0.3) * 0.05);
    ctx.strokeStyle = '#9fb3ff'; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.ellipse(0, 0, 46 * s, 12 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#4b5bb3'; circle(0, 0, 11 * s); ctx.fill();
    ctx.fillStyle = glow; circle(0, 0, 5 * s); ctx.fill();
    ctx.restore();
  }
}

function pathPos(i, prog) {
  const a = hqTop(), b = missions[i] || a;
  let t, out;
  if (prog < 0.35) { t = prog / 0.35; out = true; }
  else if (prog < 0.65) { return {x: b.x, y: b.y - 6 + Math.sin(time * 6 + i) * 2, at: true}; }
  else { t = (prog - 0.65) / 0.35; out = false; }
  const e = t * t * (3 - 2 * t), p0 = out ? a : b, p1 = out ? b : a;
  const mx = (p0.x + p1.x) / 2, my = Math.min(p0.y, p1.y) - cvsH * 0.18;
  const u = 1 - e;
  return {x: u * u * p0.x + 2 * u * e * mx + e * e * p1.x, y: u * u * p0.y + 2 * u * e * my + e * e * p1.y};
}
function drawMissions() {
  S.heroes.forEach((st, i) => {
    if (!st.lvl || !(st.run || st.mgr)) return;
    const H = HEROES[i], t = heroTime(i);
    if (t < 0.6) { // Dauereinsatz: Funken rund um die Zentrale
      const a = time * (2 + i * 0.3) + i, p = hqTop(), r = 26 + i * 6;
      glowDot(p.x + Math.cos(a) * r, p.y + 10 + Math.sin(a) * r * 0.45, H.c1, 3.2);
      return;
    }
    const pos = pathPos(i, st.prog);
    if (pos.at) { // Einsatzort
      const m = missions[i];
      ctx.strokeStyle = H.c1; ctx.globalAlpha = 0.6; ctx.lineWidth = 2;
      const rr2 = 8 + ((time * 20) % 14);
      ctx.beginPath(); ctx.ellipse(m.x, m.y + 2, rr2, rr2 * 0.4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    } else {
      for (let k = 1; k <= 5; k++) { const q = pathPos(i, Math.max(0, st.prog - k * 0.012));
        ctx.globalAlpha = 0.35 - k * 0.06; ctx.fillStyle = H.c2; circle(q.x, q.y, 3.5 - k * 0.4); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    glowDot(pos.x, pos.y, H.c1, 4.5);
  });
}
function drawVillain() {
  const v = threat.v, x = cvsW * 0.5 + Math.sin(time * 0.9) * cvsW * 0.22, y = cvsH * 0.34 + Math.sin(time * 2) * 6, r = cvsH * 0.09;
  threat.hit = Math.max(0, threat.hit - 1 / 60);
  ctx.save(); ctx.translate(x, y);
  if (threat.hit > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(0, groundY() - y, r, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
  if (v.kind === 'squid') { ctx.strokeStyle = v.c; ctx.lineWidth = r * 0.22; ctx.lineCap = 'round';
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.3, r * 0.6); ctx.quadraticCurveTo(k * r * 0.6 + Math.sin(time * 3 + k) * 8, r * 1.2, k * r * 0.5, r * 1.6); ctx.stroke(); } }
  if (v.kind === 'crown') { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(-r * 0.5, -r * 1.3); ctx.lineTo(-r * 0.15, -r * 0.9); ctx.lineTo(0, -r * 1.45); ctx.lineTo(r * 0.15, -r * 0.9); ctx.lineTo(r * 0.5, -r * 1.3); ctx.lineTo(r * 0.7, -r * 0.7); ctx.fill(); }
  if (v.kind === 'robot') { ctx.fillStyle = '#999'; ctx.fillRect(-2, -r * 1.4, 4, r * 0.5); ctx.fillStyle = Math.sin(time * 8) > 0 ? '#ff4d4d' : '#6a1010'; circle(0, -r * 1.4, 4); ctx.fill(); }
  if (v.kind === 'plant') { ctx.fillStyle = '#2c7f40'; ctx.beginPath(); ctx.ellipse(-r * 0.7, -r * 0.8, r * 0.2, r * 0.45, -0.6, 0, Math.PI * 2); ctx.ellipse(r * 0.7, -r * 0.8, r * 0.2, r * 0.45, 0.6, 0, Math.PI * 2); ctx.fill(); }
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, threat.hit > 0 ? '#fff' : shade(v.c, 0.3)); g.addColorStop(1, shade(v.c, -0.3));
  ctx.fillStyle = g; circle(0, 0, r); ctx.fill();
  if (v.kind === 'pixel') { ctx.fillStyle = '#43e0ff'; for (let k = 0; k < 4; k++) ctx.fillRect(Math.sin(time * 5 + k) * r * 1.2, Math.cos(time * 4 + k * 2) * r, 6, 6); }
  ctx.fillStyle = '#fff'; ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.25); ctx.lineTo(-r * 0.12, r * 0.0); ctx.lineTo(-r * 0.6, r * 0.05);
  ctx.moveTo(r * 0.6, -r * 0.25); ctx.lineTo(r * 0.12, r * 0.0); ctx.lineTo(r * 0.6, r * 0.05); ctx.fill();
  ctx.strokeStyle = '#1a0a12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r * 0.35, r * 0.5); ctx.quadraticCurveTo(0, r * 0.25, r * 0.35, r * 0.5); ctx.stroke();
  ctx.restore();
  // Helden-Strahlen auf den Schurken
  S.heroes.forEach((st, i) => { if (!st.lvl || (i + Math.floor(time * 3)) % 3) return;
    const p = hqTop(); ctx.strokeStyle = HEROES[i].c1; ctx.globalAlpha = 0.35; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r); ctx.stroke(); });
  ctx.globalAlpha = 1;
  $('threatHp').style.width = Math.max(0, threat.hp / threat.max * 100) + '%';
  $('threatTime').textContent = Math.ceil(threat.time);
}
function glowDot(x, y, c, r) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, c); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; circle(x, y, r * 3.2); ctx.fill();
}
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); ctx.fill(); }

// ---------------------------------------------------------------- Eingabe
cvs.addEventListener('pointerdown', e => {
  const r = cvs.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (threat) { hitThreat(x, y); return; }
  // Tipp auf die Zentrale = Alarm: alle freien Helden rücken aus
  const p = hqTop();
  if (Math.abs(x - p.x) < 50 && y > p.y - 30 && y < groundY() + 10) {
    let n = 0; S.heroes.forEach((st, i) => { if (st.lvl && !st.run && !st.mgr) { startHero(i); n++; } });
    if (n) { toast(`🚨 Alarm! ${n} Held${n > 1 ? 'en rücken' : ' rückt'} aus`); burst(p.x, p.y, '#ff4d6d', 16); }
  }
});
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('buyMode').onclick = () => { S.mode = (S.mode + 1) % BUY_MODES.length; $('buyMode').textContent = '×' + BUY_MODES[S.mode]; updateUI(true); };
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
window.addEventListener('resize', () => setTimeout(resize, 60));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else lastFrame = performance.now(); });
window.addEventListener('pagehide', save);
document.addEventListener('gesturestart', e => e.preventDefault());

// ---------------------------------------------------------------- Start
let lastFrame = performance.now();
function frame(now) {
  let dt = (now - lastFrame) / 1000; lastFrame = now;
  if (dt > 1) { tick(dt); dt = 0; } // nach Pause: Wirtschaft nachholen, Grafik nicht springen lassen
  else tick(dt);
  time += dt;
  draw(dt);
  updateUI(false);
  requestAnimationFrame(frame);
}

load();
// Offline-Einnahmen
(function offline() {
  const away = Math.min((Date.now() - (S.last || Date.now())) / 1000, OFFLINE_CAP);
  if (away < 30) return;
  const before = S.money;
  tick(away);
  const got = S.money - before;
  if (got > 0) setTimeout(() => modal(`<h3>Willkommen zurück! 🦸</h3><p>Während du weg warst (${fmtTime(away)}), haben deine Einsatzleiter<br><b style="color:#ffcf4a;font-size:20px">${fmt(got)} 💰</b><br>verdient.</p><div class="btnrow"><button class="primary" id="mOk">Einsammeln</button></div>`) || ($('mOk').onclick = closeModal), 300);
})();
$('buyMode').textContent = '×' + BUY_MODES[S.mode];
resize();
setTab('heroes');
setInterval(save, 5000);
requestAnimationFrame(frame);
