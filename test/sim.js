// Headless races: node test/sim.js [circuit id]   Checks that fields finish cleanly and prints pace figures.
const fs = require('fs'), path = require('path');
for (const f of ['data', 'track', 'physics', 'race']) (0, eval)(fs.readFileSync(path.join(__dirname, '../js/' + f + '.js'), 'utf8'));
const DT = 1 / 90; let bad = 0;
const all = G.DRIVERS.map((_, i) => i);
const only = process.argv[2], where = {};
for (const def of G.TRACKS) {
  if (only && def.id !== only) continue;
  const T = G.buildTrack(def);
  for (const level of ['rookie', 'pro', 'elite']) for (const wet of [false, true]) {
    const solo = new G.Race({ track: T, laps: 1, mode: 'quali', level, weather: wet ? 'wet' : 'dry', grid: [0], player: -1, tyre: 'S', seed: 3 });
    solo.cars[0].wearRate = 0.12; if (!wet) solo.fit(solo.cars[0], 'S'); let vmax = 0, socMin = 9e9, wide = 0;
    while (!solo.cars[0].finished && solo.t < 200) { solo.step(DT); vmax = Math.max(vmax, solo.cars[0].v); socMin = Math.min(socMin, solo.cars[0].soc); if (solo.cars[0].wide) wide += DT; }
    const est = T.refLap * G.QUALI(solo.cars[0].skill, wet);
    console.log(`${def.id} ${level}${wet ? ' wet' : ''}: lap ${G.fmt(solo.cars[0].last)} (estimate ${G.fmt(est)}) top ${(vmax * 3.6).toFixed(0)} km/h, min battery ${(socMin / 4e4).toFixed(0)}%, wide ${wide.toFixed(1)}s`);
  }
  for (const [laps, weather] of [[3, 'dry'], [6, 'dry'], [6, 'mixed']]) {
    const t0 = Date.now(), r = new G.Race({ track: T, laps, mode: 'race', level: 'pro', weather, grid: all, player: -1, seed: 11 + laps });
    let vsc = 0;
    let hits = 0, resc = 0, pass = 0, prev = null, maxOff = 0; const rs = r.rescue.bind(r); r.rescue = (c) => { resc++; rs(c); };
    while (r.t < 900 && r.finishOrder.length < 22 - r.cars.filter((c) => c.dead).length) {
      r.step(DT); if (r.vsc) vsc += DT; for (const c of r.cars) { if (c.hit > 5) { hits++; const k = r.t < 25 ? 'start' : c.touch ? 'cars' : 'wall'; where[k] = (where[k] || 0) + 1; } if (c.wide && !c.dead) maxOff += DT; if (!isFinite(c.x)) throw new Error('NaN'); }
      const o = r.order.map((c) => c.id).join(); if (prev && prev !== o) pass++; prev = o;
    }
    const res = r.results(), dnf = r.cars.filter((c) => c.dead).length, ok = r.finishOrder.length === 22 - dnf; if (!ok) bad++;
    console.log(`  race ${laps} laps ${weather} ${r.sky.map((q) => q.map((v) => v.toFixed(2)).join('@')).join(' ')}, out ${dnf}, vsc ${vsc.toFixed(0)}s, tyres ${r.cars.map((c) => c.comp).join('')}: ${ok ? 'all finished' : 'ONLY ' + r.finishOrder.length + ' FINISHED'}, winner ${res[0].car.code} ${res[0].gap}, 10th ${res[9].gap}, last ${res[21 - dnf].gap}, order changes ${pass}, contact frames ${hits}, rescues ${resc}, time off track ${maxOff.toFixed(0)}s, stops ${r.cars.map((c) => c.stops).join('')}, dmg ${Math.max(...r.cars.map((c) => c.dmg)).toFixed(2)}, ${Date.now() - t0} ms`);
  }
}
console.log(only || 'all', 'hard contact frames', JSON.stringify(where));
process.exit(bad ? 1 : 0);
