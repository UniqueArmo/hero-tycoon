/* Hero Tycoon – Heldenporträts (eigene Figuren, als SVG gezeichnet) */
'use strict';
const HEROES = [
  {name:'Volta',      power:'Elektrizität', job:'Stromausfall beheben',    cost:4,           r:1.07, time:1,    rev:1,
   c1:'#ffd23f', c2:'#1fb6c9', skin:'#f1c7a1', hair:'spiky',  hc:'#2b2f6b', mask:'#1a1f4d', emblem:'bolt'},
  {name:'Asker',      power:'Steinhaut',    job:'Einsturz abstützen',      cost:60,          r:1.15, time:3,    rev:60,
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
  spiral:   '<path d="M50.5 85.5 a1.6 1.6 0 1 1 1.8 -2 a3.6 3.6 0 1 1 -6 2.8 a5.6 5.6 0 1 1 10.2 2.4" stroke="#fff" stroke-width="1.9" fill="none" stroke-linecap="round"/>',
  moon:     '<path d="M53 77 A8.5 8.5 0 1 0 53 93 A6.5 6.5 0 1 1 53 77Z" fill="#fff"/>',
};
function hairSVG(h, id) {
  const c = `url(#${id}h)`, hl = shade(h.hc, 0.4), st = `stroke="${shade(h.hc, -0.35)}" stroke-width=".8"`;
  const shine = d => `<path d="${d}" stroke="${hl}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`;
  switch (h.hair) {
    case 'spiky': return `<path d="M33 43 C32 28 41 23 50 23 C61 23 69 29 67 43 C63 34 56 31 49 32 C42 32 37 36 33 43Z" fill="${c}"/><path d="M32 46 C30 30 38 22 50 22 C62 22 70 30 68 46 L65 36 L66 26 L60 32 L58 19 L52 28 L47 16 L44 28 L37 20 L37 32 L31 28Z" fill="${c}" ${st}/>`
      + shine('M40 29 L44 22 M52 26 L56 20 M60 31 L63 27');
    case 'long':  return `<path d="M31 46 C29 26 40 21 50 21 C62 21 71 28 69 46 C70 58 72 66 76 72 L62 70 C66 60 66 50 64 38 C56 36 44 33 38 40 C35 50 35 60 39 70 L24 72 C28 64 31 56 31 46Z" fill="${c}" ${st}/>`
      + shine('M38 30 Q46 24 56 26') + shine('M66 48 Q67 58 70 66') + `<path d="M33 50 Q32 60 30 68" stroke="${shade(h.hc, -0.3)}" stroke-width="1" fill="none" opacity=".6"/>`;
    case 'short': return `<path d="M33 42 C32 27 41 22 50 22 C61 22 69 28 67 42 C63 33 56 30 49 31 C42 31 37 35 33 42Z" fill="${c}" ${st}/>` + shine('M40 28 Q48 24 58 27');
    case 'bob':   return `<path d="M31 48 C28 28 40 21 50 21 C61 21 72 28 69 48 L69 58 L62 58 L63 37 C55 33 44 33 37 37 L38 58 L31 58Z" fill="${c}" ${st}/>`
      + shine('M38 29 Q47 23 58 26') + shine('M33 44 Q33 50 34 55');
    case 'bun':   return `<circle cx="50" cy="17" r="8" fill="${c}" ${st}/><path d="M45 13 Q50 10 55 13" stroke="${hl}" stroke-width="1.5" fill="none" opacity=".7"/>`
      + `<path d="M32 44 C31 28 40 22 50 22 C61 22 69 28 68 44 C63 34 57 31 50 31 C43 31 37 34 32 44Z" fill="${c}" ${st}/>` + shine('M39 29 Q47 24 57 27');
    case 'flame': return `<path d="M32 44 C28 30 36 25 38 14 C42 22 44 22 46 10 C50 20 54 18 57 8 C59 20 63 20 66 14 C68 24 72 32 68 44 C62 34 56 31 50 31 C43 31 37 34 32 44Z" fill="${c}" ${st}/>`
      + `<path d="M38 36 C40 28 44 28 46 22 C48 28 52 28 55 20 C56 28 60 28 62 36 C57 32 44 31 38 36Z" fill="#ffd166"/><path d="M44 33 C46 29 48 29 49 26 C50 29 53 29 55 33Z" fill="#fff3c4" opacity=".8"/>`;
    case 'helmet':return `<path d="M30 50 C28 28 38 19 50 19 C62 19 72 28 70 50 L66 50 L66 44 L34 44 L34 50Z" fill="${c}" ${st}/><path d="M36 26 l5 4 M58 24 l4 5 M48 21 l1 5" stroke="rgba(0,0,0,.25)" stroke-width="2"/>`
      + `<path d="M38 25 Q46 20 55 21" stroke="#fff" stroke-width="2.2" fill="none" opacity=".35" stroke-linecap="round"/><rect x="33" y="38" width="34" height="9" rx="4" fill="${h.c2}"/><rect x="35" y="39.2" width="30" height="2.2" rx="1.1" fill="#fff" opacity=".35"/>`;
    case 'hood':  return `<path d="M26 64 C24 34 36 16 50 16 C64 16 76 34 74 64 L66 66 C68 48 64 36 50 34 C36 36 32 48 34 66Z" fill="${c}" ${st}/>` + shine('M33 40 Q36 26 48 21');
  }
  return '';
}
function portraitSVG(i, locked) {
  const h = HEROES[i], id = 'p' + i + (locked ? 'l' : '');
  if (locked) {
    return `<svg viewBox="0 0 100 100"><defs><radialGradient id="${id}b" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#2c3570"/><stop offset="1" stop-color="#121735"/></radialGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#323b72"/><stop offset="1" stop-color="#1d2350"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#${id}b)"/>
      <path d="M14 100 Q18 72 36 68 Q50 74 64 68 Q82 72 86 100Z" fill="url(#${id}s)"/>
      <ellipse cx="50" cy="44" rx="16" ry="19" fill="url(#${id}s)"/>
      <path d="M36 68 Q50 74 64 68" stroke="#4b5594" stroke-width="1.2" fill="none" opacity=".6"/>
      <circle cx="50" cy="44" r="10" fill="#141a40" opacity=".55"/>
      <text x="50" y="52" font-size="22" font-weight="900" fill="#6a76c4" text-anchor="middle" font-family="sans-serif">?</text></svg>`;
  }
  const skinD = shade(h.skin, -0.22), skinDD = shade(h.skin, -0.45), irisC = h.c2;
  const eyes = h.hair === 'hood'
    ? `<path d="M32 40 Q50 33 68 40 L67 49 Q58 51 52.5 46 L47.5 46 Q42 51 33 49Z" fill="${h.mask}"/>
       <ellipse cx="43" cy="44" rx="4.2" ry="2.1" fill="${h.c2}" opacity=".35"/><ellipse cx="57" cy="44" rx="4.2" ry="2.1" fill="${h.c2}" opacity=".35"/>
       <path d="M38.5 44 Q43 41.5 47 44 Q43 46 38.5 44Z M53 44 Q57 41.5 61.5 44 Q57 46 53 44Z" fill="${h.c2}"/>
       <path d="M40.5 43.6 Q43 42.6 45 43.6 M55 43.6 Q57 42.6 59.5 43.6" stroke="#eafff8" stroke-width=".8" fill="none"/>`
    : h.mask
    ? `<path d="M32 40 Q50 33 68 40 L67 49 Q58 51 52.5 46 L47.5 46 Q42 51 33 49Z" fill="url(#${id}m)"/>
       <path d="M34 40.5 Q50 34.5 66 40.5" stroke="#fff" stroke-width="1" fill="none" opacity=".3"/>
       <path d="M38.5 43.5 Q43 40.5 47 43.5 Q43 46 38.5 43.5Z M53 43.5 Q57 40.5 61.5 43.5 Q57 46 53 43.5Z" fill="#fff"/>
       <path d="M39.5 43.6 Q43 41.6 46 43.6 M54 43.6 Q57 41.6 60.5 43.6" stroke="${shade(h.mask, 0.2)}" stroke-width=".6" fill="none" opacity=".5"/>`
    : `<path d="M38.6 43.4 Q43 39.6 47.4 43.4 Q43 46.4 38.6 43.4Z M52.6 43.4 Q57 39.6 61.4 43.4 Q57 46.4 52.6 43.4Z" fill="#fff"/>
       <circle cx="43.2" cy="43.2" r="2.3" fill="${irisC}"/><circle cx="57.2" cy="43.2" r="2.3" fill="${irisC}"/>
       <circle cx="43.2" cy="43.2" r="1.2" fill="#14172e"/><circle cx="57.2" cy="43.2" r="1.2" fill="#14172e"/>
       <circle cx="44" cy="42.3" r=".7" fill="#fff"/><circle cx="58" cy="42.3" r=".7" fill="#fff"/>
       <path d="M38.6 43.4 Q43 39.6 47.4 43.4 M52.6 43.4 Q57 39.6 61.4 43.4" stroke="#2a1f1a" stroke-width="1" fill="none"/>
       <path d="M38.5 38 q4.5-2.4 9 -.2 M52.5 37.8 q4.5-2.2 9 .2" stroke="${shade(h.hc, -0.25)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  const front = (h.hair === 'hood') ? '' : hairSVG(h, id);
  const back = (h.hair === 'hood') ? hairSVG(h, id) : '';
  const hoodRim = h.hair === 'hood' ? `<path d="M30 60 C28 40 36 26 50 25 C64 26 72 40 70 60 C69 46 62 34 50 33 C38 34 31 46 30 60Z" fill="${shade(h.hc, 0.12)}" opacity=".95"/>` : '';
  const rays = Array.from({length: 12}, (_, k) => `<path d="M50 46 L${(50 + 80 * Math.cos(k * 0.5236)).toFixed(1)} ${(46 + 80 * Math.sin(k * 0.5236)).toFixed(1)} L${(50 + 80 * Math.cos(k * 0.5236 + 0.22)).toFixed(1)} ${(46 + 80 * Math.sin(k * 0.5236 + 0.22)).toFixed(1)}Z"/>`).join('');
  return `<svg viewBox="0 0 100 100">
  <defs>
    <radialGradient id="${id}b" cx="50%" cy="38%" r="78%"><stop offset="0" stop-color="${shade(h.c2, 0.15)}"/><stop offset=".55" stop-color="${shade(h.c2, -0.35)}"/><stop offset="1" stop-color="#0b0f2a"/></radialGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(h.c1, 0.22)}"/><stop offset=".5" stop-color="${h.c1}"/><stop offset="1" stop-color="${shade(h.c1, -0.42)}"/></linearGradient>
    <linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h.hair === 'hood' ? h.hc : h.c2, -0.1)}"/><stop offset="1" stop-color="${shade(h.hair === 'hood' ? h.hc : h.c2, -0.5)}"/></linearGradient>
    <radialGradient id="${id}k" cx="40%" cy="32%" r="75%"><stop offset="0" stop-color="${shade(h.skin, 0.16)}"/><stop offset=".65" stop-color="${h.skin}"/><stop offset="1" stop-color="${skinD}"/></radialGradient>
    <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h.hc, 0.22)}"/><stop offset="1" stop-color="${shade(h.hc, -0.25)}"/></linearGradient>
    <linearGradient id="${id}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h.mask || '#000000', 0.18)}"/><stop offset="1" stop-color="${shade(h.mask || '#000000', -0.25)}"/></linearGradient>
    <radialGradient id="${id}e" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="${shade(h.c1, -0.2)}"/><stop offset="1" stop-color="${shade(h.c1, -0.6)}"/></radialGradient>
  </defs>
  <rect width="100" height="100" fill="url(#${id}b)"/>
  <g fill="#fff" opacity=".07">${rays}</g>
  <circle cx="50" cy="46" r="30" fill="${h.c2}" opacity=".22"/>
  <path d="M6 100 Q10 68 30 63 L70 63 Q90 68 94 100Z" fill="url(#${id}c)"/>
  ${back}
  <path d="M16 100 Q19 75 36 69 Q50 76 64 69 Q81 75 84 100Z" fill="url(#${id}s)"/>
  <path d="M21 100 Q22 82 31 75" stroke="${shade(h.c1, -0.5)}" stroke-width="1.4" fill="none" opacity=".45"/>
  <path d="M79 100 Q78 82 69 75" stroke="${shade(h.c1, -0.5)}" stroke-width="1.4" fill="none" opacity=".45"/>
  <path d="M24 82 Q28 73 37 70" stroke="#fff" stroke-width="2.2" fill="none" opacity=".25" stroke-linecap="round"/>
  <path d="M31 100 L35 80 M69 100 L65 80" stroke="${h.c2}" stroke-width="2" opacity=".8"/>
  <path d="M36 69 Q50 76 64 69 L60 74 Q50 80 40 74Z" fill="${h.c2}"/>
  <path d="M38 70.5 Q50 76.5 62 70.5" stroke="#fff" stroke-width=".8" fill="none" opacity=".45"/>
  <path d="M43.5 56 L56.5 56 L56.5 70 Q50 73 43.5 70Z" fill="${skinD}"/>
  <path d="M43.5 59 Q50 64 56.5 59 L56.5 56 L43.5 56Z" fill="${skinDD}" opacity=".45"/>
  <ellipse cx="33.5" cy="46" rx="3" ry="4.5" fill="${skinD}"/><ellipse cx="66.5" cy="46" rx="3" ry="4.5" fill="${skinD}"/>
  <path d="M33.5 42 C33.5 29 41 24.5 50 24.5 C59 24.5 66.5 29 66.5 42 C66.5 53 60 63.5 50 63.5 C40 63.5 33.5 53 33.5 42Z" fill="url(#${id}k)"/>
  <path d="M62 30 C66 36 66.5 46 63 54" stroke="${h.c2}" stroke-width="1.6" fill="none" opacity=".35" stroke-linecap="round"/>
  <ellipse cx="40" cy="51" rx="3.6" ry="2" fill="#ff7a7a" opacity=".18"/><ellipse cx="60" cy="51" rx="3.6" ry="2" fill="#ff7a7a" opacity=".18"/>
  <path d="M50 46 Q48.4 50.5 49.2 51.6 Q50.4 52.2 51.4 51.6" stroke="${skinDD}" stroke-width="1" fill="none" opacity=".55" stroke-linecap="round"/>
  ${eyes}
  <path d="M45.2 55.2 Q50 59.4 54.8 55.2" stroke="${skinDD}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M47 57.4 Q50 58.6 53 57.4" stroke="#fff" stroke-width=".7" fill="none" opacity=".5"/>
  ${front}
  ${hoodRim}
  <circle cx="50" cy="85" r="11.5" fill="${h.c2}" opacity=".35"/>
  <circle cx="50" cy="85" r="10.5" fill="url(#${id}e)" stroke="${h.c2}" stroke-width="1.6"/>
  ${EMBLEMS[h.emblem]}
  <path d="M42.5 80 A9 9 0 0 1 55 77.2" stroke="#fff" stroke-width="1.4" fill="none" opacity=".45" stroke-linecap="round"/>
</svg>`;
}
function shade(hex, p) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const t = p < 0 ? 0 : 255, a = Math.abs(p);
  r = Math.round((t - r) * a + r); g = Math.round((t - g) * a + g); b = Math.round((t - b) * a + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

