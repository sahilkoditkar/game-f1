# Overcut

A 3D open-wheel racing game that runs in the browser. Open `index.html`; there is nothing to install or build.
The rules are inspired by 2026-style single-seaters. All teams, drivers, circuits and brands are invented.

## What is in it

- 22 cars, 11 teams and three circuits: Porto Sereia (coast), Kaldmoor (forest), Halcyon Quay (night streets)
- Qualifying and race weekends, single races, a three-round championship, and time attack with a ghost car
- Active aero: open the wings on marked straights; they close when you brake
- Hybrid power: spend battery with Boost, recover it by braking and lifting
- Overtake boost, earned by being within one second of the car ahead at the last corner
- Tyre wear, pit stops, wing damage, slipstream, track limits, penalties, rain
- Keyboard, gamepad and touch, four cameras, driving assists

## Controls

| Key | Action |
| --- | --- |
| Arrows or WASD | Drive |
| Space | Open the wings |
| Shift | Boost |
| E | Overtake |
| P | Request or cancel a pit stop |
| 1 / 2 / 3 | Next tyres: soft, medium, hard |
| C / V | Camera, look back |
| R | Return to the track |
| Esc / M | Pause, mute |

## Code

| File | Role |
| --- | --- |
| `js/data.js` | Teams, drivers, circuits, tyres, difficulty |
| `js/track.js` | Circuit geometry, racing line, speed profile |
| `js/physics.js` | Car handling, collisions, computer drivers |
| `js/race.js` | Lights, laps, timing, pits, penalties, results |
| `js/carmodel.js`, `js/world.js`, `js/fx.js` | Everything drawn |
| `js/audio.js` | Synthesised sound |
| `js/ui.js`, `js/main.js` | Menu, HUD, input, cameras, session flow |

To add a circuit, append corner points `[x, z, radius]` to `TRACKS` in `js/data.js`.

`test/run.sh` runs full races without graphics and checks that a keyboard-style driver can lap every circuit (needs Node).

three.js r149 is included in `lib/` under its MIT licence. The menu fonts load from Google Fonts and fall back to system fonts offline.
