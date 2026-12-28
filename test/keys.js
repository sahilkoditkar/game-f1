// A clumsy on/off keyboard driver with 0.1 s reactions: node test/keys.js   Checks the player's car is controllable.
const fs = require('fs'), path = require('path');
for (const f of ['data', 'track', 'physics', 'race']) (0, eval)(fs.readFileSync(path.join(__dirname, '../js/' + f + '.js'), 'utf8'));
const DT = 1 / 90, { clamp, lerp } = G; let bad = 0; const only = process.argv[2];
for (const def of G.TRACKS) if (!only || only === def.id) for (const wet of [false, true]) {
  const T = G.buildTrack(def), r = new G.Race({ track: T, laps: 99, mode: 'trial', level: 'pro', weather: wet ? 'wet' : 'dry', grid: [0], player: 0, tyre: 'S', assists: { tc: true }, seed: 1 }), c = r.me;
  let steer = 0, hold = { l: 0, thr: 0, brk: 0 }, next = 0, wide = 0, hits = 0, laps = [], vmax = 0;
  while (r.t < 400 && laps.length < 3) {
    if (r.t >= next) { next = r.t + 0.1; // decide which keys to press
      const v = Math.max(8, c.v), a = T.at(c.s + 8 + v * 0.36, T.line[Math.floor((c.s + 8 + v * 0.36) / T.ds) % T.N] * 0.75), px = a.x - c.x, pz = a.z - c.z;
      const k = 2 * (px * Math.cos(c.h) - pz * Math.sin(c.h)) / (px * px + pz * pz), need = Math.sign(k) * Math.min(1, Math.abs(k) / c.kMax) ** (1 / 1.35);
      hold.l = need > steer + 0.12 ? 1 : need < steer - 0.12 ? -1 : Math.abs(need) > 0.3 ? Math.sign(need) : 0;
      const g = (wet ? 0.8 : 0.9), t = T.prof[Math.floor((c.s + v * 0.1) / T.ds) % T.N] * g; let b = 0; for (let d = 10; d < 170; d += 10) { const p = T.prof[Math.floor((c.s + d) / T.ds) % T.N] * g; if (v * v > p * p + 2 * (wet ? 15 : 24) * d) b = 1; }
      hold.brk = b; hold.thr = !b && v < t ? 1 : 0; }
    const w = hold.l, rt = w === 0 ? 6.5 : w * steer < 0 ? 8 : lerp(4.2, 2.5, clamp(c.v / 80, 0, 1)); steer += clamp(w - steer, -DT * rt, DT * rt);
    r.step(DT, { steer: Math.sign(steer) * Math.abs(steer) ** 1.35, thr: hold.thr, brk: hold.brk, aero: true, boost: c.soc > 2.5e6 });
    if (c.wide) wide += DT; if (c.hit > 3) hits++; vmax = Math.max(vmax, c.v); for (const e of r.events.splice(0)) if (e.type === 'lap') laps.push(e.time);
  }
  if (laps.length < 3) bad++;
  console.log(def.id, wet ? 'wet' : 'dry', 'laps', laps.map(G.fmt).join(' '), 'top', (vmax * 3.6).toFixed(0), 'off track', wide.toFixed(1) + 's', 'wall frames', hits);
}
// player pit stop, lights and rewind
if (!only || only === 'sereia') { const T = G.buildTrack(G.TRACKS[0]), r = new G.Race({ track: T, laps: 5, mode: 'race', level: 'pro', grid: G.DRIVERS.map((_, i) => i), player: 4, tyre: 'S', assists: {}, seed: 5 }), log = [];
  r.me.pitReq = true; r.me.nextTyre = 'H'; r.playerInput = function (c, i, dt) { return G.aiInput(c, this, dt); };
  while (r.phase !== 'done' && r.t < 700) { if (r.t > 100 && r.rewinds === 5) { const a = r.t, p = r.me.prog; if (!r.rewind() || a - r.t < 5 || r.me.prog >= p) { bad++; console.log('rewind failed'); } else log.push('rewind@' + a.toFixed(0) + '>' + r.t.toFixed(0)); }
    r.step(DT, { steer: 0, thr: r.phase === 'lights' ? 0 : 1, brk: 0 }); for (const e of r.events.splice(0)) if (/pit|go|finish|flag|ot/.test(e.type)) log.push(e.type + '@' + r.t.toFixed(0)); }
  const me = r.results().find((q) => q.car === r.me); console.log('player race:', log.join(' '), '| P' + me.pos, 'stops', me.stops, 'tyre', r.me.comp, 'pen', me.pen); if (me.stops !== 1 || r.me.comp !== 'H') bad++; }
process.exit(bad ? 1 : 0);
