// Car dynamics, computer drivers and contact. No rendering in here, so it also runs in Node.
(function (root) {
  const G = root.G, { clamp, lerp } = G, P = G.PHYS;

  G.makeCar = function (o) {
    return Object.assign({
      x: 0, z: 0, y: 0, h: 0, vx: 0, vz: 0, yaw: 0, v: 0, vl: 0, i: 0, s: 0, lat: 0, prog: 0, lap: -1,
      steer: 0, thr: 0, brk: 0, aero: 0, aeroReq: false, boost: false, soc: P.batt * 0.9, otE: 0, otOn: false, otArmed: false,
      deploy: 0, harvest: 0, gear: 1, rpm: 0, comp: 'M', wear: 0, wearRate: 0, dmg: 0, slide: 0, tow: 0, dirty: 0, kMax: 0.1,
      off: 0, offT: 0, onGrass: false, kerb: 0, pit: null, pitReq: false, stops: 0, pen: 0, warn: 0, launch: 1, launchT: 0,
      best: null, last: null, lapStart: 0, lapValid: true, finished: false, finT: null, stuck: 0, hit: 0, ghosted: 0, pace: 1, carGrip: 1, wing: 0, dfUp: 1, regen: 1, wearUp: 1, out: false, dead: false, sec: 0, secT: 0, secs: [], bsec: [null, null, null]
    }, o);
  };

  // water: 0 dry to 1 flooded. Slicks win below about 0.3, inters to 0.7, then full wets.
  G.compoundGrip = function (comp, water) {
    if (comp === 'W') return lerp(0.84, 0.76, water);
    if (comp === 'I') return water < 0.4 ? lerp(0.93, 0.87, water / 0.4) : lerp(0.87, 0.69, (water - 0.4) / 0.6);
    return G.COMPOUNDS[comp].grip * lerp(1, 0.5, G.smooth(0.1, 0.8, water));
  };
  G.tyreGrip = function (c, water) {
    const w = c.wear;
    return G.compoundGrip(c.comp, water) * (1 - 0.045 * w - 0.16 * clamp((w - 0.75) / 0.35, 0, 1) - 0.1 * clamp(w - 1.1, 0, 1));
  };

  // u: {steer -1..1 (left positive), thr, brk, tc}
  G.stepCar = function (c, u, dt, T, race) {
    const wet = race.water, hw = T.hw;
    let sh = Math.sin(c.h), ch = Math.cos(c.h);
    let vf = c.vx * sh + c.vz * ch, vl = c.vx * ch - c.vz * sh;
    const v = Math.abs(vf), v2 = vf * vf;

    // surface under the car
    const al = Math.abs(c.lat), soft = T.def.theme !== 'city' && !(T.inPitZone(c.s) && Math.sign(c.lat) === T.pit.side);
    c.kerb = al > hw - 0.7 && al < hw + 1.5 && Math.abs(T.k[c.i]) > 0.003 ? 1 : 0;
    c.onGrass = soft && al > hw + 1.6;
    const surf = c.onGrass ? 0.52 : c.kerb ? 0.95 : 1;

    c.aero = clamp(c.aero + (c.aeroReq ? dt / 0.22 : -dt / 0.12), 0, 1);
    const mu = P.mu * G.tyreGrip(c, wet) * surf * c.carGrip;
    const df = v2 * P.dfk * (1 + 0.07 * c.wing) * c.dfUp * (1 - P.xDf * c.aero) * (1 - 0.22 * c.dmg) * (1 - 0.1 * c.dirty);
    const aMax = mu * P.g * (1 + df);

    // hybrid power
    let elec = 0; c.harvest = 0; c.otOn = false;
    const kmh = v * 3.6, thr = u.thr, brk = u.brk;
    if (thr > 0.6 && brk < 0.05) {
      const taper = clamp(1800 - 5 * kmh, 0, 350) * 1e3;
      if (c.ot && c.otE > 0) { elec = Math.min(P.mgu, clamp(7100 - 20 * kmh, 0, 350) * 1e3); c.otE -= elec * dt; c.otOn = true; }
      else if (c.boost && c.soc > 0) elec = Math.min(P.mgu, taper);
      else if (c.soc > 0.12 * P.batt) elec = Math.min(P.base, taper);
      if (!c.otOn) c.soc = Math.max(0, c.soc - elec * dt);
    }
    c.deploy = elec;
    let drive = 0;
    if (vf > -1 && brk < 0.9) drive = Math.min((P.ice * c.pace * thr + elec) / P.mass / Math.max(v, 7), 60) * (thr > 0 ? 1 : 0);
    const trac = mu * P.g * (0.62 + df * 0.6) * c.launch;
    let spin = 0;
    if (drive > trac) { spin = clamp((drive - trac) / trac, 0, 1); drive = trac * (u.tc ? 1 : 1 - 0.12 * spin); }
    let brake = vf > 0.4 ? brk * aMax * 0.97 : 0;
    if (vf <= 0.8 && brk > 0.3 && u.canReverse) drive = vf > -6 ? -5 : 0;
    if (brk > 0.05 && v > 8) c.harvest = Math.min(P.mgu, brk * P.mgu * 1.05);
    else if (thr < 0.35 && v > 25) c.harvest = 150e3;
    c.soc = Math.min(P.batt, c.soc + c.harvest * 0.95 * c.regen * dt);

    const cda = lerp(P.cdaZ, P.cdaX, c.aero) * (1 + 0.065 * c.wing) * (1 - 0.3 * c.tow);
    let res = (P.rho2 * cda / P.mass) * v2 + 0.15 + (c.harvest && brk < 0.05 ? 1.6 : 0) + (c.onGrass ? 2.5 + v * 0.13 : 0);
    let ax = drive - Math.sign(vf) * (brake + res);
    if (Math.abs(vf) < 0.5 && drive === 0) { ax = -vf / dt * 0.2; }

    // steering: requested curvature is capped a little above what the tyres can hold
    const use = clamp((brake + Math.abs(drive) * 0.75) / aMax, 0, 0.88);
    const aLat = aMax * Math.sqrt(1 - use * use);
    c.kMax = Math.min(0.095, (1.1 * aLat) / Math.max(v2, 9));
    c.kNow = Math.min(0.095, aLat / Math.max(v2, 9));
    let want = vf * c.kMax * u.steer;
    const loose = (u.tc ? 0.25 : 0.8) * spin * clamp(Math.abs(u.steer) * 1.6, 0, 1) * (v > 6 ? 1 : 0);
    want *= 1 + loose;
    c.yaw += (want - c.yaw) * Math.min(1, dt * (c.onGrass ? 5 : 10));
    c.h += c.yaw * dt;
    if (c.h > Math.PI) c.h -= 2 * Math.PI; else if (c.h < -Math.PI) c.h += 2 * Math.PI;

    vf += ax * dt;
    // rotate the velocity into the new heading, then let the tyres pull it straight
    const wx = vf * sh + vl * ch, wz = vf * ch - vl * sh;
    sh = Math.sin(c.h); ch = Math.cos(c.h);
    vf = wx * sh + wz * ch; vl = wx * ch - wz * sh;
    const pull = clamp(-vl * 13, -aLat, aLat);
    c.slide = clamp(Math.abs(vl) / Math.max(6, v) * 9 - 0.55, 0, 1) + spin * 0.5 * (v < 40 ? 1 : 0);
    if (Math.abs(vl) < Math.abs(pull * dt)) vl = 0; else vl += pull * dt;
    c.gLat = pull / P.g; c.gLong = ax / P.g;
    c.v = vf; c.vl = vl;
    c.vx = vf * sh + vl * ch; c.vz = vf * ch - vl * sh;
    c.x += c.vx * dt; c.z += c.vz * dt;
    c.thr = thr; c.brk = brk; c.steer = u.steer;

    const q = T.locate(c.x, c.z, c.i);
    G.placeOnTrack(c, q, T);
    G.hitWall(c, T);

    c.wear += c.wearRate * (c.comp === 'I' || c.comp === 'W' ? 1 + 3 * Math.max(0, 0.45 - wet) : 1) * (Math.max(0, vf) * dt / T.L) * (0.82 + 0.9 * c.slide + 0.25 * Math.abs(pull) / 40);
    G.gearbox(c, dt);
  };

  G.placeOnTrack = function (c, q, T) {
    let d = q.s - c.s; if (d > T.L / 2) d -= T.L; else if (d < -T.L / 2) d += T.L;
    c.prog += d; c.s = q.s; c.i = q.i; c.lat = q.lat;
    const p = T.at(q.s, 0); c.y = p.y;
  };

  const SHIFT = [0, 27, 37, 47, 57, 67, 77, 87, 200];
  G.gearbox = function (c, dt) {
    const v = Math.max(0, c.v); let g = c.gear;
    if (g < 8 && v > SHIFT[g]) { g++; c.shift = 0.06; } else if (g > 1 && v < SHIFT[g - 1] - 5) { g--; c.shift = -0.06; }
    c.gear = g;
    const lo = g === 1 ? 0 : SHIFT[g - 1] * 0.66, hi = g === 8 ? 99 : SHIFT[g];
    const r = clamp(0.3 + 0.7 * (v - lo) / (hi - lo), 0.22, 1);
    c.rpm += (r - c.rpm) * Math.min(1, dt * 22);
  };

  G.hitWall = function (c, T) {
    const side = c.lat > 0 ? 1 : -1, rel = c.h - Math.atan2(T.tx[c.i], T.tz[c.i]);
    const half = 0.95 + Math.abs(Math.sin(rel)) * 1.7, wall = T.wallAt(c.i, side) - half, over = Math.abs(c.lat) - wall;
    if (over <= 0) return;
    const nx = T.tz[c.i] * side, nz = -T.tx[c.i] * side; // outward
    c.x -= nx * over; c.z -= nz * over; c.lat -= side * over;
    const vn = c.vx * nx + c.vz * nz;
    if (vn > 0) {
      c.vx -= nx * vn * 1.25; c.vz -= nz * vn * 1.25;
      const scrub = clamp(1 - vn * 0.022 - 0.002, 0.35, 1);
      c.vx *= scrub; c.vz *= scrub;
      if (vn > 3) { c.hit = Math.max(c.hit, vn); c.dmg = Math.min(1, c.dmg + Math.max(0, vn - 7) * 0.022); }
      // nudge the nose back along the wall
      const s = Math.sin(rel); c.h -= clamp(s * side > 0 ? s : 0, -1, 1) * Math.min(0.12, vn * 0.012);
      if (s * side > 0) c.yaw *= 0.5;
    }
  };

  // each car is two discs; overlap is pushed apart and closing speed shared out
  const R = 1.02, ARM = 1.45;
  G.collide = function (cars) {
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a], B = cars[b];
      if (A.pit || B.pit || A.out || B.out || A.ghosted > 0 || B.ghosted > 0) continue;
      const dx = B.x - A.x, dz = B.z - A.z;
      if (dx * dx + dz * dz > 26) continue;
      for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
        const px = B.x + Math.sin(B.h) * ARM * j - A.x - Math.sin(A.h) * ARM * i, pz = B.z + Math.cos(B.h) * ARM * j - A.z - Math.cos(A.h) * ARM * i;
        const d = Math.hypot(px, pz) || 0.01, o = 2 * R - d;
        if (o <= 0) continue;
        const nx = px / d, nz = pz / d;
        A.x -= nx * o * 0.5; A.z -= nz * o * 0.5; B.x += nx * o * 0.5; B.z += nz * o * 0.5;
        const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        if (rv < 0) {
          const k = -rv * 0.6;
          A.vx -= nx * k; A.vz -= nz * k; B.vx += nx * k; B.vz += nz * k;
          if (rv < -2.5) { A.hit = Math.max(A.hit, -rv); B.hit = Math.max(B.hit, -rv); A.touch = B; B.touch = A; }
          if (rv < -6) { const m = (-rv - 6) * 0.018; if (i > 0) A.dmg = Math.min(1, A.dmg + m); else A.dmg = Math.min(1, A.dmg + m * 0.4); if (j > 0) B.dmg = Math.min(1, B.dmg + m); else B.dmg = Math.min(1, B.dmg + m * 0.4); }
        }
      }
    }
  };

  // ------------------------------------------------------------------ computer drivers
  G.aiInput = function (c, race, dt) {
    const T = race.T, L = T.L, N = T.N, v = Math.max(3, c.v), hw = T.hw - 1.25;
    const at = (d) => ((Math.round((c.s + d) / T.ds) % N) + N) % N;

    // traffic
    let cap = 1e9, nearSide = 0, block = null, blockD = 1e9, hi = hw, lo = -hw, squeezeL = false, squeezeR = false;
    for (const o of race.cars) {
      if (o === c || o.pit || o.out || o.ghosted > 0) continue;
      let ds = o.s - c.s; if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
      if (ds < -12 || ds > 75) continue;
      const dl = o.lat - c.lat;
      if (Math.abs(ds) < 6.6) { if (dl > 0) hi = Math.min(hi, o.lat - 2.45); else lo = Math.max(lo, o.lat + 2.45); if (dl > 0 && dl < 3.6) squeezeL = true; if (dl <= 0 && dl > -3.6) squeezeR = true; if (Math.abs(dl) < 2.7) nearSide += dl > 0 ? -1 : 1; }
      else if (ds > 0 && Math.abs(dl) < 2.5 && ds < blockD) { block = o; blockD = ds; }
    }
    if (block) {
      const o = block, closing = v - o.v;
      if (blockD < 9 + v * 0.42 && closing > -1.5 && c.think <= 0) {
        // go where there is more room, preferring the inside of the next bend
        let kk = 0; for (let d = 20; d < 160; d += 20) kk += T.k[at(d)];
        const roomL = hw - o.lat, roomR = hw + o.lat, bias = clamp(kk * 60, -2, 2);
        const side = roomL + bias > roomR - bias ? 1 : -1;
        if ((side > 0 ? roomL : roomR) > 2.3) { c.passLat = clamp(o.lat + side * 2.9, -hw, hw); c.passT = 1.6; }
        c.think = 0.35;
      }
      const safe = 6 + Math.max(0, closing) * 0.3 + Math.max(0, closing) ** 2 / 55;
      if (blockD < safe + 3 && Math.abs(o.lat - c.lat) < 2.15) cap = Math.max(4, o.v + (blockD - safe) * 1.1);
    }
    c.think = (c.think || 0) - dt; c.passT = (c.passT || 0) - dt;
    const look = 5 + v * 0.3, ti = at(look), ln = T.line[ti];
    let want = c.passT > 0 ? c.passLat - ln : 0;
    if (nearSide) want = c.off + nearSide * 1.5;
    else if ((squeezeL && want > c.off) || (squeezeR && want < c.off)) want = c.off;
    c.off += clamp(want - c.off, -dt * (nearSide ? 4.5 : 3.6), dt * (nearSide ? 4.5 : 3.6));
    let tl = clamp(ln + c.off + (c.wob || 0), -hw, hw);
    if (hi < lo) tl = clamp((hi + lo) / 2, -hw, hw); // squeezed from both sides
    else tl = clamp(tl, lo, hi); // always leave a car's width

    const px = T.x[ti] + T.tz[ti] * tl - c.x, pz = T.z[ti] - T.tx[ti] * tl - c.z;
    const side = px * Math.cos(c.h) - pz * Math.sin(c.h), k = (2 * side) / Math.max(4, px * px + pz * pz);
    const steer = clamp(k / Math.max(1e-5, c.kMax), -1, 1);

    // speed
    const grip = Math.sqrt(G.tyreGrip(c, race.water) * c.carGrip) * c.skillNow;
    let tgt = Math.min(T.prof[at(v * 0.06)], T.prof[at(v * 0.12)] * 1.02) * (T.prof[at(0)] > 90 ? 1 : grip);
    if (T.prof[at(0)] > 90) tgt = Math.min(tgt, 200);
    // brake earlier when grip is low
    if (grip < 1) for (let d = 10; d < 40 + v * 1.4; d += 12) {
      const p = T.prof[at(d)] * grip, a = 26 * grip * grip * (0.5 + v / 80);
      tgt = Math.min(tgt, Math.sqrt(p * p + 2 * a * d));
    }
    if (Math.abs(T.lk[ti]) > 0.004) tgt *= 1 - 0.009 * Math.min(4, Math.abs(c.off));
    tgt = Math.min(tgt, cap);
    if (race.vsc) tgt = Math.min(tgt, race.vscSpeed(c));
    const e = tgt - v;
    let thr = e > 0 ? clamp(e * 0.5 + 0.25, 0, 1) : 0, brk = e < -0.8 ? clamp(-e * 0.16, 0, 1) : 0;
    if (Math.abs(c.lat) > T.hw + 1.4) thr = Math.min(thr, 0.7);

    // wings and battery
    const zone = T.zoneAt(c.s);
    c.aeroReq = !!zone && brk === 0 && thr > 0.8 && race.aeroOpen && !race.soaked && !race.vsc && v > 30;
    const fight = blockD < 45 || c.behind < 0.9;
    c.boost = thr > 0.95 && v > 25 && (fight ? c.soc > 0.25 * P.batt : c.soc > 0.72 * P.batt) && v < 88;
    c.ot = c.otE > 0 && c.otArmed && !!zone && thr > 0.95 && v > 45;
    return { steer, thr, brk, tc: true };
  };
})(typeof window !== 'undefined' ? window : globalThis);
