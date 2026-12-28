// A session: start lights, laps, timing, overtake boost, pit stops, penalties, results.
(function (root) {
  const G = root.G, { clamp, lerp, smooth } = G, P = G.PHYS;
  const MARK = 40; // metres between timing marks

  class Race {
    // opt: {track, laps, mode:'race'|'quali'|'trial', level, weather:'dry'|'wet'|'mixed', tyre, wing, up, grid:[driverIndex], player:driverIndex, assists, seed, intro, incidents}
    constructor(opt) {
      Object.assign(this, { opt, T: opt.track, laps: opt.laps || 3, mode: opt.mode, assists: opt.assists || {} });
      const T = this.T, rnd = (this.rnd = G.rng(opt.seed || 1));
      this.t = 0; this.phase = 'lights'; this.lightT = opt.intro ? -7.5 : -1.2; this.lights = 0; this.goAt = 5.2 + rnd() * 1.6; this.events = [];
      this.aeroOpen = this.mode !== 'race'; this.fastest = null; this.finishOrder = [];
      // rain as [share of race distance, intensity]; the track fills and dries more slowly than the sky changes
      const wx = this.mode === 'race' ? opt.weather : opt.weather === 'wet' ? 'wet' : 'dry', q = 0.22 + rnd() * 0.3;
      this.sky = wx === 'wet' ? [[0, 0.85]] : wx !== 'mixed' ? [[0, 0]] : rnd() < 0.62 ? (rnd() < 0.5 ? [[0, 0], [q, 0.9]] : [[0, 0], [q, 0.85], [q + 0.34, 0]]) : [[0, 0.8], [q, 0]];
      this.rain = this.sky[0][1]; this.water = this.rain ? 0.9 : 0; this.soaked = this.water > 0.3; this.mixed = wx === 'mixed';
      this.needStop = this.mode === 'race' && this.laps >= 5 && wx === 'dry';
      this.vsc = null; this.yellow = null; this.bestSec = [null, null, null]; this.history = []; this.histT = 0; this.rewinds = 5;
      this.incident = this.mode === 'race' && opt.incidents !== false && rnd() < 0.45 ? { at: (0.25 + rnd() * 0.45) * this.laps, who: Math.floor(rnd() * opt.grid.length) } : null;
      this.detect = (T.L - 330 + T.L) % T.L;
      const lv = G.LEVELS[opt.level] || G.LEVELS.pro;
      this.cars = opt.grid.map((di, pos) => {
        const d = G.DRIVERS[di], tm = G.TEAMS[d[3]], me = di === opt.player;
        const c = G.makeCar({ id: di, name: d[0], code: d[1], num: d[2], team: tm, player: me, pos: pos + 1, gridPos: pos + 1 });
        c.pace = me ? 1 : tm.pace * (0.97 + 0.03 * lv.pace);
        c.skill = me ? 1 : lv.pace * d[4] * (0.985 + 0.015 * tm.pace) * (1 + (rnd() - 0.5) * 0.012);
        c.skillNow = c.skill; c.react = 0.16 + rnd() * 0.22; c.marks = new Float64Array(Math.ceil(((this.laps + 2) * T.L) / MARK) + 8).fill(NaN);
        c.behind = 99; c.ahead = 99;
        c.wearUp = 1;
        if (me) { const u = opt.up || {}; c.wing = (G.WINGS[opt.wing] || G.WINGS.mid).w; c.pace = 1 + 0.009 * (u.power || 0); c.dfUp = 1 + 0.012 * (u.aero || 0); c.regen = 1 + 0.07 * (u.hybrid || 0); c.wearUp = 1 - 0.06 * (u.tyres || 0); }
        const stint = this.water > 0.3 ? 'W' : me ? opt.tyre || 'M' : this.laps >= 5 ? (rnd() < 0.5 ? 'S' : 'M') : rnd() < 0.7 ? 'S' : 'M';
        this.fit(c, stint);
        if (this.needStop) c.planLap = me ? null : clamp(Math.round(this.laps * (stint === 'S' ? 0.38 : 0.55) + (rnd() - 0.5) * this.laps * 0.2), 1, this.laps - 2);
        const back = 9 + pos * 8, lat = pos % 2 ? -2.7 : 2.7;
        this.put(c, this.mode === 'race' ? T.L - back : T.L - 420, this.mode === 'race' ? lat : T.line[Math.floor((T.L - 420) / T.ds)]);
        c.prog = c.s - T.L; c.lap = -1; c.off = c.lat - T.line[c.i];
        return c;
      });
      this.me = this.cars.find((c) => c.player) || null;
      this.order = this.cars.slice();
      if (this.mode !== 'race') {
        this.phase = 'race'; const c = this.cars[0];
        c.vx = Math.sin(c.h) * 45; c.vz = Math.cos(c.h) * 45; c.v = 45; c.gear = 4; c.soc = P.batt;
      }
    }
    say(type, d) { this.events.push(Object.assign({ type }, d)); }
    fit(c, comp) {
      c.comp = comp; c.wear = 0;
      const life = Math.max(2.5, G.COMPOUNDS[comp].life * Math.max(3, this.laps));
      c.wearRate = (this.mode === 'race' ? 1 / life : 0.12) * c.wearUp;
    }
    put(c, s, lat) {
      const p = this.T.at(s, lat);
      c.x = p.x; c.z = p.z; c.y = p.y; c.h = p.h; c.i = p.i; c.s = ((s % this.T.L) + this.T.L) % this.T.L; c.lat = lat; c.vx = c.vz = c.v = c.yaw = c.vl = 0;
    }
    rescue(c) { // back to the racing line, briefly without contact
      const lap = c.prog; this.put(c, c.s, this.T.line[c.i]); c.prog = lap; c.off = 0;
      c.vx = Math.sin(c.h) * 12; c.vz = Math.cos(c.h) * 12; c.v = 12; c.gear = 1; c.ghosted = 2.5; c.stuck = 0; c.lapValid = false;
    }

    step(dt, input) {
      const T = this.T;
      this.remember(dt);
      if (this.phase === 'lights') {
        this.lightT += dt;
        const n = clamp(Math.floor(this.lightT), 0, 5);
        if (n > this.lights) { this.lights = n; this.say('light', { n }); }
        if (this.me && !this.me.early && input && input.thr > 0.3 && this.lightT > this.goAt - 0.9) this.me.early = true;
        for (const c of this.cars) { c.rpm += ((c.player ? 0.3 + 0.55 * (input ? input.thr : 0) : 0.62) - c.rpm) * Math.min(1, dt * 8); c.brk = 1; }
        if (this.lightT >= this.goAt) {
          this.phase = 'race'; this.lights = 0; this.t = 0; this.say('go');
          for (const c of this.cars) { c.soc = P.batt * 0.95; if (!c.player) { c.launch = 0.93 + this.rnd() * 0.12; c.launchT = 2; } }
          if (this.me && this.me.early) { this.me.launch = 0.8; this.me.launchT = 1.3; this.me.reacted = true; this.say('msg', { text: 'Too eager on the throttle. Wheelspin!', tone: 'warn' }); }
        }
        return;
      }
      this.t += dt;
      const t = this.t;
      if (this.mode === 'race' && !this.aeroOpen && this.order[0].prog > T.L) { this.aeroOpen = true; if (!this.soaked) this.say('msg', { text: 'Active aero is enabled.', tone: 'good' }); }

      this.weather(dt); this.incidents(dt);
      this.air();
      for (const c of this.cars) {
        c.hit = 0; c.touch = null;
        if (c.ghosted > 0) c.ghosted -= dt;
        if (c.launchT > 0 && (c.launchT -= dt) <= 0) c.launch = 1;
        if (c.out) continue;
        if (c.pit) { this.pitDrive(c, dt); this.timing(c, t); continue; }
        let u;
        if (c.player && !c.finished && input) u = this.playerInput(c, input, dt);
        else {
          if (t < c.react && this.mode === 'race' && !c.player) u = { steer: 0, thr: 0, brk: 1 };
          else {
            // small lapses keep the field from running on rails
            c.lapse = (c.lapse || 0) - dt;
            if (c.lapse < -6 - this.rnd() * 14) { c.lapse = 1.2; c.wob = (this.rnd() - 0.5) * (this.rnd() < 0.06 ? 5 : 1.1); c.skillNow = c.skill * (0.975 + this.rnd() * 0.035); }
            else if (c.lapse < 0) c.wob = (c.wob || 0) * (1 - dt);
            u = G.aiInput(c, this, dt);
            if (c.dead) { u.thr = 0; u.brk = c.v < 25 ? 0.25 : 0; c.boost = c.ot = c.aeroReq = false; c.wob = c.deadSide * (T.hw + 3); c.off = 0; u.steer = G.clamp((c.deadSide * (T.hw + 2.2) - c.lat) * 0.05 - (c.h - Math.atan2(T.tx[c.i], T.tz[c.i])) * 2.2, -0.5, 0.5); if (Math.abs(c.h - Math.atan2(T.tx[c.i], T.tz[c.i])) > 3) u.steer = 0; }
            if (c.finished) { u.thr = Math.min(u.thr, 0.4); if (c.v > 55) u.thr = 0; c.boost = c.ot = false; }
          }
        }
        G.stepCar(c, u, dt, T, this);
        this.rules(c, dt);
        this.timing(c, t);
        this.pitEntry(c);
        if (!c.player || c.finished) {
          c.stuck = c.v < 3 && t > 4 ? c.stuck + dt : 0;
          if (c.stuck > 3 && !c.dead) this.rescue(c);
        }
      }
      if (this.mode === 'race') G.collide(this.cars);
      this.rank();
    }

    playerInput(c, inp, dt) {
      const T = this.T, a = this.assists;
      if (this.mode === 'race' && !c.reacted && inp.thr > 0.3) {
        c.reacted = true; c.reaction = this.t;
        c.launch = this.t < 0.32 ? 1.1 : this.t < 0.6 ? 1.0 : 0.94; c.launchT = 1.6;
        this.say('msg', { text: (this.t < 0.32 ? 'Great launch: ' : 'Reaction: ') + this.t.toFixed(3) + ' s', tone: this.t < 0.32 ? 'good' : '' });
      }
      let { steer, thr, brk } = inp;
      if (a.brake && c.v > 15) {
        const v = c.v, g = Math.sqrt(G.tyreGrip(c, this.water)) * 0.97; let need = 0;
        for (let d = 6; d < 30 + v * 1.5; d += 8) {
          const p = T.prof[Math.floor((c.s + d) / T.ds) % T.N] * g;
          if (v > p) need = Math.max(need, (v * v - p * p) / (2 * d) / (34 * g * g * (0.45 + v / 85)));
        }
        if (need > 0.72) { brk = Math.max(brk, clamp((need - 0.6) * 2.4, 0, 1)); thr = 0; }
      }
      const zone = T.zoneAt(c.s), can = !!zone && this.aeroOpen && !this.soaked && !this.vsc && c.v > 28;
      c.canAero = can;
      if (!can || brk > 0.05 || thr < 0.3) c.aeroReq = false;
      else if (a.aero || inp.aero) c.aeroReq = true;
      if (this.vsc) { const m = this.vscSpeed(c); if (c.v > m) { thr = 0; brk = Math.max(brk, clamp((c.v - m) * 0.06, 0, 0.5)); } }
      c.boost = !!inp.boost && !this.vsc; c.ot = !!inp.ot && c.otArmed && c.otE > 0;
      return { steer, thr, brk, tc: a.tc !== false, canReverse: true };
    }

    air() { // slipstream and turbulent air
      const L = this.T.L;
      for (const c of this.cars) {
        let tow = 0;
        if (!c.pit && !c.out) for (const o of this.cars) {
          if (o === c || o.pit || o.out) continue;
          let d = o.s - c.s; if (d < 0) d += L;
          if (d < 5 || d > 60) continue;
          const w = Math.abs(o.lat - c.lat); if (w > 3) continue;
          tow = Math.max(tow, (1 - (d - 5) / 55) * (1 - w / 3) * clamp((o.v - 30) / 25, 0, 1));
        }
        c.tow += (tow - c.tow) * 0.06; c.dirty = c.tow;
      }
    }

    rules(c, dt) {
      const T = this.T, wide = Math.abs(c.lat) > T.hw + 1.1 && !(T.inPitZone(c.s) && Math.sign(c.lat) === T.pit.side);
      if (wide && !c.wide && c.v > 15) c.wideT = 0;
      if (wide) {
        c.wideT = (c.wideT || 0) + dt;
        if (c.wideT > 0.25 && !c.wideCounted && c.v > 15) {
          c.wideCounted = true;
          if (c.player && !c.finished && c.lap >= 0) {
            c.lapValid = false;
            if (this.mode !== 'race') this.say('msg', { text: 'Track limits. This lap will not count.', tone: 'warn' });
            else {
              c.warn++;
              if (c.warn % 4 === 0) { c.pen += 5; this.say('msg', { text: 'Track limits: 5 second penalty.', tone: 'bad' }); }
              else this.say('msg', { text: 'Track limits: warning ' + (c.warn % 4) + ' of 3.', tone: 'warn' });
            }
          }
        }
      } else if (Math.abs(c.lat) < T.hw) c.wideCounted = false;
      c.wide = wide;
    }

    timing(c, t) {
      const T = this.T, m = Math.floor(c.prog / MARK) + 2;
      if (m >= 0 && m < c.marks.length && isNaN(c.marks[m])) c.marks[m] = t;
      // overtake detection just before the start straight
      if (this.mode === 'race') {
        const past = ((c.s - this.detect + T.L) % T.L) < 60;
        if (past && !c.det) {
          c.det = true;
          const ok = this.aeroOpen && !this.soaked && !this.vsc && c.pos > 1 && c.ahead < 1.0 && c.lap >= 0 && !c.finished;
          c.otArmed = ok; c.otE = ok ? P.otE : 0;
          if (c.player && ok) this.say('ot');
        } else if (!past && (c.s - this.detect + T.L) % T.L > 200) c.det = false;
      }
      this.sectors(c, t);
      const lap = Math.floor(c.prog / T.L);
      if (lap <= c.lap) return;
      c.lap = lap;
      if (lap === 0) { if (this.mode !== 'race') { c.lapStart = t; c.lapValid = true; this.say('lapstart'); } return; }
      const time = t - c.lapStart; c.lapStart = t; c.last = time;
      const ok = c.lapValid; c.lapValid = true;
      if (ok && (c.best == null || time < c.best)) c.best = time;
      let fast = false;
      if (ok && (!this.fastest || time < this.fastest.time)) { this.fastest = { time, car: c }; fast = lap > 1; }
      if (c.player || fast) this.say('lap', { car: c, time, valid: ok, fast });
      if (this.mode === 'race') {
        if (lap >= this.laps || this.leaderDone) {
          if (!this.leaderDone) { this.leaderDone = true; this.say('flag'); }
          this.finish(c, t);
        } else if (c.player) {
          if (lap === this.laps - 1) this.say('msg', { text: 'Final lap.', tone: 'good' });
          else if (this.needStop && !c.stops && lap === this.laps - 2) this.say('msg', { text: 'You still owe a pit stop.', tone: 'warn' });
        }
      } else if (this.mode === 'quali') this.finish(c, t);
    }
    finish(c, t) {
      if (c.finished) return;
      c.finished = true; c.finT = t; c.finLap = c.lap;
      if (this.needStop && !c.stops) { c.pen += 20; c.noStop = true; }
      this.finishOrder.push(c);
      if (c.player) { this.phase = 'done'; this.say('finish', { car: c }); }
    }

    // ---------------------------------------------------------------- weather, incidents, sectors, rewind
    forecast() { return clamp(this.water + (this.rain - this.water) * 0.3, 0, 1); }
    bestTyre() { const w = this.forecast(); let b = 'M'; for (const k of ['I', 'W']) if (G.compoundGrip(k, w) > G.compoundGrip(b, w)) b = k; return b; }
    weather(dt) {
      const f = this.order[0].prog / (this.T.L * this.laps); let want = this.sky[0][1];
      for (const [at, r] of this.sky) if (f >= at) want = r;
      if (want !== this.skyWant) {
        if (this.skyWant != null) this.say('msg', { text: want > this.skyWant ? 'Rain is starting. Slicks will lose grip as the track fills.' : 'The rain is stopping. A dry line will come.', tone: 'warn', radio: true });
        this.skyWant = want;
      }
      this.rain += clamp(want - this.rain, -dt / 14, dt / 14);
      this.water += clamp(this.rain - this.water, -dt / 150, dt / 70);
      const s = this.soaked ? this.water > 0.24 : this.water > 0.32;
      if (s !== this.soaked) { this.soaked = s; if (this.mode === 'race') this.say('msg', { text: s ? 'Track is wet. Aero is closed, intermediates are the tyre.' : 'Track is drying. Aero is open again.', tone: s ? 'warn' : 'good', radio: true }); }
    }
    vscSpeed(c) { return Math.max(14, this.T.prof[c.i] * 0.58); }
    incidents(dt) {
      const q = this.incident, T = this.T;
      if (q && !q.car && !this.leaderDone) {
        const c = this.cars[q.who], s = c.s;
        if (c.player || c.finished) this.incident = null;
        else if (c.prog / T.L > q.at && !c.pit && !T.inPitZone(s) && s > 300 && s < T.L - 420 && Math.abs(T.k[c.i]) < 0.004) {
          q.car = c; c.dead = true; c.deadSide = c.lat > 0 ? 1 : -1; this.yellow = { s: s + 60 };
          this.say('msg', { text: `Yellow flag. ${c.name} is slowing.`, tone: 'warn', radio: true }); this.say('flagcolor');
        }
      } else if (q && q.car && !q.done) {
        const c = q.car; this.yellow = { s: c.s };
        if (!q.called && c.v < 8) { q.called = true; if (this.leaderDone) { q.done = true; } else { this.vsc = { t: 24 }; this.say('msg', { text: 'Virtual safety car. Speed is limited, and a pit stop costs less now.', tone: 'warn', radio: true }); this.say('flagcolor'); } }
        if (this.vsc) { this.vsc.t -= dt; if (this.vsc.t < 7) { c.out = true; } if (this.vsc.t <= 0) { this.vsc = null; q.done = true; this.say('msg', { text: 'Green flag. Go, go.', tone: 'good', radio: true }); } }
        if (q.done) { this.yellow = null; c.out = true; this.say('flagcolor'); }
      }
    }
    sectors(c, t) {
      if (c.lap < 0) { c.sec = 0; c.secT = c.lapStart; return; }
      const k = Math.min(2, Math.floor((c.s / this.T.L) * 3)); if (k === c.sec || (k - c.sec + 3) % 3 !== 1) return;
      const i = c.sec, d = t - c.secT; c.sec = k; c.secT = t;
      const old = c.bsec[i], top = this.bestSec[i];
      if (old == null || d < old) c.bsec[i] = d; if (top == null || d < top) this.bestSec[i] = d;
      if (i === 0) c.secs = []; c.secs[i] = top == null || d <= top ? 'top' : old == null || d <= old ? 'own' : 'slow';
      if (c.player) this.say('sector', { i, time: d, tone: c.secs[i], diff: old == null ? null : d - old });
    }
    remember(dt) {
      if (this.mode !== 'race' || !this.me || (this.histT -= dt) > 0) return;
      this.histT = 0.25; const skip = { marks: 1 };
      this.history.push({ t: this.t, phase: this.phase, rain: this.rain, water: this.water, soaked: this.soaked, skyWant: this.skyWant, vsc: this.vsc && Object.assign({}, this.vsc), yellow: this.yellow, inc: this.incident && Object.assign({}, this.incident), aeroOpen: this.aeroOpen, fastest: this.fastest, bestSec: this.bestSec.slice(),
        cars: this.cars.map((c) => { const o = {}; for (const k in c) if (!skip[k]) o[k] = c[k]; o.pit = c.pit && Object.assign({}, c.pit); o.bsec = c.bsec.slice(); o.secs = c.secs.slice(); return o; }) });
      if (this.history.length > 60) this.history.shift();
    }
    rewind(sec = 7) { // step the whole field back in time
      if (this.phase !== 'race' || !this.rewinds || this.leaderDone) return false;
      let h = null; while (this.history.length && (!h || h.t > this.t - sec)) { const n = this.history[this.history.length - 1]; if (n.phase !== 'race') break; h = n; this.history.pop(); }
      if (!h) return false;
      for (const k of ['t', 'rain', 'water', 'soaked', 'skyWant', 'vsc', 'yellow', 'aeroOpen', 'fastest', 'bestSec']) this[k] = h[k]; this.incident = h.inc;
      this.cars.forEach((c, i) => { const keep = c.player ? { nextTyre: c.nextTyre, chose: c.chose } : null; Object.assign(c, h.cars[i], keep); for (let m = 0; m < c.marks.length; m++) if (c.marks[m] > h.t) c.marks[m] = NaN; });
      this.rewinds--; this.histT = 0.25; this.events.length = 0; this.rank(); this.say('rewound'); return true;
    }

    rank() {
      const o = this.order;
      o.sort((a, b) => (a.finished && b.finished ? b.finLap - a.finLap || a.finT - b.finT : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog));
      for (let i = 0; i < o.length; i++) { const c = o[i]; c.pos = i + 1; }
      for (let i = 0; i < o.length; i++) {
        const c = o[i];
        c.ahead = i ? this.gap(o[i - 1], c) : 99;
        c.behind = i < o.length - 1 ? this.gap(c, o[i + 1]) : 99;
      }
    }
    gap(front, back) { // seconds, from when each passed the same mark
      const m = Math.floor(back.prog / MARK) + 2;
      const a = front.marks[m], b = back.marks[m];
      if (m > 0 && !isNaN(a) && !isNaN(b)) return Math.max(0, b - a);
      return Math.max(0, front.prog - back.prog) / Math.max(20, back.v);
    }

    // ---------------------------------------------------------------- pit lane (driven automatically)
    pitEntry(c) {
      const T = this.T, pit = T.pit;
      if (c.finished || c.dead || this.mode !== 'race') return;
      const next = c.lap + 1;
      if (!c.player) c.pitReq = !c.stops && c.planLap != null && next >= c.planLap && next < this.laps ||
        (c.dmg > 0.6 && next < this.laps && !c.repaired) || (this.vsc && this.needStop && !c.stops && next < this.laps) ||
        (next < this.laps && G.compoundGrip(this.bestTyre(), this.forecast()) > G.tyreGrip(c, this.forecast()) * (1.045 + (c.id % 5) * 0.012));
      const past = c.s - pit.in;
      if (!c.pitReq || past < 0 || past > 12 || c.prog < 0) return;
      const bi = G.TEAMS.indexOf(c.team);
      c.pit = { phase: 'in', v: Math.max(20, c.v), box: (pit.box0 + bi * pit.boxStep) % T.L, lat0: c.lat, trav: 0, wait: 0 };
      c.pitReq = false; c.aeroReq = c.boost = c.ot = false;
      if (c.player) this.say('pitin');
    }
    pitDrive(c, dt) {
      const T = this.T, p = T.pit, q = c.pit, L = T.L, from = (s) => (s - p.in + L) % L;
      const d = from(c.s), laneIn = from(p.laneIn), laneOut = from(p.laneOut), out = from(p.out), box = from(q.box);
      let boxLat = 0;
      if (q.phase === 'stop') {
        q.wait -= dt; q.v = 0; boxLat = 1;
        if (q.wait <= 0) {
          q.phase = 'out'; c.stops++; c.dmg = 0; c.repaired = true;
          this.fit(c, q.next); if (c.player) this.say('pitout', { time: q.total });
        }
      } else {
        let lim = d > laneOut ? 60 : p.limit;
        if (q.phase === 'in') {
          const left = box - d; lim = Math.min(lim, Math.sqrt(Math.max(0.3, 2 * 9 * left)));
          if (left < 0.35) {
            q.phase = 'stop'; q.total = 2 + this.rnd() * 0.9 + (c.dmg > 0.25 ? 3 : 0) + (this.rnd() < 0.05 ? 2 : 0);
            if (c.player && c.pen) { q.total += c.pen; c.pen = 0; }
            q.wait = q.total;
            q.next = c.player ? c.nextTyre || 'H' : this.forecast() > 0.3 ? this.bestTyre() : this.mixed ? (this.laps - c.lap > 3 ? 'M' : 'S') : c.comp === 'S' ? (this.laps > 7 ? 'H' : 'M') : 'S';
          }
          boxLat = smooth(26, 6, left);
        } else boxLat = smooth(16, 0, d - box);
        q.v += clamp(lim - q.v, -40 * dt, 9 * dt);
      }
      const lane = p.side * p.lat;
      let lat = d < laneIn ? lerp(q.lat0, lane, smooth(0, laneIn, d)) : d > laneOut ? lerp(lane, p.side * (T.hw - 1.6), smooth(laneOut, out, d)) : lane + p.side * 3.6 * boxLat;
      const s = c.s + q.v * dt, a = T.at(s, lat), dx = a.x - c.x, dz = a.z - c.z;
      if (q.v > 1) { const h = Math.atan2(dx, dz); c.steer = clamp((h - c.h) * 8, -1, 1); c.h = h; }
      c.x = a.x; c.z = a.z; c.y = a.y; c.prog += q.v * dt; c.s = s % L; c.i = a.i; c.lat = lat;
      c.v = q.v; c.vx = Math.sin(c.h) * q.v; c.vz = Math.cos(c.h) * q.v; c.yaw = 0; c.vl = 0; c.slide = 0; c.aero = 0; c.thr = q.phase === 'out' ? 0.6 : 0.1; c.brk = 0;
      G.gearbox(c, dt);
      if (q.phase !== 'stop' && d >= out - 1) { c.pit = null; c.off = c.lat - T.line[c.i]; c.ghosted = 1.2; }
    }

    // classification; cars still running are placed by projecting their pace
    results() {
      const T = this.T, t = this.t;
      const rows = this.cars.map((c) => {
        let time = c.finT, lap = c.finLap;
        if (c.dead) return { car: c, lap: -1, raw: 1e9, time: 1e9 - c.prog, best: c.best, stops: c.stops, pen: 0, dnf: true };
        if (!c.finished) {
          const pace = Math.max(35, c.prog / Math.max(1, t));
          const lead = Math.max(...this.cars.map((o) => o.prog)), done = this.leaderDone;
          lap = done ? c.lap + 1 : this.laps; time = t + (lap * T.L - c.prog) / pace;
          if (!done) time = Math.max(time, t + (this.laps * T.L - c.prog) / 90);
          if (this.needStop && !c.stops) time += 17;
        }
        return { car: c, lap, raw: time, time: time + c.pen, best: c.best, stops: c.stops, pen: c.pen, est: !c.finished };
      });
      rows.sort((a, b) => b.lap - a.lap || a.time - b.time);
      rows.forEach((r, i) => { r.pos = i + 1; r.pts = r.dnf ? 0 : G.POINTS[i] || 0; r.gap = r.dnf ? 'Out' : i ? (r.lap < rows[0].lap ? '+' + (rows[0].lap - r.lap) + ' lap' + (rows[0].lap - r.lap > 1 ? 's' : '') : '+' + (r.time - rows[0].time).toFixed(3)) : G.fmt(r.time); });
      return rows;
    }
  }
  G.Race = Race;

  // Computer qualifying times, from the reference lap and each driver's skill.
  G.qualiTimes = function (T, level, wet, player, seed) {
    const r = G.rng(seed), lv = G.LEVELS[level];
    return G.DRIVERS.map((d, i) => i === player ? null : ({ id: i, time: T.refLap * G.QUALI(lv.pace * d[4] * (0.7 + 0.3 * G.TEAMS[d[3]].pace), wet) * (1 + (r() - 0.35) * 0.007) })).filter(Boolean);
  };
  G.QUALI = (skill, wet) => (0.98 + (1 - skill) * 0.93) * (wet ? 1.158 : 1);
})(typeof window !== 'undefined' ? window : globalThis);
