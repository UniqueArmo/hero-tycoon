# Architektur – Hero Tycoon

Reines HTML/JS/Canvas ohne Build-Schritt. Alle Skripte sind normale `<script>`-Dateien mit globalen
Namen und werden in dieser Reihenfolge geladen (siehe index.html):

| Datei | Besitzer (Agent) | Inhalt / wichtige globale Namen |
|---|---|---|
| core.js | Koordinator | `Game.on(ev, fn)`, `Game.emit(ev, data)`, `Game.tapHandlers[]`, `clamp`, `$`, `fmt`, `fmtS` |
| data.js | Gameplay | `RECRUIT, ROOMS, TYPES, GEAR, DISTRICTS, RANKS, SAVE_KEY` |
| art.js | Helden & Effekte | `HEROES` (Aussehen), `portraitSVG(i, locked)`, `shade(hex, p)` |
| map.js | Stadt-Grafik | `N, C, TW, TH, iso(gx,gy)`, `tiles[gy][gx]`, `objects[]`, `HQ_SLOTS`, `buildMap()`, `cars`, `spawnCars()` |
| logic.js | Gameplay | `S` (Spielstand), `load/save`, `rt[]` (Helden-Laufzeit), `incidents[]`, `HQ_POS`, `dispatch`, `tick(dt, visual)`, Kauf-Funktionen |
| fx.js | Helden & Effekte | `FX.drawWorld`, `FX.drawScreen`, `FX.drawHero`, `FX.drawIncidentWorld`, `burstAt`, `pops`, `parts` |
| incidents.js | Gameplay | `drawIncidents(ctx, dt)` – Notruf-Blasen + Tutorial-Hinweis (Bildschirm) |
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
| `drawWorld` | `{ctx, dt}` | jedes Bild, Welt-Koordinaten aktiv (nach Gebäuden) |
| `drawScreen` | `{ctx, dt}` | jedes Bild, Bildschirm-Koordinaten (ganz oben) |

## Notruf-Objekt (`incidents[]`)

`{gx, gy, d, type, life, maxLife, hero (-1 = frei), born}` – der Gameplay-Agent darf Felder ergänzen
(z. B. für Großeinsätze), muss sie aber hier dokumentieren.

## Held zur Laufzeit (`rt[i]`)

`{st: idle/out/work/back, x, y (Raster, Kommazahl), fx, fy, tx, ty, t, dur, inc}`
