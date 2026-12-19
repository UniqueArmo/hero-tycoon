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

## Version 4.1 – Vertrag für die größere Karte

- Neue Viertel werden **hinten an `DISTRICTS` angehängt** (Index 0–4 bleiben unverändert!):
  5 = Strandpromenade, 6 = Flughafen, 7 = Uni-Campus, 8 = Raumfahrtzentrum.
- `data.js` (Gameplay) liefert dafür `name, cost, mult, wall, wall2, roof` (+ evtl. weitere Spielfelder).
  `map.js/render.js` (Karte) bestimmen Lage (`districtOf`) und Aussehen; das Zentrum der Karte bleibt die Zentrale.
- `N`/`C` dürfen größer werden. Alles Laufzeit-Relevante leitet sich von `C` ab (`HQ_POS`, `HQ_SLOTS`).
- **Spielstand ist heilig:** `SAVE_KEY` bleibt `herotycoon_v2`. Laden nur ergänzend (fehlende Felder = Standardwert,
  `S.districts` wird auf `DISTRICTS.length` mit `false` aufgefüllt). Niemals localStorage leeren oder einen
  geladenen Stand durch einen frischen ersetzen, wenn das Laden fehlschlägt.

## Version 4.1 – Gameplay & UI (Nachträge)

**data.js**: `GAME_VERSION` (= `UI_VERSION`), `BACKUP_KEY`, `SAVE_KEYS` (Schlüssel für Export), `DISTRICT_ORDER` (Viertel nach Preis),
`DISTRICTS[k].icon`, `DISTRICTS[k].special` (Viertel-Notruf-Art). `TYPES[k].d` = Notruf-Art kommt **nur** in Viertel `d` vor
(7 Hai-Alarm/Strand, 8 Notlandung/Flughafen, 9 Laborexplosion/Uni, 10 Raketen-Fehlstart/Raumfahrt), `TYPES[k].verb` (Auftragstext).
Neue `GEAR` (hinten): `fins, crane, hazmat, antigrav` (schalten 7–10 frei), `scanner` (Notrufe +50 % länger), `drones` (Anfeuern ×2).
Neue `BIG` 7–10 (nur im passenden Viertel). `SKILLS[i]` (Spezialgebiet je Held), `SKILL_LVL`, `SKILL_SPEED`, `SKILL_PTS`, `HAPPY`.

**logic.js**
- Speichern: `SaveGuard {blocked, reason, rescueKey, loaded, backedUp}`. `save()` schreibt nichts, solange `blocked`.
  `load()` → bei unlesbarem Stand Kopie nach `herotycoon_v2_rescue_<datum>` und `blocked = true` (nie überschreiben).
  `mergeSave(d)` mischt jeden alten Stand ergänzend ein. Ein frisch begonnener Stand überschreibt nie einen größeren gespeicherten.
  `autoBackup` (einmal pro Tag/Version) → `herotycoon_v2_backup` (+ `_info`, vorige → `_backup_prev`).
  `listBackups()`, `safetyCopy(tag)` (`_before_import`, `_before_reset`, `_before_restore`), `restoreSave(key)`, `resetSave()`,
  `exportCode()` (`HT1-` + Base64-JSON aller `SAVE_KEYS`), `parseCode(code)`, `importCode(parsed)`, `isFreshState()`.
  Nach `restoreSave/resetSave/importCode` ist Speichern blockiert → die UI lädt die Seite neu.
- `S.happy[d]` (0–100, Start 50) – Zufriedenheit je Viertel, `happyOf`, `happyMult` (×0,9 … ×1,2), `addHappy`.
- `S.heroes[i].sk` (0–2) – Fertigkeitsstufe. `isSpecial(i, t)`, `skillLvl`, `skillCost`, `skillReady`, `buySkill(i)` (Ereignis `buy` mit `kind: 'skill'`).
  `freeHero(t)` bevorzugt Spezialisten. `workTime`/`reward` berücksichtigen Fertigkeit und Zufriedenheit.
- `S.stats.cheers`, `cheer(inc)` – Anfeuern (−8 % Restzeit, mit Drohnen −16 %).
- `typeGear(t)` (Ausrüstung vorhanden) vs. `typeUnlocked(t)` (Ausrüstung **und** Viertel). `unitValue()` = zweitbeste freigeschaltete Art.
- Einstieg: solange `S.solved < 10`, kommen Notrufe nah an der Zentrale. `distBoost()` begrenzt den Notruf-Zuwachs durch Viertel.

**Ereignisse (neu)**: `cheer {inc, hero}` – Spieler hat einen arbeitenden Helden angefeuert. `buy` kann `kind: 'skill'` (`hero`, `level`) haben.

**Notruf-Objekt**: zusätzliche (Bildschirm-)Felder `_vis` (Gebäude sichtbar?), `_sx/_sy` (Blasenmitte, eingeklemmt) – von incidents.js gesetzt.
`bubbles[]` enthält jetzt auch laufende Einsätze (`busy: true`) – Tipp darauf = anfeuern.

**incidents.js**: `safeArea()` (freie Fläche: `top` unter HUD, `dockR/dockTop` Leiste, `right` Panel/Werkzeugspalte), `onScreen`, `clampBubble`.
Blasen werden nie unter HUD/Leiste gezeichnet; Notrufe außerhalb → Randpfeile (features.js, max. 4 + Großeinsätze + Schurke).

**ui.js**: Räume auf der Karte – `roomAt(x, y)`, `roomScreen(k, z)`, `openRoomPop(k)` (Kontextfenster `#roomPop`, bleibt offen, folgt der Kamera).
Einstellungen „💾 Spielstand“: Export/Import/Sicherung wiederherstellen/Zurücksetzen (doppelt bestätigt). `initStart()` wird von main.js **nach** `load()` aufgerufen.
iPhone-Anleitung: Knopf „📋 Spielstand kopieren“; Startbildschirm mit leerem Stand: „📥 Spielstand-Code einfügen“.
`#modal` liegt jetzt über dem Startbildschirm (z-index 70).

**Offen (für die Karte)**: `HQ_SLOTS` hat 7 Plätze – neue Räume gibt es deshalb in 4.1 nicht. Falls später Räume dazukommen,
braucht die Zentrale weitere Slots (Index = ROOMS-Index).

## Version 4.2 – Vertrag „Städte/Welten“ (Koordinator)

Ziel: Stadt 1 (Heldenstadt) wird so groß wie möglich. Später schaltet man **Stadt 2 „Neo-Luna“ (Mondkolonie im Weltall)** frei:
dort beginnt der Tycoon-Loop von vorn – mit Start-Multiplikator, aber alles ist von Anfang an teurer. Man kann zwischen den Städten wechseln.

**Aufteilung**
- Gameplay (data.js, logic.js, features.js, incidents.js, ui.js, style.css, features.css, index.html, sw.js, audio.js, main.js):
  - `WORLDS = [{id, name, icon, mult, costMult, unlock…}, …]` in data.js. `S.world` = aktive Stadt (0/1).
  - Pro Stadt eigener Fortschritt (Räume, Ausrüstung, Viertel, Zufriedenheit …). Der bisherige Spielstand IST Stadt 1 –
    alte Stände müssen ohne Verlust laden (`SAVE_KEY` bleibt `herotycoon_v2`, nur ergänzen).
  - Das globale Array `DISTRICTS` (9 Einträge, Index = Lage) wird beim Stadtwechsel **an Ort und Stelle** neu befüllt
    (gleiche Felder `name, cost, mult, wall, wall2, roof, icon`), ebenso ggf. `TYPES`/`GEAR`. Danach ruft Gameplay `loadWorld(w)` auf.
  - Stadt-2-Viertel (Index = gleiche Lage wie in Stadt 1): 0 Kuppelstadt (Zentrum), 1 Raumhafen, 2 Erzminen, 3 Biogärten,
    4 Neon-Türme, 5 Kratersee-Resort, 6 Shuttle-Bahnhof, 7 Forschungsakademie, 8 Sternentor.
- Karte (map.js, render.js, fx.js):
  - `loadWorld(w)`: baut `tiles/objects/cars/…` für Stadt w neu, setzt Kamera auf die Zentrale, verwirft Kacheln. Muss auch
    funktionieren, bevor Gameplay fertig ist (Standard `w = 0`); `MAP_WORLD` = aktuell geladene Stadt.
  - Zeichnet beide Städte. `N`, `C`, `HQ_SLOTS`, `HQ_POS`-Ableitung bleiben gültig (HQ in der Mitte, 7 Raum-Slots in beiden Städten).
  - Unbekannte Notruf-Arten → generischer Effekt (existiert).
- Laufzeitdaten (`incidents`, `rt`, Boss) werden beim Stadtwechsel von Gameplay geleert/zurückgesetzt.
- Knöpfe: `taps.js` (Koordinator) macht `#tools button, #dock button, #panel header button, .q-btn` tippsicher – dort keine eigenen
  pointer-Handler ergänzen, einfach `onclick` nutzen.
