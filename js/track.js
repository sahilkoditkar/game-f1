// Circuit geometry: rounded polygon -> even samples, racing line, speed profile, aero zones, pit lane.
// Convention: heading h points along (sin h, cos h) in (x, z); positive lateral and curvature are to the left.
(function (root) {
  const G = root.G, { clamp, lerp, smooth } = G;

  function outline(def) {
    const V = def.verts, n = V.length, pts = [], arcs = [];
    for (let i = 0; i < n; i++) {
      const p = V[(i + n - 1) % n], c = V[i], q = V[(i + 1) % n];
      let ax = c[0] - p[0], az = c[1] - p[1], bx = q[0] - c[0], bz = q[1] - c[1];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      ax /= la; az /= la; bx /= lb; bz /= lb;
      const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
      const T = c[2] * Math.tan(Math.abs(turn) / 2);
      arcs.push({ T, turn, R: c[2], ax, az, bx, bz, c, lb });
    }
    for (let i = 0; i < n; i++) {
      const a = arcs[i], b = arcs[(i + 1) % n];
      if (a.T + b.T > a.lb + 0.5) throw new Error(def.id + ': corners ' + i + ' and ' + ((i + 1) % n) + ' overlap by ' + (a.T + b.T - a.lb).toFixed(1));
    }
    const arc = (a) => {
      const x0 = a.c[0] - a.ax * a.T, z0 = a.c[1] - a.az * a.T, k = Math.sign(a.turn);
      const nx = -a.az * k, nz = a.ax * k, cx = x0 + nx * a.R, cz = z0 + nz * a.R;
      const m = Math.max(4, Math.ceil(Math.abs(a.turn) * a.R));
      for (let j = 0; j <= m; j++) {
        const t = (a.turn * j) / m, c = Math.cos(t), s = Math.sin(t);
        const rx = x0 - cx, rz = z0 - cz;
        pts.push([cx + rx * c - rz * s, cz + rx * s + rz * c]);
      }
    };
    // begin on the straight between vertex 0 and vertex 1
    const f = def.start;
    pts.push([lerp(V[0][0], V[1][0], f), lerp(V[0][1], V[1][1], f)]);
    for (let i = 1; i <= n; i++) arc(arcs[i % n]);
    return pts;
  }

  function resample(pts, ds, count) {
    const n = pts.length, cum = [0];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const L = cum[n], N = count || Math.round(L / ds), out = [];
    let k = 0;
    for (let i = 0; i < N; i++) {
      const s = (i * L) / N;
      while (cum[k + 1] < s) k++;
      const t = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]), a = pts[k], b = pts[(k + 1) % n];
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
    }
    return { pts: out, L };
  }

  const blur = (arr, r) => {
    const n = arr.length, o = new Float64Array(n);
    let s = 0;
    for (let j = -r; j <= r; j++) s += arr[(j + n) % n];
    for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += arr[(i + r + 1) % n] - arr[(i - r + n) % n]; }
    return o;
  };

  // MU, DFK etc. are shared with physics.js so that the speed profile matches the car.
  const P = (G.PHYS = {
    g: 9.81, mass: 800, mu: 1.66, dfk: 1 / 2900, cdaZ: 1.36, cdaX: 0.93, rho2: 0.6125,
    ice: 400e3, mgu: 350e3, base: 130e3, batt: 4e6, otE: 1.6e6, xDf: 0.5
  });

  G.buildTrack = function (def) {
    let r = resample(outline(def), 2);
    let xs = Float64Array.from(r.pts, (p) => p[0]), zs = Float64Array.from(r.pts, (p) => p[1]);
    for (let k = 0; k < 3; k++) { xs = blur(xs, 5); zs = blur(zs, 5); } // eases corner entry and exit
    r = resample(Array.from(xs, (x, i) => [x, zs[i]]), 2);
    const N = r.pts.length, L = r.L, ds = L / N;
    const T = { def, N, L, ds, hw: def.hw };
    const x = (T.x = new Float64Array(N)), z = (T.z = new Float64Array(N)), y = (T.y = new Float64Array(N));
    const tx = (T.tx = new Float64Array(N)), tz = (T.tz = new Float64Array(N));
    for (let i = 0; i < N; i++) { x[i] = r.pts[i][0]; z[i] = r.pts[i][1]; }
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N, dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz);
      tx[i] = dx / l; tz[i] = dz / l;
    }
    const curv = (px, pz) => {
      const o = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i + N - 2) % N, b = (i + 2) % N;
        const ux = px[i] - px[a], uz = pz[i] - pz[a], vx = px[b] - px[i], vz = pz[b] - pz[i];
        const ang = Math.atan2(uz * vx - ux * vz, ux * vx + uz * vz);
        o[i] = ang / ((Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2);
      }
      return blur(o, 2);
    };
    T.k = curv(x, z);

    // elevation, periodic smooth steps between keys
    const E = def.elev;
    for (let i = 0; i < N; i++) {
      const f = i / N;
      let a = E[E.length - 1], b = E[0], fa = a[0] - 1, fb = b[0];
      for (let j = 0; j < E.length; j++) {
        if (f >= E[j][0]) { a = E[j]; fa = a[0]; b = E[(j + 1) % E.length]; fb = j + 1 < E.length ? b[0] : b[0] + 1; }
      }
      y[i] = lerp(a[1], b[1], smooth(fa, fb, f));
    }
    { const s = blur(blur(y, 20), 20); for (let i = 0; i < N; i++) y[i] = s[i]; }

    // distance from centreline to the barrier on each side
    const bl = new Float64Array(N), br = new Float64Array(N);
    const want = def.hw + def.runoff;
    for (let i = 0; i < N; i++) {
      let near = 1e9;
      for (let j = 0; j < N; j += 3) {
        const d = Math.abs(i - j), sep = Math.min(d, N - d) * ds;
        if (sep < 130) continue;
        near = Math.min(near, Math.hypot(x[i] - x[j], z[i] - z[j]));
      }
      const m = Math.min(want, Math.max(def.hw + 2.5, near / 2 - 2));
      const kk = T.k[i], R = 1 / Math.max(1e-6, Math.abs(kk));
      const inside = Math.min(m, Math.max(def.hw + 2.2, R * 0.72));
      bl[i] = kk > 0 ? inside : m;
      br[i] = kk < 0 ? inside : m;
    }
    const shrink = (a) => { // running minimum, then blur, so the wall never cuts in abruptly
      const o = new Float64Array(N);
      for (let i = 0; i < N; i++) { let m = 1e9; for (let j = -8; j <= 8; j++) m = Math.min(m, a[(i + j + N) % N]); o[i] = m; }
      return blur(o, 8);
    };
    T.wallL = shrink(bl); T.wallR = shrink(br);

    // pit lane alongside the start straight
    T.pit = { side: def.pitSide, in: L - 235, laneIn: L - 178, laneOut: 108, out: 172, lat: def.hw + 10.5, wall: def.hw + 3.6, limit: 22.2, box0: L - 128, boxStep: 14 };
    T.inPitZone = (s) => s > T.pit.laneIn - 8 || s < T.pit.laneOut + 6;
    T.wallAt = (i, side) => {
      const s = i * ds;
      if (side === T.pit.side && T.inPitZone(s)) return T.pit.wall;
      return side > 0 ? T.wallL[i] : T.wallR[i];
    };

    // racing line: least-bending curve inside the track, solved on a coarse grid
    const step = 4, M = Math.floor(N / step), off = new Float64Array(M), lim = def.hw - 1.35;
    const ci = (i) => Math.min(N - 1, Math.round((i * N) / M));
    const cx = new Float64Array(M), cz = new Float64Array(M), nx = new Float64Array(M), nz = new Float64Array(M);
    for (let i = 0; i < M; i++) { const j = ci(i); cx[i] = x[j]; cz[i] = z[j]; nx[i] = tz[j]; nz[i] = -tx[j]; }
    const X = Float64Array.from(cx), Z = Float64Array.from(cz);
    for (let it = 0; it < 2600; it++) {
      for (let i = 0; i < M; i++) {
        const a = (i + M - 1) % M, b = (i + 1) % M, a2 = (i + M - 2) % M, b2 = (i + 2) % M;
        const wx = (4 * (X[a] + X[b]) - X[a2] - X[b2]) / 6, wz = (4 * (Z[a] + Z[b]) - Z[a2] - Z[b2]) / 6;
        const mx = (X[a] + X[b]) / 2, mz = (Z[a] + Z[b]) / 2; // a touch of shortest path
        const gx = wx * 0.985 + mx * 0.015, gz = wz * 0.985 + mz * 0.015;
        const o = clamp((gx - cx[i]) * nx[i] + (gz - cz[i]) * nz[i], -lim, lim);
        off[i] += (o - off[i]) * 1.0;
        X[i] = cx[i] + nx[i] * off[i]; Z[i] = cz[i] + nz[i] * off[i];
      }
    }
    let line = new Float64Array(N);
    for (let i = 0; i < N; i++) { const f = (i / N) * M, a = Math.floor(f) % M; line[i] = lerp(off[a], off[(a + 1) % M], f - Math.floor(f)); }
    T.line = line = blur(line, 3);
    const lx = new Float64Array(N), lz = new Float64Array(N);
    for (let i = 0; i < N; i++) { lx[i] = x[i] + tz[i] * line[i]; lz[i] = z[i] - tx[i] * line[i]; }
    T.lk = blur(curv(lx, lz), 3);

    // straights where the wings may open
    T.zones = [];
    const flat = (i) => Math.abs(T.k[(i + N) % N]) < 0.0016;
    let i0 = 0; while (flat(i0) && i0 < N) i0++;
    for (let i = i0; i < i0 + N; ) {
      if (!flat(i)) { i++; continue; }
      let j = i; while (flat(j) && j < i0 + N) j++;
      if ((j - i) * ds > 190) T.zones.push({ a: ((i * ds + 25) % L), len: (j - i) * ds - 25 });
      i = j;
    }
    T.zoneAt = (s) => { for (const q of T.zones) { const d = (s - q.a + L) % L; if (d < q.len) return q; } return null; };

    // speed profile for a reference car
    T.profile = function (gripScale) {
      const v = new Float64Array(N), mg = P.mu * P.g * gripScale;
      for (let i = 0; i < N; i++) {
        const k = Math.abs(T.lk[i]) + 1e-6, d = k - mg * P.dfk;
        v[i] = d > 0 ? Math.min(99, Math.sqrt(mg / d)) : 99;
      }
      const pot = (u) => mg * (1 + u * u * P.dfk);
      for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) {
        const nxt = v[(i + 1) % N], lat = Math.abs(T.lk[i]) * nxt * nxt, m = pot(nxt);
        const a = 0.86 * Math.sqrt(Math.max(0.04, 1 - Math.min(1, lat / m) ** 2)) * m + (P.rho2 * P.cdaZ / P.mass) * nxt * nxt;
        v[i] = Math.min(v[i], Math.sqrt(nxt * nxt + 2 * a * ds));
      }
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
        const u = v[i], x = T.zoneAt(i * ds) ? P.cdaX : P.cdaZ;
        const a = Math.min((P.ice + P.base) / P.mass / Math.max(8, u), mg * (0.62 + 0.6 * u * u * P.dfk)) - (P.rho2 * x / P.mass) * u * u;
        const j = (i + 1) % N;
        v[j] = Math.min(v[j], Math.sqrt(Math.max(1, u * u + 2 * a * ds)));
      }
      return v;
    };
    T.prof = T.profile(1);
    T.refLap = 0; for (let i = 0; i < N; i++) T.refLap += ds / T.prof[i];

    // nearest sample; hint makes it a local search
    T.locate = function (px, pz, hint) {
      let best = -1, bd = 1e18;
      if (hint == null) {
        for (let i = 0; i < N; i += 2) { const d = (x[i] - px) ** 2 + (z[i] - pz) ** 2; if (d < bd) { bd = d; best = i; } }
        hint = best; bd = 1e18;
      }
      for (let j = -14; j <= 14; j++) {
        const i = (hint + j + N) % N, d = (x[i] - px) ** 2 + (z[i] - pz) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      const dx = px - x[best], dz = pz - z[best];
      return { i: best, s: ((best * ds + dx * tx[best] + dz * tz[best]) % L + L) % L, lat: dx * tz[best] - dz * tx[best] };
    };
    T.at = function (s, lat) {
      const f = (((s % L) + L) % L) / ds, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
      const ax = lerp(tx[i], tx[j], t), az = lerp(tz[i], tz[j], t);
      return { x: lerp(x[i], x[j], t) + az * lat, z: lerp(z[i], z[j], t) - ax * lat, y: lerp(y[i], y[j], t), h: Math.atan2(ax, az), i };
    };
    return T;
  };
})(typeof window !== 'undefined' ? window : globalThis);
