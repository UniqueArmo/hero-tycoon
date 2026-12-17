'use strict';
/* data.js – Spielinhalte & Balance (Gameplay-Agent) */
// ==== Daten
const RECRUIT = [0, 40, 250, 1500, 8000, 40000, 2e5, 1e6, 5e6, 2.5e7];

const ROOMS = [
  {id:'quartier',   name:'Quartier',         icon:'🛏️', color:'#7c5cff', base:40,  g:3.2, max:10, eff:l => `${1 + l} Heldenplätze`},
  {id:'werkstatt',  name:'Werkstatt',        icon:'🔧', color:'#e0762f', base:60,  g:4.5, max:5,  eff:l => `Ausrüstung bis Stufe ${l}`},
  {id:'training',   name:'Trainingsraum',    icon:'🏋️', color:'#ff5a7a', base:80,  g:2.7, max:10, eff:l => `+${l * 25} % Einsatztempo`},
  {id:'leitstelle', name:'Leitstelle',       icon:'📡', color:'#1fb6c9', base:150, g:3.4, max:10, eff:l => l ? `Schickt alle ${fmtS(7 / l)} automatisch Helden` : 'Schickt Helden automatisch los'},
  {id:'hangar',     name:'Hangar',           icon:'🚀', color:'#3a7bd5', base:200, g:2.8, max:10, eff:l => `+${l * 20} % Fluggeschwindigkeit`},
  {id:'funkturm',   name:'Funkturm',         icon:'📻', color:'#2ecc71', base:250, g:3.0, max:10, eff:l => `+${l * 35} % mehr Notrufe`},
  {id:'labor',      name:'Labor',            icon:'🧪', color:'#d4af37', base:400, g:3.0, max:10, eff:l => `+${l * 30} % Heldenpunkte`},
];
const TYPES = [
  {name:'Katze im Baum',        icon:'🐱', rew:3,    work:2,  ppl:1},
  {name:'Verkehrsunfall',       icon:'🚗', rew:8,    work:3,  ppl:2},
  {name:'Einbruch',             icon:'🦹', rew:20,   work:4,  ppl:3},
  {name:'Hausbrand',            icon:'🔥', rew:55,   work:6,  ppl:5},
  {name:'Überflutung',          icon:'🌊', rew:160,  work:8,  ppl:8},
  {name:'Schurkenangriff',      icon:'👾', rew:500,  work:10, ppl:15},
  {name:'Meteoriteneinschlag',  icon:'☄️', rew:1800, work:14, ppl:40},
];
const GEAR = [
  {id:'aid',    name:'Erste-Hilfe-Koffer',  icon:'🩹', cost:30,    ws:1, type:1},
  {id:'rope',   name:'Fesselseil',          icon:'🪢', cost:180,   ws:1, type:2},
  {id:'suit',   name:'Löschanzug',          icon:'🧯', cost:900,   ws:2, type:3},
  {id:'jet',    name:'Jetpacks',            icon:'🎒', cost:2500,  ws:2, desc:'Alle Helden fliegen 50 % schneller'},
  {id:'boat',   name:'Rettungsboot',        icon:'🛟', cost:5000,  ws:3, type:4},
  {id:'radio',  name:'Funkhelme',           icon:'🎧', cost:15000, ws:3, desc:'+50 % Heldenpunkte'},
  {id:'shield', name:'Energieschild',       icon:'💠', cost:30000, ws:4, type:5},
  {id:'grav',   name:'Gravitationsstrahler',icon:'🌀', cost:2e5,   ws:5, type:6},
];
const DISTRICTS = [
  {name:'Altstadt',        cost:0,   mult:1,  wall:'#f3dcc0', wall2:'#e2bf9a', roof:'#d9634c'},
  {name:'Hafen',           cost:2e3, mult:2,  wall:'#b8cad6', wall2:'#93aabb', roof:'#4f7a99'},
  {name:'Industriegebiet', cost:2e4, mult:4,  wall:'#c9c1b4', wall2:'#a79e90', roof:'#7d756b'},
  {name:'Villenviertel',   cost:2e5, mult:8,  wall:'#fff7ea', wall2:'#e9dcc6', roof:'#3f6fb5'},
  {name:'Hochhausviertel', cost:2e6, mult:16, wall:'#b6d3f0', wall2:'#86aed6', roof:'#e8f0f9'},
];
const RANKS = [[0,'Nachbarschaftshelfer'],[50,'Stadtretter'],[500,'Heldenteam'],[5000,'Legenden der Stadt'],[50000,'Beschützer der Welt']];
const SAVE_KEY = 'herotycoon_v2';

