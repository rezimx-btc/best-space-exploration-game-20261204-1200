[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/rezimx-btc/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/rezimx-btc/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# Starfall Survey — Explore the Kestrel Reach

Pilot a survey ship across the named star cluster of the Kestrel Reach. A complete,
playable browser game: canvas rendering, seeded procedural missions, no network,
no external assets.

## What you fly

- **9 named missions** across 9 zones of the Reach:
  1. First Light — survey 3 beacons in the Verdant Belt
  2. Ice Haul — mine 40 ice ore in the Frostbite Field
  3. Distress Call — rescue 3 crew pods at the derelict SS Meridian
  4. Stormfront — scan 4 solar anomalies in the Helios Corridor
  5. Relic Run — salvage 3 relic caches in The Hollow (gravity well!)
  6. Crystal Deep — mine 60 shard crystal in the Shard Maze
  7. Blackout Rescue — rescue 4 crew in the sensor-dead Umbra Nebula
  8. The Long Haul — survey 5 beacons in the Outer Reaches on one tank
  9. Heart of the Reach — scan the Anomaly Core itself
- **3 ships to unlock**: SSV Kestrel (balanced survey cutter), SSV Mule (heavy miner),
  SSV Dart (fast scout) — each with different hull, fuel, thrust, scanner and cargo.
- **18 refits**: fuel tanks, hull plating, heat sinks, ion thrusters, scanner arrays,
  mining lasers, shields, cargo racks, fuel scoop, gyro stabiliser, auto-dock assist.
- **Real systems**: fuel burn, hull damage from asteroid impacts and overheating,
  heat build-up in solar flares, gravity-well pull, fuel depots, ore cargo limits.
- **Graded dockings**: finish every objective, then dock at the home station slowly —
  S/A/B/C grade from time, hull and fuel left, with credit bonuses.
- **Career log**: credits, best grades per mission, crew rescued, ore mined.
- Minimap, pause/restart, keyboard + mouse controls, procedural WebAudio engine hum,
  scan pings and chimes. Deterministic seeded generation — the same mission always
  builds the same field.

## How to run

Open `game/index.html` in any desktop browser, or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/game/index.html
```

## Controls

| Key | Action |
| --- | ------ |
| W / ↑ | Main thruster (burns fuel, builds heat) |
| A / D | Rotate |
| S / ↓ | Retro brake |
| SPACE | Mining laser (hold near an ore rock) |
| E | Scan pulse (pings anomalies and beacons) |
| P | Pause |
| M | Mute |
| Esc | Back to the star map |
| Mouse | All menus and buttons |

## How a mission plays

Click a mission on the star map to launch. Fly to the objectives (beacons, ore rocks,
pods, anomalies, caches) — hold position near beacons/anomalies to lock the scan,
hold SPACE near ore rocks to mine, touch drifting pods to rescue them. When every
objective is done, return to the home station ring and dock **slowly** (under the
speed limit on the HUD). Earn credits, spend them in the Hangar on ships and refits.

## Build / verify

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` into
`$MAKEFUN_OUTPUT_DIR` (default `./output`) and writes a deterministic `dossier.json`
(file lists with byte sizes and sha256, screenshot dimensions). Two runs produce
byte-identical output:

```sh
node main.ts
```

## Screenshots

See `screenshots/` — title screen, star map, live gameplay, and a graded
mission-complete screen, all captured from the running game.
