// Moving effects: smoke, spray, sparks, skid marks, rain and the driving-line guide.
(function () {
  const G = window.G, { clamp } = G;

  class Puffs { // one pooled point cloud with per-particle size, colour and fade
    constructor(scene, n, add) {
      this.n = n; this.k = 0; this.life = new Float32Array(n); this.max = new Float32Array(n); this.vel = new Float32Array(n * 3); this.grow = new Float32Array(n); this.alpha = new Float32Array(n); this.grav = new Float32Array(n);
      const g = (this.g = new THREE.BufferGeometry()); this.p = new Float32Array(n * 3).fill(-999); this.c = new Float32Array(n * 4); this.s = new Float32Array(n);
      g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('sz', new THREE.BufferAttribute(this.s, 1));
      const m = (this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 800 }, k: { value: 1 } },
        vertexShader: 'attribute vec4 col; attribute float sz; varying vec4 c; uniform float h; void main(){ c=col; vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=min(400.,sz*h/max(.4,-v.z)); }',
        fragmentShader: 'varying vec4 c; uniform float k; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=c.a*smoothstep(1.,.15,d); if(a<.004)discard; gl_FragColor=vec4(c.rgb*k,a); }' }));
      this.o = new THREE.Points(g, m); this.o.frustumCulled = false; this.o.renderOrder = 5; scene.add(this.o);
    }
    emit(x, y, z, vx, vy, vz, size, grow, life, r, g, b, a, grav = 0) {
      const i = this.k; this.k = (i + 1) % this.n; this.p.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.s[i] = size; this.grow[i] = grow; this.life[i] = this.max[i] = life; this.c.set([r, g, b, a], i * 4); this.alpha[i] = a; this.grav[i] = grav;
    }
    step(dt) {
      for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) continue; this.life[i] -= dt; const j = i * 3; if (this.life[i] <= 0) { this.p[j + 1] = -999; this.c[i * 4 + 3] = 0; continue; }
        this.vel[j + 1] -= this.grav[i] * dt; this.p[j] += this.vel[j] * dt; this.p[j + 1] += this.vel[j + 1] * dt; this.p[j + 2] += this.vel[j + 2] * dt; this.s[i] += this.grow[i] * dt; this.c[i * 4 + 3] = this.alpha[i] * (this.life[i] / this.max[i]); }
      for (const k of ['position', 'col', 'sz']) this.g.attributes[k].needsUpdate = true;
    }
  }

  class Skids {
    constructor(scene, n = 1500) {
      this.n = n; this.k = 0; this.last = new Map(); this.p = new Float32Array(n * 12); const idx = []; for (let i = 0; i < n; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
      const g = (this.g = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#08080a', transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
    }
    mark(key, x, y, z, nx, nz, on) {
      const q = this.last.get(key); if (!on) { if (q) this.last.delete(key); return; }
      const w = 0.15, cur = [x + nx * w, y + 0.024, z + nz * w, x - nx * w, y + 0.024, z - nz * w];
      if (q) { if ((q[0] - cur[0]) ** 2 + (q[2] - cur[2]) ** 2 < 0.3) return; this.p.set(q, this.k * 12); this.p.set(cur, this.k * 12 + 6); this.k = (this.k + 1) % this.n; this.g.attributes.position.needsUpdate = true; }
      this.last.set(key, cur);
    }
  }

  G.Fx = class {
    constructor(scene, T, o) { // o: {rainy, hdr, night}
      const wet = o.rainy; this.T = T; this.water = 0; this.rain_ = 0; this.smoke = new Puffs(scene, wet ? 1100 : 600, false); this.spark = new Puffs(scene, 260, true); this.skids = new Skids(scene); this.smoke.m.uniforms.k.value = o.hdr ? (o.night ? 0.22 : 0.62) : o.night ? 0.6 : 1; if (o.hdr) this.spark.m.uniforms.k.value = 7;
      if (wet) { const n = 1500, p = new Float32Array(n * 6); this.rs = Array.from({ length: n }, () => [Math.random() * 44 - 22, Math.random() * 18, Math.random() * 44 - 22]); this.rg = new THREE.BufferGeometry(); this.rg.setAttribute('position', new THREE.BufferAttribute(p, 3)); const l = (this.rl = new THREE.LineSegments(this.rg, new THREE.LineBasicMaterial({ color: '#cfdbe4', transparent: true, opacity: 0.34, depthWrite: false }))); l.frustumCulled = false; l.renderOrder = 6; scene.add(l); }
      // guide: chevrons on the racing line, coloured by how your speed compares with what is coming
      const n = (this.gn = 46), g = (this.gg = new THREE.BufferGeometry()); this.gp = new Float32Array(n * 18); this.gc = new Float32Array(n * 24); g.setAttribute('position', new THREE.BufferAttribute(this.gp, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.gc, 4)); const idx = []; for (let i = 0; i < n; i++) { const b = i * 6; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4, b + 4, b + 3, b + 5); } g.setIndex(idx);
      this.guide = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, toneMapped: false })); this.guide.frustumCulled = false; this.guide.renderOrder = 3; scene.add(this.guide);
    }
    line(c, on, grip) {
      this.guide.visible = on && !c.pit; if (!this.guide.visible) return;
      const T = this.T, gap = 5, s0 = Math.ceil((c.s + 7) / gap) * gap; let vOk = c.v;
      for (let i = 0; i < this.gn; i++) {
        const s = s0 + i * gap, j = Math.floor(s / T.ds) % T.N, d = s - c.s, lat = T.line[j], tgt = T.prof[j] * grip;
        const can = Math.sqrt(Math.max(0, vOk * vOk - 2 * 25 * grip * (0.5 + vOk / 90) * Math.max(0, d - 14))), over = Math.min(can, c.v) - tgt; // speed left if braking starts almost now
        const col = over > 3 ? [1, 0.13, 0.08] : over > -2.5 ? [1, 0.7, 0.05] : [0.12, 0.85, 0.5], a = clamp(1.25 - i / this.gn * 1.3, 0, 0.8) * clamp((d - 5) / 8, 0, 1);
        const A = T.at(s, lat + 0.62), B = T.at(s + 1.1, lat), C = T.at(s, lat - 0.62), A2 = T.at(s + 1, lat + 0.62), B2 = T.at(s + 2.1, lat), C2 = T.at(s + 1, lat - 0.62);
        [A, A2, B, B2, C, C2].forEach((p, k) => { this.gp.set([p.x, p.y + 0.03, p.z], i * 18 + k * 3); this.gc.set([...col, a], i * 24 + k * 4); });
      }
      this.gg.attributes.position.needsUpdate = this.gg.attributes.color.needsUpdate = true;
    }
    cars(cars, cam, dt) {
      this.wet = this.water > 0.22;
      for (const c of cars) { if (c.out) continue;
        const d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2; if (d2 > 160 * 160) continue;
        const f = [Math.sin(c.h), Math.cos(c.h)], l = [f[1], -f[0]], lock = c.brk > 0.92 && c.v > 14 && c.v < 60 && c.player, slip = c.slide > 0.32 || lock;
        for (const s of [1, -1]) for (const z of [-1.65, 1.75]) {
          const x = c.x + l[0] * 0.78 * s + f[0] * z, zz = c.z + l[1] * 0.78 * s + f[1] * z;
          if (!this.wet) this.skids.mark(c.id * 4 + (s > 0 ? 1 : 0) + (z > 0 ? 2 : 0), x, c.y, zz, l[0], l[1], slip && !c.onGrass && (z < 0 || lock));
          if (z > 0) continue;
          if (this.wet && c.v > 14 && Math.random() < dt * 80 * Math.min(1, this.water * 1.4)) this.smoke.emit(x, c.y + 0.3, zz, c.vx * 0.35, 1.4 + Math.random() * 2 * c.v / 60, c.vz * 0.35, 0.9, 4.2, 0.75, 0.74, 0.78, 0.82, 0.13 + 0.1 * c.v / 90);
          else if (c.onGrass && c.v > 8 && Math.random() < dt * 40) this.smoke.emit(x, c.y + 0.2, zz, c.vx * 0.3 + Math.random() * 2 - 1, 1.2 + Math.random() * 2, c.vz * 0.3, 0.6, 2.8, 0.9, 0.52, 0.45, 0.3, 0.32);
          else if (c.slide > 0.5 && c.v > 6 && !c.onGrass && Math.random() < dt * 45) this.smoke.emit(x, c.y + 0.2, zz, c.vx * 0.25, 0.8, c.vz * 0.25, 0.5, 2.6, 0.9, 0.86, 0.86, 0.87, 0.24 * clamp(c.slide, 0, 1));
        }
        const T = this.T, crest = c.v > 74 && !this.wet && (T.y[(c.i + 5) % T.N] + T.y[(c.i + T.N - 5) % T.N] - 2 * T.y[c.i] > 0.012 || (c.id * 37 + Math.floor(c.prog / 60)) % 9 === 0);
        if (crest && Math.random() < dt * 34) for (let k = 0; k < 2; k++) this.spark.emit(c.x - f[0] * 1.9 + (Math.random() - 0.5) * 0.4, c.y + 0.08, c.z - f[1] * 1.9 + (Math.random() - 0.5) * 0.4, c.vx * 0.72 + (Math.random() - 0.5) * 5, 1 + Math.random() * 3.4, c.vz * 0.72 + (Math.random() - 0.5) * 5, 0.09, 0, 0.45, 1, 0.62, 0.2, 1, 9);
        if (c.hit > 4) for (let k = 0; k < 9; k++) this.spark.emit(c.x + f[0] * 1.5, c.y + 0.4, c.z + f[1] * 1.5, c.vx * 0.5 + (Math.random() - 0.5) * 11, 1 + Math.random() * 5, c.vz * 0.5 + (Math.random() - 0.5) * 11, 0.1, 0, 0.6, 1, 0.7, 0.35, 1, 9);
      }
      this.smoke.step(dt); this.spark.step(dt);
    }
    rain(cam, vel, dt) {
      if (!this.rl) return; this.rl.visible = this.rain_ > 0.03; if (!this.rl.visible) return; this.rl.material.opacity = 0.42 * this.rain_; const p = this.rg.attributes.position.array, wr = (v) => ((v % 44) + 66) % 44 - 22;
      this.rs.forEach((r, i) => { r[1] -= 26 * dt; if (r[1] < -3) r[1] += 18; const x = cam.x + wr(r[0] - cam.x), z = cam.z + wr(r[2] - cam.z), y = cam.y - 6 + r[1], j = i * 6; p[j] = x; p[j + 1] = y; p[j + 2] = z; p[j + 3] = x + vel.x * 0.012; p[j + 4] = y + 0.55; p[j + 5] = z + vel.z * 0.012; });
      this.rg.attributes.position.needsUpdate = true;
    }
    size(h) { this.smoke.m.uniforms.h.value = this.spark.m.uniforms.h.value = h; }
  };
})();
