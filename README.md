# Overcut

A 3D open-wheel racing game that runs in the browser. Open `index.html`; there is nothing to install or build.
The rules are inspired by 2026-style single-seaters. All teams, drivers, circuits and brands are invented.

## What is in it

- 22 cars, 11 teams and six circuits: Porto Sereia (coast), Kaldmoor (forest), Halcyon Quay (night streets), Qasr Veyl (desert), Passo Vetrano (alpine), Costa Luma (tropical)
- Qualifying and race weekends, single races, time attack with a ghost car, and a six-round season with team standings and car upgrades
- Changing weather: the track floods and dries, and slicks, intermediates and wets each have their window
- Breakdowns, yellow flags and a virtual safety car
- Rewind (five a race), sector times, wing setup, and rivals that can adapt to your results
- Grid intro, replays with trackside cameras, cockpit view, rear-view mirror, spoken engineer radio
- Active aero: open the wings on marked straights; they close when you brake
- Hybrid power: spend battery with Boost, recover it by braking and lifting
- Overtake boost, earned by being within one second of the car ahead at the last corner
- Tyre wear, pit stops, wing damage, slipstream, track limits, penalties
- Keyboard, gamepad and touch, four cameras, driving assists

## Controls

| Key | Action |
| --- | --- |
| Arrows or WASD | Drive |
| Space | Open the wings |
| Shift | Boost |
| E | Overtake |
| P | Request or cancel a pit stop |
| 1 to 5 | Next tyres: soft, medium, hard, intermediate, wet |
| F | Rewind 7 seconds |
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
| `js/carmodel.js`, `js/world.js`, `js/fx.js` | Cars, scenery, particles |
| `js/post.js` | HDR rendering: bloom, speed blur, grade, lens rain, mirror |
| `js/audio.js` | Synthesised sound |
| `js/ui.js`, `js/main.js` | Menu, HUD, input, cameras, session flow |

To add a circuit, append corner points `[x, z, radius]` to `TRACKS` in `js/data.js`.

`test/run.sh` runs full races without graphics and checks that a keyboard-style driver can lap every circuit (needs Node).

three.js r149 is included in `lib/` under its MIT licence. The menu fonts load from Google Fonts and fall back to system fonts offline.
