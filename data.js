'use strict';
/* data.js – Spielinhalte & Balance (Gameplay-Agent) */
// ==== Daten
const RECRUIT = [0, 30, 300, 2500, 2e4, 1.5e5, 1.2e6, 1e7, 8e7, 6e8];

const ROOMS = [
  {id:'quartier',   name:'Quartier',         icon:'🛏️', color:'#7c5cff', base:40,  g:3.4, max:10, eff:l => `${1 + l} Heldenplätze`},
  {id:'werkstatt',  name:'Werkstatt',        icon:'🔧', color:'#e0762f', base:60,  g:4.5, max:5,  eff:l => `Ausrüstung bis Stufe ${l}`},
  {id:'training',   name:'Trainingsraum',    icon:'🏋️', color:'#ff5a7a', base:80,  g:3.0, max:10, eff:l => `+${l * 25} % Einsatztempo`},
  {id:'leitstelle', name:'Leitstelle',       icon:'📡', color:'#1fb6c9', base:150, g:3.5, max:10, eff:l => l ? `Schickt alle ${fmtS(7 / l)} automatisch Helden` : 'Schickt Helden automatisch los'},
  {id:'hangar',     name:'Hangar',           icon:'🚀', color:'#3a7bd5', base:200, g:3.1, max:10, eff:l => `+${l * 20} % Fluggeschwindigkeit`},
  {id:'funkturm',   name:'Funkturm',         icon:'📻', color:'#2ecc71', base:250, g:3.2, max:10, eff:l => `+${l * 35} % mehr Notrufe`},
  {id:'labor',      name:'Labor',            icon:'🧪', color:'#d4af37', base:400, g:3.5, max:10, eff:l => `+${l * 30} % Heldenpunkte`},
];
const TYPES = [
  {name:'Katze im Baum',        icon:'🐱', rew:3,    work:2,  ppl:1},
  {name:'Verkehrsunfall',       icon:'🚗', rew:8,    work:3,  ppl:2},
  {name:'Einbruch',             icon:'🦹', rew:20,   work:4,  ppl:3},
  {name:'Hausbrand',            icon:'🔥', rew:55,   work:6,  ppl:5},
  {name:'Überflutung',          icon:'🌊', rew:160,  work:8,  ppl:8},
  {name:'Schurkenangriff',      icon:'👾', rew:500,  work:10, ppl:15},
  {name:'Meteoriteneinschlag',  icon:'☄️', rew:1800, work:14, ppl:40},
  // ab Version 4.1: Notrufe, die nur in einem bestimmten Viertel vorkommen (d = Viertel-Index)
  {name:'Hai-Alarm',            icon:'🦈', rew:260,   work:8,  ppl:8,   d:5, verb:'Rette Schwimmer bei'},
  {name:'Notlandung',           icon:'🛬', rew:1300,  work:12, ppl:30,  d:6, verb:'Sichere'},
  {name:'Laborexplosion',       icon:'⚗️', rew:6000,  work:14, ppl:45,  d:7, verb:'Hilf bei'},
  {name:'Raketen-Fehlstart',    icon:'🚀', rew:26000, work:17, ppl:90,  d:8, verb:'Verhindere'},
];
const GEAR = [
  {id:'aid',    name:'Erste-Hilfe-Koffer',  icon:'🩹', cost:30,    ws:1, type:1},
  {id:'rope',   name:'Fesselseil',          icon:'🪢', cost:180,   ws:1, type:2},
  {id:'suit',   name:'Löschanzug',          icon:'🧯', cost:900,   ws:2, type:3},
  {id:'jet',    name:'Jetpacks',            icon:'🎒', cost:2500,  ws:2, desc:'Alle Helden fliegen 50 % schneller'},
  {id:'boat',   name:'Rettungsboot',        icon:'🛟', cost:5000,  ws:3, type:4},
  {id:'radio',  name:'Funkhelme',           icon:'🎧', cost:4e4,   ws:3, desc:'+50 % Heldenpunkte'},
  {id:'shield', name:'Energieschild',       icon:'💠', cost:8e4,   ws:4, type:5},
  {id:'grav',   name:'Gravitationsstrahler',icon:'🌀', cost:4e6,     ws:5, type:6},
  // ab Version 4.1 – für die Notrufe der neuen Viertel
  {id:'fins',   name:'Rettungsschwimmer-Set', icon:'🤿', cost:1.2e5, ws:3, type:7},
  {id:'crane',  name:'Tragflächen-Greifer',  icon:'🦾', cost:5e6,   ws:4, type:8},
  {id:'hazmat', name:'Chemie-Schutzanzug',   icon:'🥽', cost:1.5e8, ws:5, type:9},
  {id:'antigrav',name:'Antigrav-Kapsel',     icon:'🛸', cost:3e9,   ws:5, type:10},
  {id:'scanner',name:'Notruf-Scanner',       icon:'📟', cost:3e5,   ws:3, desc:'Notrufe bleiben 50 % länger offen'},
  {id:'drones', name:'Helfer-Drohnen',       icon:'🛰️', cost:2e7,   ws:4, desc:'Anfeuern wirkt doppelt so stark'},
];
const DISTRICTS = [
  {name:'Altstadt',        cost:0,   mult:1,  wall:'#f3dcc0', wall2:'#e2bf9a', roof:'#d9634c'},
  {name:'Hafen',           cost:1.5e3, mult:2,  wall:'#b8cad6', wall2:'#93aabb', roof:'#4f7a99'},
  {name:'Industriegebiet', cost:4e4, mult:4,  wall:'#c9c1b4', wall2:'#a79e90', roof:'#7d756b'},
  {name:'Villenviertel',   cost:1.5e6, mult:8,  wall:'#fff7ea', wall2:'#e9dcc6', roof:'#3f6fb5'},
  {name:'Hochhausviertel', cost:6e7, mult:16, wall:'#b6d3f0', wall2:'#86aed6', roof:'#e8f0f9'},
  // ab Version 4.1 (Index 0–4 bleiben unverändert). Reihenfolge nach Preis: Altstadt → Hafen → Industrie → Strand
  // → Villen → Flughafen → Hochhaus → Uni → Raumfahrt. Strand & Flughafen füllen die großen Lücken der alten Kette,
  // Uni & Raumfahrt verlängern das Spiel nach dem Hochhausviertel.
  {name:'Strandpromenade', cost:4e5,   mult:6,  wall:'#fff1d6', wall2:'#f2d7a8', roof:'#2fb5c9', icon:'🏖️', special:7},
  {name:'Flughafen',       cost:2e7,   mult:12, wall:'#e4e9f0', wall2:'#b9c3d1', roof:'#5b6b84', icon:'✈️', special:8},
  {name:'Uni-Campus',      cost:8e8,   mult:32, wall:'#e9d6c4', wall2:'#c9a98e', roof:'#7a3b3b', icon:'🎓', special:9},
  {name:'Raumfahrtzentrum',cost:1.2e10,mult:64, wall:'#eef2f7', wall2:'#c4ccd8', roof:'#d8452e', icon:'🛰️', special:10},
];
// Icons der alten Viertel (für Menüs)
['🏘️', '⚓', '🏭', '🏡', '🏙️'].forEach((ic, k) => { DISTRICTS[k].icon = ic; });
// Reihenfolge nach Preis (Menü, Aufträge)
const DISTRICT_ORDER = DISTRICTS.map((_, k) => k).sort((a, b) => DISTRICTS[a].cost - DISTRICTS[b].cost);
// Ränge nach geretteten Menschen: [ab Gerettete, Name, Abzeichen]. Jeder Rangaufstieg: Belohnung + dauerhaft +4 % ⭐
const RANKS = [
  [0,      'Nachbarschaftshelfer', '🔰'],
  [25,     'Kiezheld',             '🥉'],
  [100,    'Stadtretter',          '🥈'],
  [400,    'Heldenteam',           '🥇'],
  [1500,   'Schutzschild der Stadt','🛡️'],
  [5000,   'Legenden der Stadt',   '🏅'],
  [15000,  'Superteam',            '🎖️'],
  [50000,  'Beschützer der Welt',  '🌍'],
  [150000, 'Sternenwache',         '🌟'],
  [500000, 'Ewige Legende',        '👑'],
];
// ==== Großeinsätze: brauchen mehrere Helden gleichzeitig (req = nötige normale Notruf-Art, need = Helden)
const BIG = [
  {name:'Massenkarambolage',    icon:'🚧', req:1, need:2, rew:110,    work:9,  ppl:12},
  {name:'Banküberfall',         icon:'🏦', req:2, need:2, rew:280,    work:10, ppl:20},
  {name:'Großbrand',            icon:'🏚️', req:3, need:3, rew:1100,   work:12, ppl:40},
  {name:'Hochhaus-Evakuierung', icon:'🏢', req:3, need:3, rew:1500,   work:14, ppl:60},
  {name:'Brückeneinsturz',      icon:'🌉', req:4, need:3, rew:4200,   work:15, ppl:90},
  {name:'Roboter-Amoklauf',     icon:'🤖', req:5, need:3, rew:13000,  work:16, ppl:150},
  {name:'Asteroidenschauer',    icon:'🌠', req:6, need:3, rew:48000,  work:18, ppl:320},
  // ab Version 4.1 – nur im passenden Viertel (über TYPES[req].d)
  {name:'Fährunglück',          icon:'⛴️', req:7, need:3, rew:2600,   work:14, ppl:70},
  {name:'Flugzeug-Evakuierung', icon:'🛫', req:8, need:3, rew:12000,  work:16, ppl:180},
  {name:'Teilchenbeschleuniger',icon:'⚛️', req:9, need:3, rew:55000,  work:18, ppl:260},
  {name:'Raumstation in Not',   icon:'👩‍🚀', req:10, need:3, rew:240000, work:20, ppl:400},
];
// ==== Helden-Spezialgebiete (Index = Held). types = Notruf-Arten, bei denen der Held Spezialist ist.
// Fertigkeit Stufe 1 (ab Held-Level 5): +60 % Tempo bei diesen Notrufen; Stufe 2 (ab Level 12): +150 % Tempo und +50 % ⭐.
const SKILLS = [
  {name:'Funkenflug',       icon:'⚡', types:[1, 8]},   // Volta: Verkehrsunfall, Notlandung
  {name:'Fels in der Brandung', icon:'🪨', types:[2, 6]}, // Held 1: Einbruch, Meteoriteneinschlag
  {name:'Wellenreiter',     icon:'🌊', types:[4, 7]},   // Aqualis: Überflutung, Hai-Alarm
  {name:'Flammenbändiger',  icon:'🔥', types:[3, 9]},   // Pyra: Hausbrand, Laborexplosion
  {name:'Schallortung',     icon:'🔊', types:[0, 2]},   // Echo: Katze, Einbruch
  {name:'Kälteschock',      icon:'❄️', types:[3, 10]},  // Frostwacht: Hausbrand, Raketen-Fehlstart
  {name:'Zeitlupe',         icon:'⏱️', types:[1, 5]},   // Tempus: Verkehrsunfall, Schurkenangriff
  {name:'Lichtblitz',       icon:'✨', types:[5, 9]},   // Nova
  {name:'Sternenruf',       icon:'🌌', types:[6, 10]},  // Nebula
  {name:'Schattensprung',   icon:'🌑', types:[5, 8]},   // Omen
];
const SKILL_LVL = [0, 5, 12];          // nötiges Helden-Level je Fertigkeitsstufe
const SKILL_SPEED = [1, 1.6, 2.5];     // Tempo-Faktor bei Spezial-Notrufen
const SKILL_PTS = [1, 1, 1.5];         // ⭐-Faktor bei Spezial-Notrufen
// ==== Stadt-Zufriedenheit je Viertel (0–100): Rettungen heben sie, verpasste Notrufe senken sie
const HAPPY = {start: 50, solved: 1, big: 4, boss: 10, missed: -4, bigFailed: -8, bossEscaped: -10, min: 0.9, max: 1.2};
// ==== Schurken-Bosse (eigene Figuren). shape bestimmt die Zeichnung in features.js
const VILLAINS = [
  {name:'Rostkralle',     title:'Schrott-Roboter',    c1:'#8a6d5a', c2:'#ff7a3d', eye:'#ffe14d', shape:'robot'},
  {name:'Madame Nebel',   title:'Nebelhexe',          c1:'#5b3fb8', c2:'#c7a6ff', eye:'#7dffb0', shape:'witch'},
  {name:'Krakon',         title:'Schrecken des Hafens',c1:'#1f8f86', c2:'#7af0c8', eye:'#ff4d6d', shape:'kraken'},
  {name:'Baron Donnerbart',title:'Sturmlord',         c1:'#36406b', c2:'#ffd23f', eye:'#9ff3ff', shape:'storm'},
  {name:'Gumbo',          title:'Der Schleimkönig',   c1:'#6bbf3a', c2:'#c6ff6b', eye:'#ffffff', shape:'slime'},
  {name:'Dr. Zwielicht',  title:'Meister der Schatten',c1:'#23233a', c2:'#ff3d8b', eye:'#ff3d8b', shape:'shadow'},
];
// ==== Erfolge: einmalige Meilensteine. Belohnung = rew × Grundwert (siehe features.js) + dauerhaft +2 % ⭐
const ACHIEVEMENTS = [
  {id:'first',   icon:'🚨', name:'Erster Einsatz',        desc:'Löse deinen ersten Notruf',            stat:'solved',  goal:1,     rew:5},
  {id:'s50',     icon:'📟', name:'Dauereinsatz',          desc:'Löse 50 Notrufe',                      stat:'solved',  goal:50,    rew:10},
  {id:'s500',    icon:'📞', name:'Heißer Draht',          desc:'Löse 500 Notrufe',                     stat:'solved',  goal:500,   rew:20},
  {id:'s5000',   icon:'☎️', name:'Die Stadt ruft',        desc:'Löse 5.000 Notrufe',                   stat:'solved',  goal:5000,  rew:40},
  {id:'cat',     icon:'🐱', name:'Katzenflüsterer',       desc:'Rette 50 Katzen',                      stat:'type0',   goal:50,    rew:10},
  {id:'car',     icon:'🚗', name:'Abschleppdienst',       desc:'Hilf bei 50 Verkehrsunfällen',         stat:'type1',   goal:50,    rew:12},
  {id:'thief',   icon:'🦹', name:'Diebesfänger',          desc:'Stoppe 50 Einbrüche',                  stat:'type2',   goal:50,    rew:15},
  {id:'fire',    icon:'🔥', name:'Feuerwehr in Person',   desc:'Lösche 50 Hausbrände',                 stat:'type3',   goal:50,    rew:20},
  {id:'p1k',     icon:'👥', name:'Tausend Dank',          desc:'Rette 1.000 Menschen',                 stat:'rescued', goal:1000,  rew:15},
  {id:'p100k',   icon:'🏟️', name:'Ganze Stadien',         desc:'Rette 100.000 Menschen',               stat:'rescued', goal:1e5,   rew:40},
  {id:'big1',    icon:'🚧', name:'Teamwork',              desc:'Schließe einen Großeinsatz ab',        stat:'big',     goal:1,     rew:10},
  {id:'big25',   icon:'🏢', name:'Katastrophenschutz',    desc:'Schließe 25 Großeinsätze ab',          stat:'big',     goal:25,    rew:30},
  {id:'boss1',   icon:'👊', name:'Schurkenschreck',       desc:'Besiege deinen ersten Schurken',       stat:'boss',    goal:1,     rew:15},
  {id:'boss10',  icon:'🏆', name:'Erzfeind',              desc:'Besiege 10 Schurken',                  stat:'boss',    goal:10,    rew:35},
  {id:'team5',   icon:'🦸', name:'Fünf für die Stadt',    desc:'Habe 5 Helden im Team',                stat:'heroes',  goal:5,     rew:20},
  {id:'team10',  icon:'🦸‍♀️', name:'Volle Besetzung',      desc:'Habe alle 10 Helden im Team',          stat:'heroes',  goal:10,    rew:50},
  {id:'rooms',   icon:'🏗️', name:'Bauherr',               desc:'Baue alle 7 Räume',                    stat:'roomsBuilt', goal:7,  rew:20},
  {id:'gear',    icon:'🧰', name:'Voll ausgerüstet',      desc:'Kaufe die ganze Ausrüstung',           stat:'gearOwned', goal:14,   rew:35},
  {id:'city',    icon:'🏙️', name:'Die ganze Stadt',       desc:'Schütze 5 Viertel',                    stat:'districts', goal:5,   rew:40},
  {id:'lvl10',   icon:'🏋️', name:'Topform',               desc:'Trainiere einen Helden auf Stufe 10',  stat:'maxLvl',  goal:10,    rew:25},
  {id:'mio',     icon:'💫', name:'Sternenregen',          desc:'Sammle insgesamt 1 Mio ⭐',            stat:'total',   goal:1e6,   rew:30},
  {id:'mrd',     icon:'🌌', name:'Galaktisch',            desc:'Sammle insgesamt 1 Mrd ⭐',            stat:'total',   goal:1e9,   rew:60},
  {id:'quest10', icon:'📜', name:'Zuverlässig',           desc:'Erledige 10 Aufträge',                 stat:'quests',  goal:10,    rew:15},
  {id:'quest50', icon:'📚', name:'Auftragsprofi',         desc:'Erledige 50 Aufträge',                 stat:'quests',  goal:50,    rew:40},
  {id:'era1',    icon:'⏳', name:'Neue Ära',              desc:'Starte eine neue Ära',                 stat:'era',     goal:1,     rew:30},
  // ab Version 4.1
  {id:'city9',   icon:'🗺️', name:'Metropole',             desc:'Schütze alle 9 Viertel',               stat:'districts', goal:9,   rew:60},
  {id:'beach',   icon:'🦈', name:'Haifischflüsterer',     desc:'Rette 25 Schwimmer beim Hai-Alarm',    stat:'type7',   goal:25,    rew:20},
  {id:'plane',   icon:'🛬', name:'Sanfte Landung',        desc:'Sichere 25 Notlandungen',              stat:'type8',   goal:25,    rew:30},
  {id:'rocket',  icon:'🚀', name:'Houston, alles gut',    desc:'Verhindere 10 Raketen-Fehlstarts',     stat:'type10',  goal:10,    rew:50},
  {id:'cheer',   icon:'📣', name:'Lautester Fan',         desc:'Feuere deine Helden 200-mal an',       stat:'cheers',  goal:200,   rew:15},
  {id:'skill',   icon:'🎓', name:'Meisterklasse',         desc:'Bringe eine Fertigkeit auf Stufe 2',   stat:'maxSkill', goal:2,    rew:30},
  {id:'happy',   icon:'😊', name:'Glückliche Stadt',      desc:'Bringe ein Viertel auf 100 % Zufriedenheit', stat:'maxHappy', goal:100, rew:25},
];
// ==== Neue Ära (Prestige)
const ERA = {minTotal: 1e8, fameDiv: 1e7, fameBonus: 0.10};
const GAME_VERSION = '4.1';
const SAVE_KEY = 'herotycoon_v2';           // NIEMALS ändern – sonst ist der Spielstand weg
const BACKUP_KEY = SAVE_KEY + '_backup';     // automatische Sicherung (einmal pro Tag/Version)
const SAVE_KEYS = [SAVE_KEY, 'herotycoon_audio', 'ht_settings', 'ht_iosHint']; // gehören zum Export

