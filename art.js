/* Hero Tycoon – Heldenporträts (eigene Figuren, als SVG gezeichnet) */
'use strict';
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
function shade(hex, p) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const t = p < 0 ? 0 : 255, a = Math.abs(p);
  r = Math.round((t - r) * a + r); g = Math.round((t - g) * a + g); b = Math.round((t - b) * a + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

