# Architektur – Hero Tycoon

Reines HTML/JS/Canvas ohne Build-Schritt. Alle Skripte sind normale `<script>`-Dateien mit globalen
Namen und werden in dieser Reihenfolge geladen (siehe index.html):

| Datei | Besitzer (Agent) | Inhalt / wichtige globale Namen |
|---|---|---|
| core.js | Koordinator | `Game.on(ev, fn)`, `Game.emit(ev, data)`, `Game.tapHandlers[]`, `clamp`, `$`, `fmt`, `fmtS` |
| data.js | Gameplay | `RECRUIT, ROOMS, TYPES, GEAR, DISTRICTS, RANKS` (`[ab, Name, Abzeichen]`), `BIG, VILLAINS, ACHIEVEMENTS, ERA, SAVE_KEY` |
| art.js | Helden & Effekte | `HEROES` (Aussehen), `portraitSVG(i, locked)`, `shade(hex, p)` |
| map.js | Stadt-Grafik | `N, C, TW, TH, iso(gx,gy)`, `tiles[gy][gx]`, `objects[]`, `HQ_SLOTS`, `buildMap()`, `cars`, `spawnCars()` |
| logic.js | Gameplay | `S` (Spielstand), `load/save`, `rt[]` (Helden-Laufzeit), `incidents[]`, `boss`, `HQ_POS`, `dispatch`, `needsHero`, `tick(dt, visual)`, `spawnBig`, `spawnBoss`, `tapBoss`, `newEra`, `canNewEra`, `eraFameGain`, `rankIndex`, `rankName`, `bonusMult`, `unitValue`, `heroPower`, Kauf-Funktionen |
| fx.js | Helden & Effekte | `FX.drawWorld`, `FX.drawScreen`, `FX.drawHero`, `FX.drawIncidentWorld`, `burstAt`, `pops`, `parts` |
| incidents.js | Gameplay | `drawIncidents(ctx, dt)` – Notruf-Blasen, Großeinsatz-Blasen („1/3 🦸“) + Tutorial-Hinweise (Bildschirm), `rrect()` |
| features.js (+ features.css) | Gameplay | Schurken zeichnen (`drawVillain`) & antippen, Rand-Pfeile, Aufträge/Erfolge/Ränge/Ära-Fenster (`#q-btn`, `#q-win`, `#q-banner`, CSS-Präfix `q-`), `featTick`, `openQuests(tab)` |
| render.js | Stadt-Grafik | Kamera (`cam, zoom, W, H, dpr, time`), `resize`, `toScreen`, `draw(dt)`, Gebäude/Boden/Zentrale |
| ui.js | UI | HUD, Panel, Tabs, Toasts, Modal, Eingabe (Ziehen/Zoomen/Tippen) |
| audio.js | Sound | `Sound.play(name)`, Musik (WebAudio, alles synthetisch erzeugt) |
| main.js | Koordinator | Start, Offline-Nachholen, Spielschleife |

## Regeln für alle Agenten

- Nur die **eigenen Dateien** bearbeiten. Neue eigene Dateien sind erlaubt; dann kurz melden, wo das `<script>` in index.html hin soll (der Koordinator trägt es ein).
- Module sprechen über **Ereignisse** miteinander, nicht über direkte Aufrufe in fremde Dateien.
- Keine fertigen Grafiken/Assets aus dem Internet – alles selbst gezeichnet (Canvas/SVG) bzw. synthetisch (Sound).
- Keine echten Marvel/DC-Figuren.
- Optik: sauber, weich, nicht blockig. Querformat-Handy (z. B. 844×390), iPhone Safari muss laufen
  (kein `ctx.filter`, `roundRect` nur mit Fallback).
- Nicht committen/pushen – das macht der Koordinator.

## Ereignisse (Game.emit)

| Ereignis | Daten | Wann |
|---|---|---|
| `spawn` | `{inc}` | neuer Notruf |
| `dispatch` | `{inc, hero, manual}` | Held losgeschickt |
| `arrive` | `{inc, hero}` | Held am Einsatzort |
| `solved` | `{inc, hero, value}` | Notruf gelöst |
| `missed` | `{inc}` | Notruf verfallen |
| `nohero` | `{full, recruit?}` | kein Held frei / kein Platz |
| `poor` | `{cost}` | zu wenig Heldenpunkte |
| `buy` | `{kind: room/recruit/train/gear/district, …}` | etwas gekauft |
| `bigSpawn` | `{inc}` | Großeinsatz erscheint (kein zusätzliches `spawn`) |
| `bigJoin` | `{inc, hero, n}` | weiterer Held für Großeinsatz losgeschickt (zusätzlich zu `dispatch`) |
| `bigStart` | `{inc}` | ganzes Team vor Ort – Arbeit beginnt |
| `bigSolved` | `{inc, value, team}` | Großeinsatz geschafft (vorher kommt auch `solved` mit `big: true`, `hero` = erster Held) |
| `bigFailed` | `{inc}` | Großeinsatz verfallen, weil das Team nicht rechtzeitig komplett war (vorher kommt `missed`) |
| `bossSpawn` | `{boss}` | Schurke taucht auf |
| `bossHit` | `{boss, dmg, tap}` | Schurke per Tipp getroffen |
| `bossDefeated` | `{boss, value}` | Schurke besiegt (⭐ schon gutgeschrieben) |
| `bossEscaped` | `{boss}` | Zeit abgelaufen, Schurke entkommt |
| `questDone` | `{quest}` | Auftrag erfüllt (Belohnung wartet im Fenster) |
| `questClaim` | `{quest, value}` | Auftragsbelohnung abgeholt |
| `achievement` | `{ach, value}` | Erfolg freigeschaltet (⭐ gutgeschrieben, +2 % Dauerbonus) |
| `rankUp` | `{rank, name, value}` | neuer Rang (⭐ gutgeschrieben, +4 % Dauerbonus) |
| `prestige` | `{era, fame, gain}` | Neue Ära gestartet – `S` wurde ersetzt, UI sollte neu zeichnen |

Bei `dispatch`/`arrive` kann `inc` auch der Schurke sein (`inc.boss === true`, hat ebenfalls `gx, gy, d, type`).
| `drawWorld` | `{ctx, dt}` | jedes Bild, Welt-Koordinaten aktiv (nach Gebäuden) |
| `drawScreen` | `{ctx, dt}` | jedes Bild, Bildschirm-Koordinaten (ganz oben) |

## Notruf-Objekt (`incidents[]`)

`{gx, gy, d, type, life, maxLife, hero (-1 = frei), born}` – der Gameplay-Agent darf Felder ergänzen,
muss sie aber hier dokumentieren.

**Großeinsatz** (zusätzliche Felder): `big: true`, `bi` (Index in `BIG`), `need` (2–3 Helden), `team[]` (Helden-Indizes,
in Reihenfolge des Losschickens), `prog` (0…1 Fortschritt, läuft erst, wenn alle `need` Helden vor Ort sind).
`type` = `BIG[bi].req` (passende normale Notruf-Art, z. B. für Effekte/Sound). `hero` = `team[0]` sobald der erste Held
unterwegs ist (sonst -1) – **Achtung:** ein Großeinsatz mit `hero >= 0` kann trotzdem noch Helden brauchen; frei ist er,
solange `needsHero(inc)` wahr ist. `life` läuft nur, solange das Team unvollständig ist. Helden am Großeinsatz:
`rt[i].st === 'work'`, `rt[i].t = inc.prog`, `rt[i].dur = 1`.

## Schurke (`boss`, global in logic.js, sonst `null`)

`{boss: true, v (Index in VILLAINS), name, lvl, d, type: 5, x, y (Raster, Kommazahl, wandert), gx, gy (gerundet),
hp, max, life, maxLife, team[] (Helden), hitT (Treffer-Blitz), value (⭐-Belohnung), sx, sy, sr (Bildschirm-Trefferfläche)}`.
Helden am Schurken: `rt[i].inc === boss`, kreisen um ihn (`st: 'work'`). Zeichnung in features.js (`drawWorld`/`drawScreen`).

## Held zur Laufzeit (`rt[i]`)

`{st: idle/out/work/back, x, y (Raster, Kommazahl), fx, fy, tx, ty, t, dur, inc}` (`inc` kann ein Notruf, ein Großeinsatz oder der Schurke sein)

## Spielstand `S` – neue Felder (Version 3, mit Standardwerten für alte Spielstände)

`stats {byType[7], big, boss, taps, quests}`, `quests[]` (3 aktive Aufträge `{id, kind, k, goal, base, rew, done}`), `qn`, `qSwap`,
`ach {id: true}`, `rankIdx` (höchster belohnter Rang), `era`, `fame` (Ruhm, +10 % ⭐ je Punkt), `eraTotal` (⭐ dieser Ära), `bossLvl`.
`ptsMult()` enthält jetzt den Dauerbonus `bonusMult()` aus Erfolgen, Rängen und Ruhm.

## Nachträge (Version 4.0)

- **ui.js**: Ereignis `start` (Tipp auf „Spielen“), `tap()` gibt true zurück, `modal(html, cls)`. Einstellungen in `ht_settings`, iPhone-Hinweis in `ht_iosHint`.
- **sw.js**: Service Worker (Netz zuerst, Cache offline). Bei jedem Release `CACHE` in sw.js und `UI_VERSION` in ui.js erhöhen.
- **render.js**: `City` (`frame`, `invalidate`, `nightAmt`, `hqH`, `stats`), `invalidateCity()`, `DAY_LEN`, `NIGHT_T`. Statisches wird als 512-px-Kacheln pro Zoomstufe vorgerendert; nach Änderungen an der Stadt `invalidateCity()` aufrufen.
- **map.js**: zusätzlich `smokers`, `beacons`, `fountains`, `peds`, `boats`, `CPAL`, `cpick`; Flächenart `plaza`.
- **fx.js**: private Hilfsfelder am Notruf `_road`, `_boom`.
- **audio.js**: Klang `click`; weitere Gameplay-Ereignisse sind auf vorhandene Klänge gelegt.
