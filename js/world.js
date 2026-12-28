// Scenery around a circuit: sky, light, ground, road, kerbs, barriers, pits, stands and themed props.
(function () {
  const G = window.G, { clamp, lerp, smooth } = G;
  const lin = (h) => new THREE.Color(h).convertSRGBToLinear();

  G.THEMES = {
    coast: { top: '#2f7fc4', mid: '#a9d6ea', low: '#ffd9a6', sun: '#ffe2b0', sunDir: [-0.62, 0.42, -0.5], sunI: 2.5, hemi: ['#bfe0f5', '#b48a5a', 0.75], fog: '#e8d3b6', fogD: 0.00062, ground: '#b9a05f', ground2: '#7f8a4a', verge: '#a79c58', road: '#4c4d50', kerb: ['#e23b2e', '#f7f3ea'], cloud: 0.55, exp: 0.96 },
    forest: { top: '#4a86b8', mid: '#b9d2dd', low: '#e6ebe4', sun: '#fff3d8', sunDir: [0.5, 0.55, -0.45], sunI: 2.2, hemi: ['#cfe3ee', '#4c5a34', 0.8], fog: '#c4d3d2', fogD: 0.0011, ground: '#4f6b33', ground2: '#3a5429', verge: '#5d7d38', road: '#45474a', kerb: ['#1d5fb8', '#f4f4f0'], cloud: 0.75, exp: 0.95 },
    city: { top: '#070d1f', mid: '#1b2444', low: '#6d4a63', sun: '#e6ecff', sunDir: [0.25, 0.85, -0.3], sunI: 1.35, hemi: ['#8d9ccc', '#3b3444', 0.72], fog: '#2c2c4a', fogD: 0.0011, ground: '#3d3f47', ground2: '#34363e', verge: '#5b5d64', road: '#46484d', kerb: ['#f0a51e', '#f4f4f0'], cloud: 0.2, exp: 1.08, night: true },
    desert: { top: '#2c3f7d', mid: '#cf9a94', low: '#ffcf98', sun: '#ffb877', sunDir: [-0.75, 0.26, 0.45], sunI: 2.5, hemi: ['#d9c3d6', '#b98a68', 1.0], fog: '#e0aa8a', fogD: 0.00075, ground: '#cda377', ground2: '#b5835c', verge: '#c9a27a', road: '#4e4a4a', kerb: ['#1c7c86', '#f7efe0'], cloud: 0.3, exp: 0.98 },
    alpine: { top: '#1f63b5', mid: '#8ec3ea', low: '#dcecf5', sun: '#fff6e6', sunDir: [0.45, 0.62, 0.4], sunI: 2.5, hemi: ['#cfe4f7', '#5e6b4c', 0.75], fog: '#c3d8e6', fogD: 0.00055, ground: '#66863f', ground2: '#4c7036', verge: '#6d9440', road: '#494b4f', kerb: ['#d22f3a', '#f7f7f5'], cloud: 0.5, exp: 0.92 },
    tropic: { top: '#1682c8', mid: '#8fdcec', low: '#fdf1cf', sun: '#fff0cc', sunDir: [-0.4, 0.66, -0.4], sunI: 2.5, hemi: ['#c8ecf5', '#6f8a4a', 0.78], fog: '#d3ecec', fogD: 0.0006, ground: '#5b8f3c', ground2: '#3f7a38', verge: '#74a544', road: '#4a4c50', kerb: ['#ff5f6d', '#fbfaf2'], cloud: 0.62, exp: 0.94 }
  };

  const WHITE = new THREE.Color(1, 1, 1);
  const canvasTex = (w, h, draw, rep) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  const DISP = 'italic 800 {}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif', font = (px) => DISP.replace('{}', px);

  G.skyMaterial = function (th) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: lin(th.top) }, mid: { value: lin(th.mid) }, low: { value: lin(th.low) }, sun: { value: lin(th.sun) }, dir: { value: new THREE.Vector3(...th.sunDir).normalize() }, cl: { value: th.cloud }, night: { value: th.night ? 1 : 0 }, gl: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }',
      fragmentShader: `varying vec3 d; uniform vec3 top,mid,low,sun,dir; uniform float cl,night,gl;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(low,mid,smoothstep(0.,.18,y)); c=mix(c,top,smoothstep(.1,.75,y));
          float s=max(dot(v,dir),0.); if(night<.5){ c+=sun*(pow(s,1400.)*26.+pow(s,60.)*.32+pow(s,6.)*.12)*(1.-gl); }
          else { vec2 g=floor(v.xz/(v.y+.25)*150.); float st=step(.9965,h(g))*smoothstep(.1,.4,v.y); c+=vec3(st*h(g+3.)*.7); }
          vec2 q=v.xz/(v.y+.16)*1.5; float f=smoothstep(1.-cl*.72,1.12,fb(q*1.3)+.28*fb(q*4.)); vec3 cc=mix(mix(low,vec3(1.),.7),sun,.3*pow(s,3.)); c=mix(c,night>.5?low*.5:cc,f*.8*smoothstep(.02,.2,v.y));
          gl_FragColor=vec4(c,1.); #include <encodings_fragment>
        }`.replace('; #include', ';\n#include').replace('fragment>\n', 'fragment>\n')
    });
  };

  const NOISE = 'float hh(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.55);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}';
  // broad tonal variation that hides texture repeats; roads also gain a water film with standing puddles
  function weathered(m, wet, road) {
    m.onBeforeCompile = (s) => {
      s.uniforms.wetness = wet; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWp; uniform float wetness; ' + NOISE)
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat big=vn(vWp*.045)*.6+vn(vWp*.17)*.4; diffuseColor.rgb*=mix(' + (road ? '.86,1.12' : '.72,1.22') + ',big)*mix(1.,' + (road ? '.38' : '.72') + ',wetness);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (road ? 'float pud=smoothstep(.52,.68,vn(vWp*vec2(.16,.13))*.65+vn(vWp*.6)*.35); roughnessFactor=mix(roughnessFactor,mix(.3,.045,pud),smoothstep(.02,.75,wetness));' : 'roughnessFactor=mix(roughnessFactor,.55,wetness);'));
    };
    m.customProgramCacheKey = () => (road ? 'road' : 'verge'); return m;
  }

  G.buildWorld = function (T, renderer, opt) {
    const th = Object.assign({}, G.THEMES[T.def.theme]), wet = false, kind = T.def.theme, wetU = { value: 0 }, N = T.N, rnd = G.rng(77), R = (a, b) => a + (b - a) * rnd();
    const gloom = Object.assign({}, th, th.night ? { cloud: 0.7, low: '#3a3350' } : { top: '#5b6873', mid: '#8b979f', low: '#b3babc', sun: '#cfd6da', cloud: 1.15, fog: '#9aa5aa' }); // the same place in heavy rain
    const scene = new THREE.Scene(), W = { scene, th, T, tick: [] };
    scene.fog = new THREE.FogExp2(lin(th.fog), th.fogD);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = th.exp;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), G.skyMaterial(th)); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky); W.sky = sky;
    const makeEnv = (look) => { // reflections come from the same sky
      const es = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), G.skyMaterial(look)));
      const fl = new THREE.Mesh(new THREE.CircleGeometry(48, 24), new THREE.MeshBasicMaterial({ color: lin(th.road) })); fl.rotation.x = -Math.PI / 2; fl.position.y = -4; es.add(fl);
      if (th.night) for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(5, 0.6, 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7, 6.4) })); const a = i * 0.63; b.position.set(Math.cos(a) * 18, 12, Math.sin(a) * 18); es.add(b); }
      const t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t;
    };
    W.env = makeEnv(th); W.envWet = opt.rainy ? makeEnv(gloom) : null; scene.environment = W.env;
    const hemi = new THREE.HemisphereLight(lin(th.hemi[0]), lin(th.hemi[1]), th.hemi[2]); scene.add(hemi);
    const sun = new THREE.DirectionalLight(lin(th.sun), th.sunI); sun.castShadow = true; sun.shadow.mapSize.set(opt.shadow, opt.shadow);
    Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 420 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target); W.sun = sun; W.sunDir = new THREE.Vector3(...th.sunDir).normalize();

    const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = o.rs !== false; m.castShadow = !!o.cs; if (o.ro) m.renderOrder = o.ro; scene.add(m); return m; };
    const wrap = (i) => ((i % N) + N) % N;
    const P = (i, lat, dy = 0) => { i = wrap(i); return [T.x[i] + T.tz[i] * lat, T.y[i] + dy, T.z[i] - T.tx[i] * lat]; };

    // strip between two lateral offsets. o: {from,to,step,uv,color,keep}
    function strip(a, b, ya, yb, o = {}) {
      const pos = [], uv = [], col = [], idx = [], st = o.step || 1, i0 = o.from || 0, i1 = o.to == null ? N : o.to;
      const f = (q, i) => (typeof q === 'function' ? q(wrap(i)) : q); let n = 0;
      for (let i = i0; i <= i1; i += st) {
        const la = f(a, i), lb = f(b, i); pos.push(...P(i, la, f(ya, i)), ...P(i, lb, f(yb, i)));
        const s = i * T.ds; uv.push(la / (o.us || 6), s / (o.vs || 6), lb / (o.us || 6), s / (o.vs || 6));
        if (o.color) { const c = o.color(wrap(i), i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
        if (i + st <= i1 && (!o.keep || o.keep(wrap(i)))) idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
        n += 2;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (o.color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      if (o.flip) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
      g.setIndex(idx); g.computeVertexNormals(); return g;
    }

    // ---- road
    const asphalt = canvasTex(512, 512, (x, w, h) => {
      x.fillStyle = '#c9c9c9'; x.fillRect(0, 0, w, h); const r = G.rng(5);
      for (let i = 0; i < 26000; i++) { const v = 150 + r() * 95; x.fillStyle = `rgba(${v},${v},${v},.5)`; x.fillRect(r() * w, r() * h, 1.6, 1.6); }
      for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(90,90,95,${r() * 0.07})`; x.fillRect(r() * w, 0, 8 + r() * 40, h); }
    }, true);
    const roadMat = weathered(new THREE.MeshStandardMaterial({ map: asphalt, bumpMap: opt.low ? null : asphalt, bumpScale: 0.012, color: lin(th.road).multiplyScalar(1.15), roughness: 0.92, envMapIntensity: 0.8 }), wetU, true);
    add(strip(T.hw, -T.hw, 0, 0, { us: 7, vs: 7 }), roadMat);
    // rubbered line, darkest where cars brake and turn
    const rub = canvasTex(64, 4, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(12,12,14,0)'); g.addColorStop(0.3, 'rgba(12,12,14,.5)'); g.addColorStop(0.5, 'rgba(12,12,14,.35)'); g.addColorStop(0.7, 'rgba(12,12,14,.5)'); g.addColorStop(1, 'rgba(12,12,14,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    { const g = strip((i) => T.line[i] + 1.9, (i) => T.line[i] - 1.9, 0.012, 0.012), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, i % 2, 0.5); add(g, new THREE.MeshBasicMaterial({ map: rub, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), { ro: 1 }); }
    const white = new THREE.MeshStandardMaterial({ color: lin('#e9e9e6'), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [1, -1]) add(strip(s > 0 ? T.hw : -T.hw + 0.16, s > 0 ? T.hw - 0.16 : -T.hw, 0.016, 0.016), white, { ro: 1 });

    // kerbs where the road bends
    const bend = new Uint8Array(N); for (let i = 0; i < N; i++) if (Math.abs(T.k[i]) > 0.0045) for (let j = -9; j <= 9; j++) bend[wrap(i + j)] = 1;
    const k0 = lin(th.kerb[0]), k1 = lin(th.kerb[1]);
    const kerbGeo = (s) => { // hard colour edges need separate vertices
      const pos = [], col = [], nrm = []; const w = kind === 'city' ? 0.8 : 1.25;
      for (let i = 0; i < N; i++) { if (!bend[i]) continue; const c = Math.floor(i / 1) % 2 ? k0 : k1, a = s * T.hw, b = s * (T.hw + w);
        const p = [P(i, a, 0.012), P(i, b, 0.075), P(i + 1, a, 0.012), P(i + 1, b, 0.075)], q = s > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2];
        for (const v of q) { pos.push(...p[v]); col.push(c.r, c.g, c.b); nrm.push(0, 1, 0); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); return g;
    };
    const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
    for (const s of [1, -1]) add(kerbGeo(s), kerbMat);

    // ---- verges out to the barrier
    const city = T.def.theme === 'city', pit = T.pit;
    const grass = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#d2d2d2'; x.fillRect(0, 0, w, h); const r = G.rng(9); for (let i = 0; i < 9000; i++) { const v = 150 + r() * 105; x.fillStyle = `rgba(${v},${v},${v * 0.92},.55)`; x.fillRect(r() * w, r() * h, 1.4, 1 + r() * 4); } }, true);
    const vergeCol = lin(th.verge), mow = vergeCol.clone().multiplyScalar(0.86), apron = lin(city ? '#4a4c52' : '#56575a');
    const isPit = (i) => { const s = i * T.ds; return s > pit.in - 30 || s < pit.out + 30; };
    const wallOut = (i, s) => (s === pit.side && isPit(i) ? Math.max(T.hw + 19, s > 0 ? T.wallL[i] : T.wallR[i]) : s > 0 ? T.wallL[i] : T.wallR[i]);
    W.wallOut = wallOut;
    const vergeMat = weathered(new THREE.MeshStandardMaterial({ map: city ? asphalt : grass, vertexColors: true, roughness: 1, envMapIntensity: 0.35 }), wetU, false);
    const outside = new Float32Array(N); // how much each point needs run-off: just past the outside of a bend
    for (let i = 0; i < N; i++) { const k = T.k[i]; if (Math.abs(k) > 0.007) for (let j = -14; j < 46; j++) { const q = wrap(i + j), w = Math.sin(clamp((j + 14) / 60, 0, 1) * Math.PI) ; if (Math.abs(outside[q]) < w) outside[q] = -Math.sign(k) * w; } }
    { const m = new Float32Array(N); for (let i = 0; i < N; i++) { let t = 0; for (let j = -6; j <= 6; j++) t += outside[wrap(i + j)]; m[i] = t / 13; } outside.set(m); }
    const gravel = lin(kind === 'desert' ? '#d9a872' : '#c3b393'), tarmac = lin('#66676b'), LANES = [0, 0.1, 0.2, 0.34, 0.36, 0.7, 0.86, 0.88, 1];
    for (const s of [1, -1]) { // several strips across, so grass, tarmac and gravel can sit side by side
      const pos = [], uv = [], col = [], idx = [], C = LANES.length, inner = (i) => T.hw + (bend[i] ? 0.6 : 0), outer = (i) => wallOut(i, s) + 0.6;
      for (let i = 0; i <= N; i++) { const q = wrap(i), a = inner(q), b = outer(q), need = outside[q] * s, pz = s === pit.side && isPit(q);
        LANES.forEach((f, j) => { const lat = s * lerp(a, b, f); pos.push(...P(i, lat, -0.015)); uv.push(lat / 5, (i * T.ds) / 5); let c = Math.floor(i / 7) % 2 ? vergeCol : mow; if (city) c = vergeCol; if (!city && need > 0.35) c = f < 0.35 ? tarmac : f < 0.87 ? gravel : c; if (pz) c = apron; col.push(c.r, c.g, c.b); });
        if (i < N) for (let j = 0; j < C - 1; j++) { const n = i * C + j; s > 0 ? idx.push(n, n + C, n + 1, n + 1, n + C, n + C + 1) : idx.push(n, n + 1, n + C, n + 1, n + C + 1, n + C); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(4) < 0) { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] *= -1; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } g.setIndex(idx); } add(g, vergeMat);
      const o2 = (i) => s * outer(i); add(strip(s > 0 ? (i) => o2(i) + 9 : o2, s > 0 ? o2 : (i) => o2(i) - 9, s > 0 ? -2.6 : -0.015, s > 0 ? -0.015 : -2.6, { us: 5, vs: 5, color: () => vergeCol }), vergeMat);
    }
    W.gravel = (i, side) => !city && outside[i] * side > 0.35;

    // ---- barriers
    const wallTex = canvasTex(1024, 64, (x, w, h) => {
      if (city) { x.fillStyle = '#c9cbd0'; x.fillRect(0, 0, w, h); } else { x.fillStyle = '#b4b9bd'; x.fillRect(0, 0, w, h); for (let i = 0; i < 3; i++) { x.fillStyle = '#8d9398'; x.fillRect(0, i * 21 + 17, w, 4); } }
      if (city) { const cs = ['#0f7c7a', '#c8186b', '#1a49c9', '#e0452b']; for (let i = 0; i < 4; i++) { x.fillStyle = cs[i]; x.fillRect(i * 256, 8, 250, 48); x.fillStyle = '#fff'; x.font = font(44); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(G.BRANDS[i * 2].toUpperCase(), i * 256 + 125, 34); } }
    }, true);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.7, metalness: city ? 0 : 0.3, side: THREE.DoubleSide });
    const HT = city ? 1.1 : 0.95;
    for (const s of [1, -1]) { const w = (i) => s * wallOut(i, s), g = strip(w, w, -0.1, HT, { step: 1 }), u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setXY(i, (Math.floor(i / 2) * T.ds * s) / 24 , i % 2); add(g, wallMat, { cs: !opt.low }); }
    if (city) { // catch fence
      const fence = canvasTex(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(200,205,215,.75)'; x.lineWidth = 2; x.beginPath(); for (let i = -64; i < 128; i += 16) { x.moveTo(i, 0); x.lineTo(i + 64, 64); x.moveTo(i + 64, 0); x.lineTo(i, 64); } x.stroke(); }, true);
      for (const s of [1, -1]) { const w = (i) => s * wallOut(i, s), g = strip(w, w, HT, 3.6, { keep: (i) => !(s === pit.side && isPit(i)) }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (Math.floor(i / 2) * T.ds) / 1.6, (i % 2) * 1.6);
        add(g, new THREE.MeshBasicMaterial({ map: fence, transparent: true, side: THREE.DoubleSide, opacity: 0.35, depthWrite: false }), { ro: 3 }); }
    }

    // ---- terrain
    const near = (px, pz) => { let b = 1e18, k = 0; for (let i = 0; i < N; i += 4) { const d = (T.x[i] - px) ** 2 + (T.z[i] - pz) ** 2; if (d < b) { b = d; k = i; } } return [Math.sqrt(b), k]; };
    const nz = (x, z) => Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013) + 0.5 * Math.sin(x * 0.027 + z * 0.021) + 0.25 * Math.sin(x * 0.06 - z * 0.05);
    const shore = kind === 'coast' || kind === 'tropic', far = (x, z) => Math.hypot(x, z - 350), ridge = (x, z) => 1 - Math.abs(Math.sin(x * 0.0042 + 0.7 * Math.sin(z * 0.003)) * Math.cos(z * 0.0051 + x * 0.0013));
    const wild = (x, z) => shore && z < -50 ? lerp(3, -14, smooth(-50, -120, z)) : kind === 'coast' ? 10 + smooth(100, 900, z) * 70 + nz(x, z) * 7 : kind === 'tropic' ? 7 + smooth(300, 1100, z) * 120 * ridge(x, z) + nz(x, z) * 6 : kind === 'forest' ? 22 + nz(x, z) * 13 + smooth(500, 1300, far(x, z)) * 90
      : kind === 'desert' ? 10 + nz(x * 0.8, z * 0.8) * 9 + (nz(x * 0.42 + 40, z * 0.42) > 0.55 ? smooth(520, 760, far(x, z)) * 85 : smooth(520, 1300, far(x, z)) * 18) : kind === 'alpine' ? 34 + nz(x, z) * 14 + smooth(480, 1150, far(x, z)) * (120 + 300 * ridge(x, z)) : z < -60 ? -9 : 1.6;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    const GX = opt.low ? 110 : 170, mar = 760, sx = x1 - x0 + 2 * mar, sz = z1 - z0 + 2 * mar;
    const tg = new THREE.PlaneGeometry(sx, sz, GX, GX); tg.rotateX(-Math.PI / 2); tg.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const g1 = lin(th.ground), g2 = lin(th.ground2), rock = lin('#9b8c78'), sand = lin('#efdcae'), stone = lin('#7d7f86'), mesa = lin('#a9694a'), tc = []; const H = (W.height = (px, pz, d, k) => { if (d == null) [d, k] = near(px, pz); return lerp(T.y[k] - 2.2, wild(px, pz), smooth(34, city ? 70 : 150, d)); });
    { const p = tg.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i), pz = p.getZ(i), y = H(px, pz); p.setY(i, y); const c = g1.clone().lerp(g2, clamp(0.5 + nz(px * 2.1, pz * 2.1) * 0.5, 0, 1)); if (shore && y < 2.2) c.lerp(kind === 'tropic' ? sand : rock, 0.85); if (!city && kind !== 'desert' && y > (kind === 'alpine' ? 120 : 70)) c.lerp(kind === 'alpine' ? stone : rock, smooth(kind === 'alpine' ? 110 : 70, kind === 'alpine' ? 170 : 110, y)); if (kind === 'alpine') c.lerp(WHITE, smooth(185, 235, y + nz(px * 3, pz * 3) * 16)); if (kind === 'desert' && y > 34) c.lerp(mesa, 0.7); tc.push(c.r, c.g, c.b); } }
    tg.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); tg.computeVertexNormals();
    add(tg, new THREE.MeshLambertMaterial({ vertexColors: true }));

    if (shore || city) { // sea or harbour
      const wn = canvasTex(256, 256, (x, w, h) => { const im = x.createImageData(w, h), t = Math.PI * 2 / w; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = Math.sin(i * t * 3 + j * t * 2) + Math.sin(j * t * 5 - i * t) + 0.6 * Math.sin(i * t * 9 + j * t * 7), b = Math.cos(i * t * 2 - j * t * 4) + 0.6 * Math.cos(i * t * 8 + j * t * 6), q = (j * w + i) * 4; im.data[q] = 128 + a * 22; im.data[q + 1] = 128 + b * 22; im.data[q + 2] = 250; im.data[q + 3] = 255; } x.putImageData(im, 0, 0); }, true);
      wn.encoding = THREE.LinearEncoding; wn.repeat.set(140, 60);
      const sea = add(new THREE.PlaneGeometry(6000, 2600), new THREE.MeshStandardMaterial({ color: lin(city ? '#0b1a30' : kind === 'tropic' ? '#17a5ad' : '#1d7f96'), roughness: 0.16, metalness: 0.25, normalMap: wn, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.1 }));
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, city ? -2.2 : -4.5, -1340 - (city ? 20 : 0)); W.tick.push((t) => { wn.offset.set(t * 0.012, t * 0.02); });
    }

    // ---- start line, grid boxes, gantry
    const flatQuad = (s, lat, w, l, mat, dy = 0.02) => { const a = T.at(s, lat), m = add(new THREE.PlaneGeometry(w, l), mat, { ro: 2 }); m.rotation.set(-Math.PI / 2, 0, a.h + Math.PI, 'YXZ'); m.rotation.set(0, a.h, 0); m.geometry.rotateX(-Math.PI / 2); m.position.set(a.x, a.y + dy, a.z); return m; };
    const chk = canvasTex(256, 32, (x) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f2f2f2'; x.fillRect(i * 8, j * 8, 8, 8); } });
    flatQuad(1.2, 0, T.hw * 2, 1.6, new THREE.MeshStandardMaterial({ map: chk, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }));
    { const parts = []; for (let i = 0; i < 22; i++) { const s = T.L - 9 - i * 8 + 3, lat = i % 2 ? -2.7 : 2.7, a = T.at(s, lat), m = new THREE.Matrix4().makeRotationY(a.h).setPosition(a.x, a.y + 0.022, a.z), q = (w, l, ox, oz) => { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); g.translate(ox, 0, oz); parts.push([g, lin('#ececec'), m]); }; q(2.4, 0.16, 0, 0); q(0.14, 1.3, 1.13, -0.7); q(0.14, 1.3, -1.13, -0.7); }
      add(G.mergeGeo(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }), { ro: 2 }); }
    { const a = T.at(6, 0), g = new THREE.Group(); g.position.set(a.x, a.y, a.z); g.rotation.y = a.h; scene.add(g);
      const steel = new THREE.MeshStandardMaterial({ color: lin('#2a2d33'), roughness: 0.5, metalness: 0.5 }), w = T.hw + 2.6;
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.4, 0.5), steel); p.position.set(s * w, 3.7, 0); p.castShadow = true; g.add(p); }
      const bn = canvasTex(1024, 96, (x) => { x.fillStyle = '#e0452b'; x.fillRect(0, 0, 1024, 96); x.fillStyle = '#fff'; x.font = font(76); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('OVERCUT   ' + T.def.name.toUpperCase(), 512, 52); });
      const bm = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.5, 1.5, 0.6), [steel, steel, steel, steel, steel, new THREE.MeshStandardMaterial({ map: bn, roughness: 0.6, emissive: th.night ? 0xffffff : 0, emissiveMap: bn, emissiveIntensity: th.night ? 0.7 : 0 })]); bm.position.y = 7; bm.castShadow = true; g.add(bm);
      W.lamps = []; for (let i = 0; i < 5; i++) { const pod = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.25, 0.3), steel); pod.position.set((2 - i) * 1.15, 5.55, -0.2); g.add(pod); for (const y of [5.85, 5.3]) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.23, 18), new THREE.MeshBasicMaterial({ color: '#2a0705' })); l.rotation.y = Math.PI; l.position.set((2 - i) * 1.15, y, -0.36); g.add(l); W.lamps.push({ l, i }); } } }

    // ---- pit wall, garages
    { const conc = new THREE.MeshStandardMaterial({ color: lin('#d5d6d6'), roughness: 0.8 }), s0 = pit.side, i0 = Math.round((pit.laneIn) / T.ds), i1 = Math.round((T.L + pit.laneOut) / T.ds);
      const w0 = s0 * pit.wall, w1 = s0 * (pit.wall + 0.35), hi = strip(Math.max(w0, w1), Math.min(w0, w1), 1.05, 1.05, { from: i0, to: i1 }); add(hi, conc);
      add(strip(w0, w0, 0, 1.05, { from: i0, to: i1 }), new THREE.MeshStandardMaterial({ color: lin('#e0452b'), roughness: 0.7, side: THREE.DoubleSide }), { cs: true }); add(strip(w1, w1, 0, 1.05, { from: i0, to: i1 }), new THREE.MeshStandardMaterial({ color: lin('#d5d6d6'), roughness: 0.8, side: THREE.DoubleSide }));
      const ln = s0 * (pit.lat + 1.9); add(strip(Math.max(ln, ln + 0.15), Math.min(ln, ln + 0.15), 0.01, 0.01, { from: i0, to: i1 }), white, { ro: 1 });
      G.TEAMS.forEach((tm, i) => { const s = pit.box0 + i * pit.boxStep, a = T.at(s, s0 * (T.hw + 24)), g = new THREE.Group(); g.position.set(a.x, a.y, a.z); g.rotation.y = a.h + (s0 > 0 ? -Math.PI / 2 : Math.PI / 2); scene.add(g);
        const sh = new THREE.Mesh(new THREE.BoxGeometry(13.8, 6.4, 9), new THREE.MeshStandardMaterial({ color: lin(city ? '#8d919c' : '#dcdcd8'), roughness: 0.8 })); sh.position.y = 3.2; sh.castShadow = true; g.add(sh);
        const face = canvasTex(256, 128, (x) => { x.fillStyle = tm.c1; x.fillRect(0, 0, 256, 34); x.fillStyle = G.inkOn(tm.c1); x.font = font(28); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(tm.name.toUpperCase(), 128, 19); x.fillStyle = '#fff3d6'; x.fillRect(12, 42, 232, 86); x.fillStyle = '#c9bfa8'; x.fillRect(12, 104, 232, 24); x.fillStyle = tm.c2; x.fillRect(30, 70, 40, 40); x.fillRect(186, 70, 40, 40); x.fillStyle = '#39404a'; x.fillRect(84, 58, 88, 10); });
        const fm = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 6.2), new THREE.MeshStandardMaterial({ map: face, roughness: 0.8, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: th.night ? 0.75 : 0.15 })); fm.position.set(0, 3.15, 4.52); g.add(fm);
        const b = T.at(s, s0 * (pit.lat + 3.6)), q = flatQuad(s, s0 * (pit.lat + 3.6), 2.6, 6.4, new THREE.MeshStandardMaterial({ color: lin(tm.c1), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 }), 0.012); q.position.set(b.x, b.y + 0.012, b.z); }); }

    // ---- grandstands with crowds
    const crowd = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#5b6068'; x.fillRect(0, 0, w, h); const r = G.rng(21), cs = ['#e0452b', '#f4f0e6', '#1a49c9', '#e2a90f', '#0f7c7a', '#c8186b', '#2d3138', '#f4f0e6']; for (let j = 0; j < 14; j++) for (let i = 0; i < 74; i++) { if (r() < 0.1) continue; const cx = i * 7 + r() * 2, cy = j * 18 + 5; x.fillStyle = cs[(r() * 8) | 0]; x.fillRect(cx, cy + 5, 6, 9); x.fillStyle = ['#e8bd98', '#b98a63', '#7d5638'][(r() * 3) | 0]; x.beginPath(); x.arc(cx + 3, cy + 3, 2.7, 0, 7); x.fill(); } }, true);
    const standMat = [new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.95, emissive: 0xffffff, emissiveMap: crowd, emissiveIntensity: th.night ? 0.28 : 0 }), new THREE.MeshStandardMaterial({ color: lin('#c7ccd0'), roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: lin('#e0452b'), roughness: 0.6 })];
    function stand(s, side, len) {
      const i = Math.round((s % T.L) / T.ds) % N, w = wallOut(i, side), a = T.at(s, side * (w + (city ? 2.5 : 5)));
      for (const d of [-len / 2, 0, len / 2]) { const q = T.at(s + d, side * (w + 16)); if (near(q.x, q.z)[0] < T.hw + 7) return; }
      const g = new THREE.Group(); g.position.set(a.x, a.y - 0.5, a.z); g.rotation.y = a.h + (side > 0 ? -Math.PI / 2 : Math.PI / 2); scene.add(g);
      const seat = new THREE.Mesh(new THREE.PlaneGeometry(len, 15), standMat[0].clone()); seat.material.map = crowd.clone(); seat.material.map.needsUpdate = true; seat.material.map.repeat.set(len / 40, 1); seat.material.emissiveMap = seat.material.map; seat.position.set(0, 5.4, -6); seat.rotation.x = -Math.PI / 2 + 0.62; seat.receiveShadow = true; g.add(seat);
      const base = new THREE.Mesh(new THREE.BoxGeometry(len, 2, 0.4), standMat[2]); base.position.set(0, 0.6, 0.3); g.add(base);
      const back = new THREE.Mesh(new THREE.BoxGeometry(len, 13, 0.5), standMat[1]); back.position.set(0, 6, -12.4); back.castShadow = true; g.add(back);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 0.35, 11), standMat[1]); roof.position.set(0, 13.4, -7.6); roof.rotation.x = 0.1; roof.castShadow = true; g.add(roof);
      for (let x = -len / 2 + 2; x <= len / 2; x += len / 4 - 1) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 13, 0.3), standMat[1]); p.position.set(x, 6.4, -4); g.add(p); }
    }
    stand(T.L - 60, -pit.side, 90); stand(T.L - 160, -pit.side, 90); stand(60, -pit.side, 90);
    { let last = -999; for (let i = 0; i < N; i += 6) { if (Math.abs(T.k[i]) < 0.011 || i * T.ds - last < 330 || isPit(i)) continue; last = i * T.ds; stand(i * T.ds - 34, T.k[i] > 0 ? -1 : 1, 46); } }

    // ---- brake boards, zone boards, billboards
    const sign = (s, side, txt, bg, fg, w, h, y, off) => { const i = Math.round((((s % T.L) + T.L) % T.L) / T.ds) % N, a = T.at(s, side * (T.wallAt(i, side) - (off == null ? 0.7 : off))); const tx = canvasTex(Math.round(128 * w / h), 128, (x, W2, H2) => { x.fillStyle = bg; x.fillRect(0, 0, W2, H2); x.fillStyle = fg; x.font = font(104); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, W2 / 2, H2 / 2 + 6, W2 - 12); });
      const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: th.night ? 0.6 : 0.05 })); m.position.set(a.x, a.y + y, a.z); m.rotation.y = a.h + Math.PI; return m; };
    for (let i = 0; i < N; i++) { // braking points: the profile starts falling from high speed
      const v = T.prof[i], j = wrap(i + 1); if (!(v > 68 && T.prof[j] < v && T.prof[wrap(i - 1)] <= v)) continue;
      let k = i; while (T.prof[wrap(k + 1)] < T.prof[wrap(k)]) k++; if (T.prof[wrap(k)] > v - 18) continue;
      const side = T.k[wrap(k)] > 0 ? -1 : 1, s = k * T.ds - 25; for (const d of [150, 100, 50]) sign(s - d + 0, side, String(d), '#f6f3ea', '#17181a', 1.5, 1, 1.9);
    }
    for (const q of T.zones) { sign(q.a, 1, 'AERO', '#0f7c7a', '#ffffff', 2.4, 1, 2.1); sign(q.a, -1, 'AERO', '#0f7c7a', '#ffffff', 2.4, 1, 2.1); }
    { let n = 0; const cs = [['#1a49c9', '#fff'], ['#f4f0e6', '#c8186b'], ['#e2a90f', '#23252b'], ['#0f7c7a', '#fff'], ['#e0452b', '#f7ead0']];
      if (!city) for (let i = 60; i < N; i += 130) { if (isPit(i)) continue; const c = cs[n % 5]; const side = n % 2 ? 1 : -1; const m = sign(i * T.ds, side, G.BRANDS[n % 10].toUpperCase(), c[0], c[1], 11, 2.2, 1.6, -2.2); m.rotation.y += -side * 0.9; n++; } }

    // ---- themed props
    // Big batches are split into map cells, so cells out of view cost nothing. Each cell shares the
    // vertex data but has its own bounding sphere; small props also stop being drawn far away.
    const cells = [], CELL = 170;
    const inst = (geo, mat, list, cs, far) => {
      const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3; if (tris * list.length < 9000) return batch(geo, mat, list, cs);
      geo.computeBoundingSphere(); const by = new Map(), reach = geo.boundingSphere.radius + geo.boundingSphere.center.length();
      for (const q of list) { const k = Math.floor(q.x / CELL) + ',' + Math.floor(q.z / CELL); if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
      for (const l of by.values()) {
        const g = new THREE.BufferGeometry(); g.index = geo.index; Object.assign(g.attributes, geo.attributes); for (const r of geo.groups) g.addGroup(r.start, r.count, r.materialIndex);
        const bb = new THREE.Box3(); let sm = 0; for (const q of l) { bb.expandByPoint(new THREE.Vector3(q.x, q.y, q.z)); sm = Math.max(sm, q.s.length ? Math.max(...q.s) : q.s); }
        g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += reach * sm;
        const m = batch(g, mat, l, cs); m.frustumCulled = true; if (far) cells.push({ m, far: far + g.boundingSphere.radius, x: g.boundingSphere.center.x, z: g.boundingSphere.center.z });
      }
    };
    const batch = (geo, mat, list, cs) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.r || 0, 0); if (q.s.length) o.scale.set(...q.s); else o.scale.setScalar(q.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, q.c || WHITE); }); m.castShadow = !!cs; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
    const scatter = (n, dmin, dmax, ok) => { const out = []; let guard = 0; while (out.length < n && guard++ < n * 14) { const px = R(x0 - dmax, x1 + dmax), pz = R(z0 - dmax, z1 + dmax), [d, k] = near(px, pz); if (d < dmin || d > dmax) continue; const s = k * T.ds, side = Math.sign((px - T.x[k]) * T.tz[k] - (pz - T.z[k]) * T.tx[k]); if (isPit(k) && d < 62 && (side === pit.side || d < 48)) continue; const y = H(px, pz, d, k); if (ok && !ok(px, pz, y, d)) continue; out.push({ x: px, z: pz, y: y - 0.3, d }); } return out; };
    const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const bush = ([a, b]) => G.mergeGeo([[0, 0.45, 0, 0.8], [0.6, 0.35, 0.3, 0.55], [-0.5, 0.4, -0.35, 0.6]].map(([x, y, z, q]) => { const g = new THREE.IcosahedronGeometry(q, 1); g.scale(1, 0.75, 1); return [g, (p) => lin(a).lerp(lin(b), clamp(p.y + 0.4, 0, 1)), new THREE.Matrix4().makeTranslation(x, y, z)]; }));
    const sails = () => { const boat = G.mergeGeo([[new THREE.BoxGeometry(2.4, 1.2, 8), lin('#f4f2ec'), new THREE.Matrix4().makeTranslation(0, 0.6, 0)], [(() => { const s = new THREE.Shape(); s.moveTo(-3.4, 0); s.lineTo(2.4, 0); s.lineTo(0.4, 11); const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }); g.rotateY(-Math.PI / 2); return g; })(), lin('#ffffff'), new THREE.Matrix4().makeTranslation(0, 1.6, 0)]]); inst(boat, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), Array.from({ length: 34 }, () => ({ x: R(-900, 900), z: R(-620, -170), y: -4.4, s: R(1, 2), r: R(-0.6, 0.6) + 1.2 }))); };
    const many = opt.low ? 0.45 : 1;
    const L = lin;
    if (kind === 'forest' || kind === 'alpine') {
      const con = G.mergeGeo([[new THREE.CylinderGeometry(0.22, 0.34, 3, 6), L('#5a4330'), new THREE.Matrix4().makeTranslation(0, 1.5, 0)], ...[[2.9, 5, 4], [2.3, 4.6, 6.6], [1.6, 4, 9.2], [0.9, 3, 11.4]].map(([r, h, y]) => [new THREE.ConeGeometry(r, h, 8), (p) => L('#274d2c').lerp(L('#5c8a43'), clamp(p.y / h * 0.5 + 0.5, 0, 1) * 0.55), new THREE.Matrix4().makeTranslation(0, y, 0)])]);
      const list = scatter(Math.round((kind === 'alpine' ? 1500 : 2300) * many), 36, 330, (x, z, y) => y < 130).map((q) => Object.assign(q, { s: R(0.75, 1.65), r: R(0, 6), c: new THREE.Color().setHSL(R(0.2, 0.36), 0.25, R(0.55, 0.85)) })); inst(con, treeMat, list, !opt.low);
      if (kind === 'forest') inst(bush(['#5d7f3a', '#46682f']), treeMat, scatter(Math.round(900 * many), 30, 120).map((q) => Object.assign(q, { s: R(0.7, 1.9), r: R(0, 6) })), false);
      const birch = G.mergeGeo([[new THREE.CylinderGeometry(0.12, 0.18, 5, 6), L('#e8e4da'), new THREE.Matrix4().makeTranslation(0, 2.5, 0)], ...[[0, 6.4, 0, 2.1], [1.1, 5.3, 0.4, 1.5], [-0.9, 5.6, -0.6, 1.6]].map(([x, y, z, r]) => [new THREE.IcosahedronGeometry(r, 1), L('#c79a2e'), new THREE.Matrix4().makeTranslation(x, y, z)])]);
      inst(birch, treeMat, scatter(Math.round((kind === 'alpine' ? 60 : 340) * many), 34, 110).map((q) => Object.assign(q, { s: R(0.8, 1.4), r: R(0, 6), c: new THREE.Color().setHSL(R(0.06, 0.16), 0.5, R(0.6, 0.85)) })), !opt.low);
      const cabin = G.mergeGeo([[new THREE.BoxGeometry(8, 4, 6), L(kind === 'alpine' ? '#7a5334' : '#8c3a2b'), new THREE.Matrix4().makeTranslation(0, 2, 0)], [(() => { const g = new THREE.CylinderGeometry(0.1, 5, 3.4, 4, 1); g.rotateY(Math.PI / 4); g.scale(1.25, 1, 0.95); return g; })(), L('#3b3f45'), new THREE.Matrix4().makeTranslation(0, 5.6, 0)], [new THREE.BoxGeometry(1.4, 1.2, 0.1), L('#ffe7ad'), new THREE.Matrix4().makeTranslation(2, 2.3, 3.02)], [new THREE.BoxGeometry(1.2, 2.3, 0.1), L('#f3ece0'), new THREE.Matrix4().makeTranslation(-1.6, 1.2, 3.02)]]);
      inst(cabin, treeMat, scatter(kind === 'alpine' ? 70 : 26, 60, 240, (x, z, y) => y < 110).map((q) => Object.assign(q, { s: 1.1, r: R(0, 6) })), true);
    } else if (kind === 'desert' || kind === 'tropic') {
      const frond = (a, len) => { const g = new THREE.PlaneGeometry(0.75, len, 1, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = (p.getY(i) + len / 2) / len, x = p.getX(i) * (1 - u * 0.8); p.setXYZ(i, x, 0.7 * u * len * 0.35 - u * u * len * 0.55 - Math.abs(x) * 0.3, u * len); } g.rotateY(a); g.computeVertexNormals(); return g; };
      const palm = G.mergeGeo([...[0, 1, 2, 3].map((i) => [new THREE.CylinderGeometry(0.16 + 0.02 * (3 - i), 0.2 + 0.02 * (3 - i), 2.3, 7), L(i % 2 ? '#8a6a48' : '#7c5d3e'), new THREE.Matrix4().makeTranslation(i * i * 0.09, 1.1 + i * 2.2, 0)]), ...Array.from({ length: 11 }, (_, i) => [frond((i / 11) * 6.28 + (i % 2) * 0.2, 3.6 + (i % 3) * 0.5), L(i % 2 ? '#6fb04a' : '#93c75c'), new THREE.Matrix4().makeTranslation(0.85, 8.7 + (i % 2) * 0.15, 0)])]);
      const leaf = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); inst(palm, leaf, scatter(Math.round((kind === 'tropic' ? 900 : 260) * many), 33, kind === 'tropic' ? 260 : 170, (x, z, y) => y > 1 && y < 60).map((q) => Object.assign(q, { s: R(0.75, 1.4), r: R(0, 6) })), !opt.low);
      if (kind === 'tropic') {
        inst(bush(['#3f8a3a', '#7bb24a']), treeMat, scatter(Math.round(1300 * many), 30, 220, (x, z, y) => y > 1).map((q) => Object.assign(q, { s: R(0.9, 3), r: R(0, 6) })), false);
        const hut = G.mergeGeo([[new THREE.BoxGeometry(7, 3.4, 6), L('#ffffff'), new THREE.Matrix4().makeTranslation(0, 2.6, 0)], [(() => { const g = new THREE.CylinderGeometry(0.6, 6.2, 2.6, 4); g.rotateY(Math.PI / 4); return g; })(), L('#b98b4e'), new THREE.Matrix4().makeTranslation(0, 5.4, 0)], [new THREE.BoxGeometry(9, 0.3, 8.6), L('#8a6a48'), new THREE.Matrix4().makeTranslation(0, 0.8, 0.8)], ...[-2, 2].map((x) => [new THREE.BoxGeometry(1.5, 1.5, 0.1), L('#2f7f96'), new THREE.Matrix4().makeTranslation(x, 2.8, 3.03)])]), hc = ['#ff9d8a', '#7fd4cf', '#ffe08a', '#f5f1e6', '#a7c8f0'];
        inst(hut, treeMat, scatter(110, 60, 300, (x, z, y) => y > 3 && y < 50).map((q) => Object.assign(q, { s: R(0.9, 1.4), r: R(0, 6), c: lin(hc[(rnd() * 5) | 0]) })), !opt.low);
        const isle = Array.from({ length: 8 }, (_, i) => ({ x: -1300 + i * 370 + R(-80, 80), z: R(-1400, -700), y: -10, s: [R(70, 150), R(30, 90), R(50, 100)], r: R(0, 3) })); inst(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: lin('#4a8a45') }), isle);
        sails();
      } else {
        const adobe = G.mergeGeo([[new THREE.BoxGeometry(10, 5, 8), L('#ffffff'), new THREE.Matrix4().makeTranslation(0, 2.5, 0)], [new THREE.BoxGeometry(5, 4, 5), L('#fbeedd'), new THREE.Matrix4().makeTranslation(-1.6, 6.8, 0)], [new THREE.BoxGeometry(10.4, 0.5, 8.4), L('#e2c19a'), new THREE.Matrix4().makeTranslation(0, 5.1, 0)], ...[-3, 0, 3].map((x) => [new THREE.BoxGeometry(1, 1.9, 0.1), L('#ffc46b'), new THREE.Matrix4().makeTranslation(x, 2.2, 4.04)])]);
        inst(adobe, treeMat, scatter(150, 60, 300, (x, z) => nz(x * 1.9, z * 1.9) > 0).map((q) => Object.assign(q, { s: [R(0.8, 1.6), R(0.7, 1.9), R(0.8, 1.4)], r: Math.round(R(0, 4)) * 0.4, c: lin(['#e0ab78', '#d6956a', '#ecc79a', '#c98660'][(rnd() * 4) | 0]) })), !opt.low);
        inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: lin('#b06a43') }), scatter(Math.round(600 * many), 32, 300).map((q) => Object.assign(q, { s: [R(0.5, 3.4), R(0.4, 2.6), R(0.5, 3)], r: R(0, 6) })), !opt.low);
        inst(bush(['#8f8a4e', '#a89a58']), treeMat, scatter(Math.round(700 * many), 30, 200).map((q) => Object.assign(q, { s: R(0.4, 1.1), r: R(0, 6) })), false);
        const spire = G.mergeGeo([[new THREE.CylinderGeometry(2, 2.6, 26, 10), L('#ecc79a'), new THREE.Matrix4().makeTranslation(0, 13, 0)], [new THREE.CylinderGeometry(3, 3, 1, 10), L('#d6956a'), new THREE.Matrix4().makeTranslation(0, 24, 0)], [new THREE.SphereGeometry(2.3, 12, 8), L('#1c7c86'), new THREE.Matrix4().makeTranslation(0, 27, 0)]]); inst(spire, treeMat, scatter(9, 90, 260).map((q) => Object.assign(q, { s: R(0.8, 1.5), r: 0 })), true);
      }
    } else if (kind === 'coast') {
      const cyp = G.mergeGeo([[(() => { const g = new THREE.SphereGeometry(1, 9, 9); g.scale(1, 5, 1); return g; })(), (p) => L('#33532f').lerp(L('#6d8a45'), clamp(p.y / 10 + 0.4, 0, 1) * 0.6), new THREE.Matrix4().makeTranslation(0, 5.4, 0)], [new THREE.CylinderGeometry(0.18, 0.22, 1.4, 6), L('#6a4f35'), new THREE.Matrix4().makeTranslation(0, 0.7, 0)]]);
      const dry = (x, z, y) => y > 2;
      inst(cyp, treeMat, scatter(Math.round(420 * many), 34, 260, dry).map((q) => Object.assign(q, { s: R(0.8, 1.5), r: R(0, 6), c: new THREE.Color().setHSL(0.2, 0.2, R(0.6, 0.85)) })), !opt.low);
      const pine = G.mergeGeo([[new THREE.CylinderGeometry(0.2, 0.34, 7, 6), L('#7b5a3c'), new THREE.Matrix4().makeTranslation(0, 3.5, 0)], ...[[0, 7.6, 0, 3.2], [2.2, 7.1, 0.8, 2.2], [-2, 7.3, -1, 2.4]].map(([x, y, z, r]) => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, 0.42, 1); return [g, (p) => L('#4d6b33').lerp(L('#8ba24e'), clamp(p.y / 3 + 0.4, 0, 1) * 0.7), new THREE.Matrix4().makeTranslation(x, y, z)]; })]);
      inst(pine, treeMat, scatter(Math.round(340 * many), 34, 240, dry).map((q) => Object.assign(q, { s: R(0.8, 1.35), r: R(0, 6) })), !opt.low);
      const pastel = ['#f3e3c4', '#e9b08a', '#f0d08a', '#e58f77', '#f5efe2', '#d9c6b0'];
      const house = G.mergeGeo([[new THREE.BoxGeometry(9, 7, 8), L('#ffffff'), new THREE.Matrix4().makeTranslation(0, 3.5, 0)], [(() => { const g = new THREE.CylinderGeometry(0.1, 6.4, 2.4, 4); g.rotateY(Math.PI / 4); return g; })(), L('#c4643c'), new THREE.Matrix4().makeTranslation(0, 8.2, 0)], ...[-2.8, 0, 2.8].flatMap((x) => [2, 5].flatMap((y) => [4.02, -4.02].map((z) => [new THREE.BoxGeometry(1.1, 1.6, 0.1), L('#3f6a78'), new THREE.Matrix4().makeTranslation(x, y, z)])))]);
      inst(house, treeMat, scatter(130, 66, 330, (x, z, y) => y > 4 && nz(x * 1.7, z * 1.7) > 0.1).map((q) => Object.assign(q, { s: [R(0.8, 1.4), R(0.8, 1.6), R(0.8, 1.3)], r: Math.round(R(0, 4)) * 0.4, c: lin(pastel[(rnd() * 6) | 0]) })), !opt.low);
      sails(); inst(bush(['#7d8a45', '#a8a55a']), treeMat, scatter(Math.round(900 * many), 30, 200, dry).map((q) => Object.assign(q, { s: R(0.5, 1.6), r: R(0, 6) })), false);
      inst(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: lin('#a08d72') }), Array.from({ length: 9 }, (_, i) => ({ x: -1500 + i * 380 + R(-60, 60), z: R(-1500, -1100), y: -12, s: [R(120, 240), R(40, 110), R(80, 140)], r: R(0, 3) })));
    } else {
      const win = canvasTex(128, 256, (x, w, h) => { x.fillStyle = '#12141d'; x.fillRect(0, 0, w, h); const r = G.rng(33); for (let j = 0; j < 32; j++) for (let i = 0; i < 12; i++) { const q = r(); x.fillStyle = q < 0.36 ? ['#ffd996', '#ffe9c4', '#bcd6ff', '#ffbe6e'][(r() * 4) | 0] : '#232737'; x.fillRect(i * 10.6 + 2, j * 8 + 2, 7, 4.6); } }, true);
      const roofC = lin('#1b1d26'), bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
      const uv = bg.attributes.uv; const mats = [0, 0, 1, 1, 0, 0].map((r) => r ? new THREE.MeshLambertMaterial({ color: roofC }) : new THREE.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.35, metalness: 0.2 }));
      const tall = scatter(Math.round(330 * (opt.low ? 0.6 : 1)), 44, 330, (x, z) => z > -45).map((q) => { const h = R(14, 34) + (rnd() < 0.3 ? R(20, 90) : 0) * smooth(40, 130, q.d); return Object.assign(q, { y: -1, s: [R(15, 28), h, R(15, 28)], r: 0, c: new THREE.Color().setHSL(R(0.55, 0.75), 0.15, R(0.6, 0.95)) }); });
      inst(bg, mats, tall);
      const sky2 = Array.from({ length: 90 }, () => { const a = R(0, 6.28), r = R(1150, 1500); return { x: Math.cos(a) * r, z: 300 + Math.sin(a) * r, y: -3, s: [R(30, 70), R(50, 230), R(30, 70)], r: 0 }; }); inst(bg, mats, sky2);
      // floodlight masts
      const mast = G.mergeGeo([[new THREE.CylinderGeometry(0.13, 0.2, 13, 6), lin('#4a4e58'), new THREE.Matrix4().makeTranslation(0, 6.5, 0)], [new THREE.BoxGeometry(0.2, 0.25, 5), lin('#4a4e58'), new THREE.Matrix4().makeTranslation(0, 13, 2.2)]]), ml = [], heads = [];
      for (let i = 0; i < N; i += 17) { const side = (i / 17) % 2 ? 1 : -1, w = wallOut(i, side) + 1, p = P(i, side * w), r = Math.atan2(T.tz[i] * -side, -T.tx[i] * -side); if (near(p[0], p[2])[0] < T.hw + 1.5) continue; ml.push({ x: p[0], y: p[1], z: p[2], s: 1, r }); heads.push(p[0] + Math.sin(r) * 4.2, p[1] + 12.8, p[2] + Math.cos(r) * 4.2); }
      inst(mast, treeMat, ml); inst(new THREE.BoxGeometry(1.1, 0.16, 1.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.7, 6), fog: false }), ml.map((_, i) => ({ x: heads[i * 3], y: heads[i * 3 + 1], z: heads[i * 3 + 2], s: 1, r: ml[i].r })));
      const glow = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,246,222,.95)'); g.addColorStop(0.2, 'rgba(255,238,200,.35)'); g.addColorStop(1, 'rgba(255,230,190,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(heads, 3)); const pt = new THREE.Points(pg, new THREE.PointsMaterial({ map: glow, size: 9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pt.frustumCulled = false; scene.add(pt);
      // pools of light on the road
      const pool = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,210,.34)'); g.addColorStop(1, 'rgba(255,240,210,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }); const pgm = new THREE.PlaneGeometry(22, 22); pgm.rotateX(-Math.PI / 2);
      const pl = inst(pgm, new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }), ml.map((_, i) => ({ x: heads[i * 3], y: heads[i * 3 + 1] - 12.74, z: heads[i * 3 + 2], s: 1 }))); pl.renderOrder = 2; pl.receiveShadow = false;
      // yachts in the harbour
      const yacht = G.mergeGeo([[new THREE.BoxGeometry(4, 2, 18), lin('#e8eaf0'), new THREE.Matrix4().makeTranslation(0, 1, 0)], [new THREE.BoxGeometry(3.2, 1.6, 9), lin('#ffe6ae'), new THREE.Matrix4().makeTranslation(0, 2.8, -1)], [new THREE.BoxGeometry(3, 0.3, 10), lin('#e8eaf0'), new THREE.Matrix4().makeTranslation(0, 3.7, -1)]]);
      inst(yacht, new THREE.MeshBasicMaterial({ vertexColors: true, color: '#9a9db0' }), Array.from({ length: 40 }, (_, i) => ({ x: -560 + i * 29 + R(-4, 4), y: -2.3, z: -84 - (i % 3) * 26, s: R(0.9, 1.5), r: R(-0.1, 0.1) })));
    }

    // ---- tyre barriers, marshal lights, screens, flags, balloons, a filming helicopter
    if (!city) { const st = []; for (let i = 0; i < N; i++) for (const s of [1, -1]) { if (outside[i] * s < 0.5 || isPit(i)) continue; for (const [d, h] of [[0.45, 0], [0.45, 0.42]]) { const p = P(i, s * (wallOut(i, s) - d)); st.push({ x: p[0], y: p[1] + h, z: p[2], s: 1, r: rnd() * 6, c: lin(Math.floor(i / 3) % 2 ? '#f2f2ee' : th.kerb[0]) }); } }
      const ty = new THREE.TorusGeometry(0.42, 0.21, 5, 9); ty.rotateX(Math.PI / 2); ty.translate(0, 0.2, 0); if (st.length) inst(ty, new THREE.MeshLambertMaterial({ color: '#ffffff' }), st, !opt.low, 520); }
    W.panels = []; for (let s = 90; s < T.L - 60; s += 210) { const i = Math.round(s / T.ds) % N, sd = (s / 210) % 2 < 1 ? 1 : -1, a = T.at(s, sd * (T.wallAt(i, sd) + 0.8)), m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1), new THREE.MeshBasicMaterial({ color: '#0a120c' })); m.position.set(a.x, a.y + 2.7, a.z); m.rotation.y = a.h + Math.PI + sd * 0.25; const f = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 0.14), new THREE.MeshLambertMaterial({ color: '#15171b' })); f.position.z = -0.09; m.add(f); const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), f.material); p.position.set(0, -1.6, -0.1); m.add(p); scene.add(m); W.panels.push({ m, s }); }
    W.flag = (mode, at, t) => { const on = Math.floor(t * 3.2) % 2; for (const q of W.panels) { const near2 = mode === 'yellow' && ((at - q.s + T.L) % T.L) < 480; q.m.material.color.setRGB(...(mode === 'vsc' || near2 ? (on ? [4, 2.6, 0.1] : [0.12, 0.08, 0]) : mode === 'green' ? [0.2, 3.2, 0.7] : mode === 'end' ? (on ? [2.4, 2.4, 2.4] : [0.05, 0.05, 0.05]) : [0.02, 0.05, 0.03])); } };
    { const mk = (s, side) => { const i = Math.round(((s + T.L) % T.L) / T.ds) % N, w = wallOut(i, side) + (city ? 3 : 7), a = T.at(s, side * w); if (near(a.x, a.z)[0] < T.hw + 4) return; const g = new THREE.Group(); g.position.set(a.x, a.y, a.z); g.rotation.y = a.h + Math.PI + side * 0.6; const st = new THREE.MeshLambertMaterial({ color: '#2a2d33' }); const b = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.8, 0.6), st); b.position.set(0, 7, -0.35); b.castShadow = true; g.add(b); for (const x of [-3.6, 3.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.4), st); p.position.set(x, 2, -0.4); g.add(p); } const sc = new THREE.Mesh(new THREE.PlaneGeometry(9, 5.1), new THREE.MeshBasicMaterial({ map: scr, color: new THREE.Color(1.25, 1.25, 1.25) })); sc.position.set(0, 7, 0); g.add(sc); scene.add(g); };
      const sc = document.createElement('canvas'); sc.width = 384; sc.height = 216; const scr = new THREE.CanvasTexture(sc); scr.encoding = THREE.sRGBEncoding; W.screen = (rows) => { const x = sc.getContext('2d'); x.fillStyle = '#141518'; x.fillRect(0, 0, 384, 216); x.fillStyle = '#e0452b'; x.fillRect(0, 0, 384, 36); x.fillStyle = '#fff'; x.font = font(30); x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(rows.title, 14, 19); rows.list.forEach((q, i) => { const y = 56 + i * 32; x.fillStyle = q.color; x.fillRect(44, y - 11, 8, 24); x.fillStyle = '#f6f4ee'; x.textAlign = 'left'; x.fillText(String(i + 1), 14, y + 2); x.fillText(q.name, 64, y + 2); x.textAlign = 'right'; x.fillText(q.gap, 370, y + 2); }); scr.needsUpdate = true; }; W.screen({ title: T.def.name.toUpperCase(), list: [] });
      mk(215, -pit.side); let last = -900; for (let i = 0; i < N; i += 5) { if (Math.abs(outside[i]) > 0.8 && i * T.ds - last > 700 && !isPit(i)) { last = i * T.ds; mk(last + 45, Math.sign(outside[i])); } } }
    { const fl = [], poles = [], cs = G.TEAMS.map((q) => lin(q.c1)); for (let k = 0; k < 40; k++) { const s = T.L - 230 + k * 11, i = Math.round((s % T.L) / T.ds) % N, sd = -pit.side, a = T.at(s, sd * (wallOut(i, sd) + (city ? 21 : 24))); if (near(a.x, a.z)[0] < T.hw + 9) continue; fl.push({ x: a.x, y: a.y + 14, z: a.z, s: 1, r: a.h, c: cs[k % 11] }); poles.push({ x: a.x, y: a.y, z: a.z, s: 1, r: 0 }); }
      const fg = new THREE.PlaneGeometry(3.2, 2, 8, 1); fg.translate(1.6, 1.6, 0); const fm = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), tu = { value: 0 }; fm.onBeforeCompile = (q) => { q.uniforms.tt = tu; q.vertexShader = 'uniform float tt;\n' + q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z+=sin(position.x*2.2-tt*7.+instanceMatrix[3].x)*.16*position.x;'); }; if (fl.length) { inst(fg, fm, fl); const pg = new THREE.CylinderGeometry(0.07, 0.09, 17, 6); pg.translate(0, 8.4, 0); inst(pg, new THREE.MeshLambertMaterial({ color: '#d8dadd' }), poles); } W.tick.push((t) => { tu.value = t; }); }
    if (!th.night) { const bg = new THREE.SphereGeometry(9, 20, 16), p = bg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const k = 1 - 0.62 * smooth(0, -9, y); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, y * 1.35); } } bg.computeVertexNormals(); const bs = [];
      for (let i = 0; i < 6; i++) { const t = G.TEAMS[(i * 2) % 11], a = lin(t.c1), b = lin(t.c2), g = G.mergeGeo([[bg.clone(), (v) => (Math.floor((Math.atan2(v.x, v.z) / 6.283 + 0.5) * 12 - 0.001) % 2 ? a : b)], [new THREE.BoxGeometry(2, 1.6, 2), lin('#7b5a3c'), new THREE.Matrix4().makeTranslation(0, -16, 0)]]), m = new THREE.Mesh(g, treeMat); const an = i * 1.05 + 0.4; m.position.set(Math.cos(an) * 620, 120 + i * 22, 380 + Math.sin(an) * 620); scene.add(m); bs.push(m); } W.tick.push((t) => bs.forEach((m, i) => { m.position.y += Math.sin(t * 0.4 + i) * 0.006; m.rotation.y = t * 0.03 + i; })); }
    { const h = new THREE.Group(), bm = new THREE.MeshLambertMaterial({ color: '#e0452b' }), dk = new THREE.MeshLambertMaterial({ color: '#1b1d22' }), b = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), bm); b.scale.set(0.9, 0.95, 1.7); const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.4, 5, 8), bm); tl.rotation.x = Math.PI / 2; tl.position.z = -4; const w = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), dk); w.scale.set(0.95, 0.8, 1.2); w.position.set(0, 0.25, 1.1); const ro = new THREE.Mesh(new THREE.BoxGeometry(11, 0.05, 0.35), dk); ro.position.y = 1.7; const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.8), bm); fin.position.set(0, 0.6, -6.3); h.add(b, tl, w, ro, fin); for (const x of [-0.9, 0.9]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5), dk); k.rotation.x = Math.PI / 2; k.position.set(x, -1.7, 0); h.add(k); } scene.add(h); W.heli = h;
      W.chase = (p, t) => { const a = t * 0.13, x = p.x + Math.cos(a) * 95, z = p.z + Math.sin(a) * 95; h.position.lerp(new THREE.Vector3(x, p.y + 46, z), 0.012); h.lookAt(p.x, h.position.y - 8, p.z); ro.rotation.y = t * 38; }; h.position.set(T.x[0] + 60, 60, T.z[0] + 60); }
    if (!opt.low && !city && kind !== 'desert') { // tufts of grass near the road
      const bl = [], tri = (x, z, h, a) => { const dx = Math.cos(a) * 0.035, dz = Math.sin(a) * 0.035; bl.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + dz * 2.4, h, z + dx * 2.4); }; for (let i = 0; i < 9; i++) { const q = [R(-0.3, 0.3), R(-0.3, 0.3), R(0.12, 0.34), R(0, 6)]; tri(...q); q[3] += Math.PI; tri(...q); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bl, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bl.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); const ls = [];
      for (let k = 0; k < 16000; k++) { const i = (rnd() * N) | 0, s = rnd() < 0.5 ? 1 : -1, w = wallOut(i, s); if ((s === pit.side && isPit(i)) || outside[i] * s > 0.3) continue; const p = P(i, s * lerp(T.hw + 2, w + 0.2, Math.sqrt(rnd())), -0.03); ls.push({ x: p[0], y: p[1], z: p[2], s: R(0.8, 1.9), r: R(0, 6), c: vergeCol.clone().multiplyScalar(R(0.75, 1.3)) }); } inst(g, new THREE.MeshLambertMaterial({ color: '#ffffff' }), ls, false, 230); }

    // rain and track water change the light, the sky and the road as the race runs
    { const su = sky.material.uniforms, cols = [['top', 'top'], ['mid', 'mid'], ['low', 'low'], ['sun', 'sun']].map(([k]) => [k, lin(th[k]), lin(gloom[k])]), f0 = lin(th.fog), f1 = lin(gloom.fog); let shown = -1;
      W.weather = (rain, water) => { wetU.value = water; roadMat.envMapIntensity = lerp(0.8, th.night ? 2.2 : 1.25, water); const r = Math.min(1, rain * 1.15), key = Math.round(r * 200); if (key === shown) return; shown = key; for (const [k, a, b] of cols) su[k].value.copy(a).lerp(b, r); su.cl.value = lerp(th.cloud, gloom.cloud, r); su.gl.value = r; scene.fog.color.copy(f0).lerp(f1, r); scene.fog.density = th.fogD * lerp(1, 2.1, r); sun.intensity = th.sunI * lerp(1, th.night ? 0.8 : 0.28, r); hemi.intensity = th.hemi[2] * lerp(1, th.night ? 1 : 1.35, r); scene.environment = r > 0.5 && W.envWet ? W.envWet : W.env; }; }

    W.lights = (n, go) => { for (const { l, i } of W.lamps) l.material.color.setRGB(...(i < n ? [6, 0.35, 0.12] : [0.02, 0.003, 0.002])); };
    W.follow = (p) => { for (const c of cells) c.m.visible = Math.hypot(c.x - p.x, c.z - p.z) < c.far; sky.position.set(p.x, 0, p.z); const q = 96 / opt.shadow, sx2 = Math.round(p.x / q / 4) * q * 4, sz2 = Math.round(p.z / q / 4) * q * 4; sun.target.position.set(sx2, p.y, sz2); sun.position.copy(W.sunDir).multiplyScalar(200).add(sun.target.position); };
    W.dispose = () => { scene.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { if (m.map) m.map.dispose(); if (m.normalMap) m.normalMap.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); } }); W.env.dispose(); if (W.envWet) W.envWet.dispose(); };
    return W;
  };

  G.inkOn = function (hex) { const c = lin(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.27 ? '#141518' : '#ffffff'; };
})();
