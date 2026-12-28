// The car, modelled in code: lofted bodywork, opening wings, halo, wheels. Nose points along +z.
(function () {
  const G = window.G, C = (h) => new THREE.Color(h).convertSRGBToLinear();
  const CARBON = C('#17191c'), DARK = C('#0b0c0e'), STEEL = C('#8b9097'), WHITE = new THREE.Color(1, 1, 1);

  // joins geometries into one, painting each with a colour or a function of position
  const LIV = 'livery'; // marker: the shader paints these parts, so edges stay sharp
  function merge(parts) {
    const pos = [], nor = [], col = [], liv = [], v = new THREE.Vector3();
    for (const [g0, paint, m] of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0; if (m) g.applyMatrix4(m);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
        const c = paint === LIV ? WHITE : typeof paint === 'function' ? paint(v.set(p.getX(i), p.getY(i), p.getZ(i)), n.getY(i)) : paint;
        if (parts.livery) liv.push(paint === LIV ? 1 : 0);
        col.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (parts.livery) g.setAttribute('liv', new THREE.Float32BufferAttribute(liv, 1));
    return g;
  }
  G.mergeGeo = merge;
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // sections: [z, x, y, halfWidth, halfHeight, squareness]
  function loft(sec, seg = 20, sub = 4) {
    const rows = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < sec.length - 1; i++) for (let k = 0; k < sub; k++) {
      const a = sec[Math.max(0, i - 1)], b = sec[i], c = sec[i + 1], d = sec[Math.min(sec.length - 1, i + 2)];
      rows.push(b.map((_, j) => cr(a[j], b[j], c[j], d[j], k / sub)));
    }
    rows.push(sec[sec.length - 1]);
    const pos = [], idx = [], W = seg + 1;
    for (const [z, x, y, w, h, e] of rows) for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / (e || 2.6);
      pos.push(x + Math.sign(c) * Math.abs(c) ** p * Math.max(0.005, w), y + Math.sign(s) * Math.abs(s) ** p * Math.max(0.005, h), z);
    }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + W; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    for (const [row, flip] of [[0, 0], [rows.length - 1, 1]]) {
      const c = pos.length / 3, r = rows[row]; pos.push(r[1], r[2], r[0]);
      for (let j = 0; j < seg; j++) { const a = row * W + j; flip ? idx.push(c, a + 1, a) : idx.push(c, a, a + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    // z runs from nose to tail, so flip winding to face outward
    const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    g.computeVertexNormals(); return g;
  }
  function rod(a, b, r) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return g;
  }
  function plate(pts, t, x) { // side plate drawn in (z, y)
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
    g.rotateY(-Math.PI / 2); g.translate(x + t / 2, 0, 0); return g;
  }
  function wing(w, chord, th, sweep = 0) { // cambered blade across x
    const g = new THREE.BoxGeometry(w, th, chord, 8, 1, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getZ(i) / chord, a = Math.abs(p.getX(i)) / (w / 2); p.setY(i, p.getY(i) * (1 - Math.abs(u) * 1.1) - (0.25 - u * u) * chord * 0.22); p.setZ(i, p.getZ(i) - sweep * a * a); }
    g.computeVertexNormals(); return g;
  }

  const wheelCache = {};
  function wheelGeo(front, comp) {
    const key = front + comp; if (wheelCache[key]) return wheelCache[key];
    const r = 0.36, w = front ? 0.29 : 0.38, tyre = C('#141416'), band = C(G.COMPOUNDS[comp].color), parts = [];
    const prof = [[0.21, -w / 2 + 0.01], [0.3, -w / 2], [r - 0.02, -w / 2 + 0.015], [r, -w / 2 + 0.05], [r, w / 2 - 0.05], [r - 0.02, w / 2 - 0.015], [0.3, w / 2], [0.21, w / 2 - 0.01]];
    const lathe = new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(p[0], p[1])), 28); lathe.rotateZ(Math.PI / 2); parts.push([lathe, tyre]);
    for (const s of [-1, 1]) {
      const cap = new THREE.CircleGeometry(0.215, 24); cap.rotateY(s * Math.PI / 2); cap.translate(s * (w / 2 - 0.035), 0, 0); parts.push([cap, C('#24272c')]);
      const hub = new THREE.CylinderGeometry(0.045, 0.06, 0.05, 10); hub.rotateZ(Math.PI / 2); hub.translate(s * (w / 2 - 0.02), 0, 0); parts.push([hub, STEEL]);
      for (let i = 0; i < 6; i++) { const b = box(0.012, 0.18, 0.028); b.translate(0, 0.11, 0); b.rotateX((i * Math.PI) / 3); b.translate(s * (w / 2 - 0.03), 0, 0); parts.push([b, C('#5b6169')]); }
      for (const a of [0, Math.PI]) { const ring = new THREE.RingGeometry(0.262, 0.292, 14, 1, a + 0.35, 2.3); ring.rotateY(s * Math.PI / 2); ring.translate(s * (w / 2 + 0.003), 0, 0); parts.push([ring, band]); }
    }
    return (wheelCache[key] = merge(parts));
  }

  function numberTex(num, team) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = team.c3; x.font = 'italic 900 92px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 10; x.strokeStyle = '#101114'; x.strokeText(num, 62, 68); x.fillText(num, 62, 68);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  }

  const teamGeo = {};
  function bodyGeo(team) {
    if (teamGeo[team.id]) return teamGeo[team.id];
    const a = C(team.c1), b = C(team.c2), k = C(team.c3), P = []; P.livery = true;
    // livery: second colour sweeps back from the cockpit and tips the nose
    const tub = LIV;
    P.push([loft([[2.72, 0, 0.2, 0.06, 0.03, 2.4], [2.5, 0, 0.24, 0.13, 0.06, 2.6], [2, 0, 0.33, 0.17, 0.1, 3], [1.4, 0, 0.42, 0.23, 0.16, 3.2], [0.85, 0, 0.47, 0.3, 0.21, 3.2], [0.45, 0, 0.48, 0.36, 0.23, 3], [-0.1, 0, 0.48, 0.4, 0.25, 2.8], [-0.7, 0, 0.47, 0.38, 0.26, 2.6], [-1.3, 0, 0.44, 0.27, 0.22, 2.4], [-1.9, 0, 0.4, 0.15, 0.15, 2.2], [-2.2, 0, 0.38, 0.08, 0.08, 2]], 24), tub]);
    P.push([loft([[-0.28, 0, 0.82, 0.13, 0.13, 2.4], [-0.45, 0, 0.8, 0.17, 0.2, 2.4], [-0.8, 0, 0.72, 0.17, 0.23, 2.2], [-1.3, 0, 0.62, 0.11, 0.2, 2], [-1.9, 0, 0.52, 0.05, 0.16, 2], [-2.15, 0, 0.47, 0.02, 0.1, 2]], 18), tub]);
    P.push([new THREE.CircleGeometry(0.1, 18), DARK, M(0, 0.84, -0.274)]);
    for (const s of [-1, 1]) {
      const pod = LIV;
      P.push([loft([[0.52, s * 0.53, 0.46, 0.18, 0.11, 3.4], [0.3, s * 0.55, 0.44, 0.24, 0.16, 3.4], [-0.2, s * 0.54, 0.41, 0.26, 0.19, 3], [-0.8, s * 0.48, 0.36, 0.23, 0.17, 2.6], [-1.35, s * 0.38, 0.29, 0.16, 0.12, 2.4], [-1.75, s * 0.28, 0.24, 0.08, 0.06, 2.2]], 18), pod]);
      P.push([box(0.3, 0.13, 0.02), DARK, M(s * 0.54, 0.465, 0.525)]);
      P.push([plate([[-2.02, 0.34], [-2.02, 0.92], [-2.12, 0.99], [-2.52, 0.99], [-2.58, 0.9], [-2.5, 0.52], [-2.3, 0.34]], 0.018, s * 0.52), b]);
      P.push([plate([[2.78, 0.07], [2.74, 0.2], [2.45, 0.32], [2.2, 0.33], [2.16, 0.07]], 0.02, s * 0.93), b]);
      
      // mirrors
      P.push([box(0.17, 0.075, 0.05), a, M(s * 0.56, 0.72, 0.42)]); P.push([rod([s * 0.32, 0.6, 0.38], [s * 0.5, 0.7, 0.42], 0.01), CARBON]);
      // suspension
      for (const [p, q] of [[[0.2, 0.42, 1.95], [0.72, 0.42, 1.76]], [[0.22, 0.44, 1.45], [0.72, 0.42, 1.74]], [[0.2, 0.24, 1.9], [0.72, 0.24, 1.76]], [[0.22, 0.26, 1.4], [0.72, 0.24, 1.72]], [[0.24, 0.52, 1.6], [0.7, 0.26, 1.74]], [[0.18, 0.42, -1.3], [0.66, 0.42, -1.62]], [[0.12, 0.42, -1.95], [0.66, 0.42, -1.66]], [[0.18, 0.22, -1.3], [0.66, 0.22, -1.62]], [[0.12, 0.24, -1.95], [0.66, 0.24, -1.66]]])
        P.push([rod([p[0] * s, p[1], p[2]], [q[0] * s, q[1], q[2]], 0.016), CARBON]);
    }
    // floor, skid block, diffuser
    const fl = new THREE.Shape(); [[-0.3, 1.15], [0.3, 1.15], [0.74, 0.75], [0.76, -1.1], [0.55, -1.45], [0.5, -2.25], [-0.5, -2.25], [-0.55, -1.45], [-0.76, -1.1], [-0.74, 0.75]].forEach((p, i) => (i ? fl.lineTo(...p) : fl.moveTo(...p)));
    const fg = new THREE.ExtrudeGeometry(fl, { depth: 0.035, bevelEnabled: false }); fg.rotateX(Math.PI / 2); fg.scale(1, 1, 1); fg.translate(0, 0.1, 0); P.push([fg, CARBON]);
    P.push([box(0.96, 0.12, 0.03), DARK, M(0, 0.16, -2.2)]);
    for (let i = -4; i <= 4; i++) P.push([box(0.012, 0.13, 0.5), CARBON, M(i * 0.115, 0.15, -2.05, 0.12)]); // diffuser strakes
    for (const s of [-1, 1]) {
      P.push([wing(0.42, 0.1, 0.014), CARBON, M(s * 0.72, 0.29, 2.2, -0.35)]); P.push([wing(0.36, 0.09, 0.014), k, M(s * 0.76, 0.36, 2.12, -0.5)]); // winglets
      P.push([box(0.012, 0.15, 0.5), CARBON, M(s * 0.44, 0.17, 0.8, 0, s * 0.12)]); P.push([box(0.012, 0.12, 0.36), CARBON, M(s * 0.6, 0.155, 0.62, 0, s * 0.16)]);
      P.push([box(0.07, 0.1, 0.2), CARBON, M(s * 0.6, 0.3, 1.74)]); P.push([box(0.09, 0.12, 0.22), CARBON, M(s * 0.55, 0.33, -1.64)]); // brake ducts
      for (let i = 0; i < 5; i++) P.push([box(0.14, 0.008, 0.035), DARK, M(s * 0.43, 0.575 - i * 0.018, -0.42 - i * 0.1, 0.25)]); // cooling slots
    }
    { const e = new THREE.CylinderGeometry(0.055, 0.06, 0.24, 14, 1, true); e.rotateX(Math.PI / 2); P.push([e, STEEL, M(0, 0.47, -2.2)]); P.push([box(0.012, 0.34, 0.75), LIV, M(0, 0.79, -1.42, 0.2)]); } // exhaust, engine-cover fin
    // fixed wing planes and their struts
    P.push([wing(1.84, 0.34, 0.03, 0.1), b, M(0, 0.13, 2.58)]);
    P.push([wing(1.02, 0.3, 0.035), b, M(0, 0.86, -2.2, -0.1)]);
    for (const s of [-1, 1]) { P.push([box(0.02, 0.5, 0.12), CARBON, M(s * 0.09, 0.62, -2.16, -0.1)]); P.push([box(0.03, 0.1, 0.16), CARBON, M(s * 0.12, 0.2, 2.55)]); }
    P.push([wing(0.96, 0.16, 0.02), CARBON, M(0, 0.42, -2.3, -0.15)]);
    // cockpit, headrest, halo
    const hole = new THREE.SphereGeometry(1, 20, 10); hole.scale(0.25, 0.018, 0.47); P.push([hole, DARK, M(0, 0.7, 0.2)]);
    P.push([loft([[0.02, 0, 0.72, 0.3, 0.05, 3], [-0.25, 0, 0.76, 0.27, 0.09, 3], [-0.5, 0, 0.78, 0.16, 0.08, 3]], 14, 2), CARBON]);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    P.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.33, 0.74, -0.35), V(-0.36, 0.95, -0.05), V(-0.29, 1.03, 0.36), V(0, 1.05, 0.64), V(0.29, 1.03, 0.36), V(0.36, 0.95, -0.05), V(0.33, 0.74, -0.35)]), 30, 0.028, 8), CARBON]);
    P.push([rod([0, 1.04, 0.63], [0, 0.66, 0.84], 0.018), CARBON]);
    P.push([box(0.1, 0.06, 0.12), k, M(0, 1.04, -0.5)]);
    return (teamGeo[team.id] = merge(P));
  }

  let paint, rubber; const paints = {};
  // one shader, four stripe layouts, coloured by position on the car
  function teamPaint(team, i) {
    if (paints[team.id]) return paints[team.id];
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 0.95 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { l1: { value: C(team.c1) }, l2: { value: C(team.c2) }, l3: { value: C(team.c3) }, lp: { value: i % 4 } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float liv; varying float vLiv; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiv=liv; vObj=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 l1,l2,l3; uniform float lp; varying float vLiv; varying vec3 vObj;
        vec3 livery(vec3 p){ float a=abs(p.x),w=.028,d; // d<0 first colour, d>0 second, |d|<w pinstripe
          if(lp<.5) d=max(-.55-p.z-(p.y-.45)*1.1+abs(p.y-.42)*.5, p.z-2.05);
          else if(lp<1.5) d=max(.38+.05*p.z-p.y+.05, p.z-2.2);
          else if(lp<2.5){ d=.11-abs(fract((p.z*.62+p.y*.95+.12)*.72)-.5)*.62; if(p.z>1.25) d=p.z-1.9; }
          else d=max(max(.085-abs(p.x)+.02*p.z,p.y-.79), -1.25-p.z-(p.y-.5)*.8);
          float e=fwidth(d)+.0008; vec3 c=mix(l1,l2,smoothstep(-e,e,d)); c=mix(l3,c,smoothstep(w-e,w+e,abs(d)));
          float f=.245-p.y; return mix(c,vec3(.011),smoothstep(-.004,.004,f)*step(p.z,1.45)); }`).replace('#include <color_fragment>', '#include <color_fragment>\nif(vLiv>.5) diffuseColor.rgb=livery(vObj);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=mix(.12,1.,vLiv); material.specularColor*=mix(.45,1.,vLiv);');
    };
    m.customProgramCacheKey = () => 'livery'; return (paints[team.id] = m);
  }
  function sponsorTex(txt, team) { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d'); x.font = 'italic 900 92px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = G.inkOn(team.c1) === '#ffffff' ? '#ffffff' : '#141518'; x.fillText(txt, 256, 54, 500); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
  let blob;
  function shadowBlob() { // soft contact shadow, so cars sit on the road in any light
    if (!blob) { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); x.filter = 'blur(7px)'; x.fillStyle = 'rgba(0,0,0,.95)'; x.fillRect(14, 14, 36, 100); x.fillRect(9, 22, 46, 20); x.fillRect(9, 88, 46, 20); const t = new THREE.CanvasTexture(c), g = new THREE.PlaneGeometry(2.7, 6.3); g.rotateX(-Math.PI / 2); blob = [g, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })]; }
    const m = new THREE.Mesh(blob[0], blob[1]); m.position.y = 0.03; m.renderOrder = 3; m.userData.shared = true; return m;
  }

  // steering wheel with a live display, for the cockpit view
  G.addCockpit = function (mesh) {
    const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 256; c.height = 144; const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; g.position.set(0, 0.765, 0.47); g.rotation.x = 0.36; g.scale.setScalar(0.92);
    const P = [[box(0.3, 0.15, 0.03), CARBON]]; for (const s of [-1, 1]) { P.push([loft([[0.035, s * 0.165, 0, 0.032, 0.1, 2.4], [-0.03, s * 0.165, 0, 0.032, 0.1, 2.4]], 12, 1), DARK]); const gl = new THREE.SphereGeometry(0.055, 12, 10); gl.scale(0.8, 1.15, 1); gl.translate(s * 0.17, 0.0, -0.02); P.push([gl, C('#3a3f49')]); for (let i = 0; i < 4; i++) { const b = new THREE.CylinderGeometry(0.0085, 0.0085, 0.02, 8); b.rotateX(Math.PI / 2); b.translate(s * 0.115, 0.05 - i * 0.033, -0.02); P.push([b, C(['#45d483', '#ffc02e', '#ff5a47', '#5aa9ff'][(i + (s > 0 ? 2 : 0)) % 4])]); } }
    const w = new THREE.Group(); w.add(new THREE.Mesh(merge(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))); const d = new THREE.Mesh(new THREE.PlaneGeometry(0.175, 0.098), new THREE.MeshBasicMaterial({ map: t })); d.rotation.y = Math.PI; d.position.z = -0.017; w.add(d); g.add(w); mesh.userData.hull.add(g); mesh.userData.cockpit = { g, w, c, t, at: 0 };
  };
  G.drawCockpit = function (mesh, c, now, info) {
    const k = mesh.userData.cockpit; if (!k) return; k.w.rotation.z = (c.steerVis || 0) * -3.4; if (now - k.at < 80) return; k.at = now; const x = k.c.getContext('2d'), b = c.soc / G.PHYS.batt;
    x.fillStyle = '#05070a'; x.fillRect(0, 0, 256, 144); const n = Math.round(G.clamp((c.rpm - 0.5) / 0.46, 0, 1) * 14); for (let i = 0; i < 14; i++) { x.fillStyle = i < n ? (i < 6 ? '#45d483' : i < 10 ? '#ff5a47' : '#5aa9ff') : '#22262e'; x.fillRect(8 + i * 17.4, 6, 14, 11); }
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'italic 900 100px "Sofia Sans Extra Condensed", sans-serif'; x.fillText(c.v < -0.5 ? 'R' : c.gear, 128, 78); x.font = '800 34px "Sofia Sans Extra Condensed", sans-serif'; x.fillText(Math.max(0, Math.round(c.v * 3.6)), 46, 58); x.fillText('P' + c.pos, 212, 58); x.font = '800 26px "Sofia Sans Extra Condensed", sans-serif'; x.fillStyle = '#b9bcc4'; x.fillText(info || '', 46, 96); x.fillText('L' + Math.max(1, c.lap + 1), 212, 96);
    x.fillStyle = '#22262e'; x.fillRect(8, 124, 240, 13); x.fillStyle = c.harvest ? '#5aa9ff' : b < 0.2 ? '#ff5a47' : '#45d483'; x.fillRect(8, 124, 240 * b, 13); k.t.needsUpdate = true;
  };

  G.makeCarMesh = function (car) {
    const team = car.team, ti = G.TEAMS.indexOf(team), skin = teamPaint(team, ti);
    paint = paint || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.22, envMapIntensity: 1.0 });
    rubber = rubber || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05, envMapIntensity: 0.7 });
    const g = new THREE.Group(), body = new THREE.Mesh(bodyGeo(team), skin); body.castShadow = true; body.receiveShadow = true;
    const hull = new THREE.Group(); hull.add(body); g.add(hull);
    // moving wing elements; opening them flattens the angle
    const flapMat = paint, fc = C(team.c1);
    const ff = new THREE.Mesh(merge([[wing(1.74, 0.24, 0.022, 0.05), fc]]), flapMat); ff.position.set(0, 0.235, 2.34); hull.add(ff);
    const rf = new THREE.Mesh(merge([[wing(1.01, 0.2, 0.026), fc]]), flapMat); rf.position.set(0, 0.955, -2.42); rf.castShadow = true; hull.add(rf);
    { const sm = new THREE.MeshStandardMaterial({ map: sponsorTex(G.BRANDS[ti % G.BRANDS.length].toUpperCase(), team), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }); for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.116), sm); d.position.set(s * 0.808, 0.445, 0.02); d.rotation.y = s * Math.PI / 2; hull.add(d); }
      g.add(shadowBlob()); }
    // driver
    const hel = new THREE.SphereGeometry(0.145, 18, 14); hel.scale(1, 1.05, 1.15);
    const seed = car.num, hc = [C(team.c2), C(team.c3)][seed % 2], hc2 = C(['#ffffff', '#ff5a36', '#ffd23c', '#37c8a0', '#e84a9a'][seed % 5]);
    const helm = new THREE.Mesh(merge([[hel, (p) => (p.z > 0.06 && p.y > -0.03 && p.y < 0.065 ? DARK : p.y > 0.085 ? hc2 : hc)]]), paint); helm.position.set(0, 0.8, 0.08); hull.add(helm);
    u_helm = helm;
    // number on the nose and engine cover
    const nm = new THREE.MeshStandardMaterial({ map: numberTex(car.num, team), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    const n1 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.34), nm); n1.position.set(0, 0.572, 1.62); n1.rotation.set(-Math.PI / 2 + 0.17, 0, Math.PI); hull.add(n1);
    for (const s of [-1, 1]) { const n = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), nm); n.position.set(s * 0.536, 0.72, -2.28); n.rotation.y = s * Math.PI / 2; n.scale.setScalar(0.85); hull.add(n); }
    // rain and harvest light
    const lamp = new THREE.Mesh(box(0.09, 0.15, 0.03), new THREE.MeshBasicMaterial({ color: '#3a0606' })); lamp.position.set(0, 0.32, -2.27); hull.add(lamp);
    const wheels = [];
    for (const [x, z, f] of [[0.8, 1.75, true], [-0.8, 1.75, true], [0.76, -1.65, false], [-0.76, -1.65, false]]) {
      const st = new THREE.Group(), w = new THREE.Mesh(wheelGeo(f, car.comp || 'M'), rubber); st.position.set(x, 0.36, z); w.castShadow = true; st.add(w); g.add(st); wheels.push({ st, w, f });
    }
    g.userData = { helm: u_helm, hull, ff, rf, lamp, wheels, comp: car.comp, spin: 0, roll: 0, pitch: 0, bump: 0 };
    return g;
  };

  let u_helm;
  const LAMP = [new THREE.Color('#3a0606'), new THREE.Color(3, 0.06, 0.03)];
  // slope: road pitch; t: seconds for blinking
  G.poseCar = function (mesh, c, dt, t, T) {
    const u = mesh.userData;
    const h = c.rh == null ? c.h : c.rh;
    if (c.rx == null) mesh.position.set(c.x, c.y, c.z); else mesh.position.set(c.rx, c.ry, c.rz);
    let pitch = 0;
    if (T) { const j = (c.i + 2) % T.N, k = (c.i + T.N - 2) % T.N; pitch = -Math.atan2(T.y[j] - T.y[k], 4 * T.ds) * Math.sign(Math.sin(c.h) * T.tx[c.i] + Math.cos(c.h) * T.tz[c.i] || 1); }
    mesh.rotation.set(pitch, h, 0, 'YXZ'); mesh.visible = !c.out; u.ff.visible = !(c.dmg > 0.55);
    const e = Math.min(1, dt * 9);
    u.roll += (G.clamp((c.gLat || 0) * 0.006, -0.035, 0.035) - u.roll) * e;
    u.pitch += (G.clamp(-(c.gLong || 0) * 0.0045, -0.02, 0.022) - u.pitch) * e;
    const rough = c.onGrass ? 0.03 : c.kerb ? 0.016 : 0.003, sp = G.clamp(c.v / 40, 0, 1);
    u.bump = (Math.sin(t * 71 + c.id) + Math.sin(t * 113 + c.id * 2)) * rough * sp * 0.5;
    u.hull.rotation.set(u.pitch, 0, -u.roll); u.hull.position.y = u.bump - Math.min(0.02, (c.v / 95) ** 2 * 0.02);
    u.rf.rotation.x = G.lerp(0.62, -0.06, c.aero) * -1; u.ff.rotation.x = G.lerp(-0.42, -0.03, c.aero);
    u.rf.position.y = 0.965 + 0.02 * c.aero;
    u.spin += (c.v / 0.36) * dt;
    for (const w of u.wheels) { w.w.rotation.x = u.spin; if (w.f) w.st.rotation.y = c.steerVis || 0; }
    if (u.comp !== c.comp) { u.comp = c.comp; for (const w of u.wheels) w.w.geometry = wheelGeo(w.f, c.comp); }
    u.lamp.material.color.copy(LAMP[(c.wetLamp || c.harvest > 0) && Math.floor(t * 7) % 2 ? 1 : 0]);
  };
})();
