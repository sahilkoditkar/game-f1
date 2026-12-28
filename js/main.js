// Ties it together: rendering loop, input, cameras and the flow between sessions.
(function () {
  const G = window.G, UI = G.ui, cfg = UI.cfg, $ = (id) => document.getElementById(id), { clamp, lerp } = G, DT = 1 / 90;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { UI.load('This game needs WebGL, which this browser has turned off.'); return; }
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const cam = new THREE.PerspectiveCamera(60, 1, 0.12, 2600); let W = null, H = null, scale = 1;
  const low = () => cfg.quality === 'low' || (cfg.quality === 'auto' && UI.touch);
  function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low() ? 1.25 : 2) * scale); renderer.setSize(w, h, false); cam.aspect = w / h; if (state !== 'menu') { if (UI.touch && h > w) cam.setViewOffset(w, h, 0, h * 0.14, w, h); else cam.clearViewOffset(); } cam.updateProjectionMatrix(); if (fx) fx.size(h * renderer.getPixelRatio() * 0.9); }

  // ---------------------------------------------------------------- state
  let state = 'menu', race = null, world = null, fx = null, meshes = new Map(), acc = 0, last = 0, clock = 0, paused = false, session = null, endT = 0;
  let ghost = null, ghostMesh = null, rec = [], recT = 0, camH = 0, shake = 0, lookBack = false, slowT = 0, slowN = 0;

  // ---------------------------------------------------------------- menu stage
  const stage = new THREE.Scene(), menuCar = { id: 1, x: 0, y: 0, z: 0, h: 0, v: 0, comp: 'S', aero: 0, steerVis: 0.25, harvest: 0 }; let menuMesh = null, menuYaw = -0.75, drag = null;
  { const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.background = new THREE.Color(0.2, 0.2, 0.22); const bx = (w, h, d, x, y, z, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i) })); m.position.set(x, y, z); es.add(m); };
    bx(14, 0.2, 3, 0, 8, 2, 6); bx(14, 0.2, 2, 0, 8, -5, 4); bx(0.2, 5, 12, 11, 3, 0, 3); bx(0.2, 3, 10, -11, 4, 0, 2.2); bx(40, 0.2, 40, 0, -4, 0, 0.12); stage.environment = pm.fromScene(es, 0.03).texture; pm.dispose();
    const k = new THREE.DirectionalLight(0xffffff, 1.9); k.position.set(4, 9, 5); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); Object.assign(k.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); k.shadow.radius = 6; stage.add(k, new THREE.HemisphereLight(0xffffff, 0x777777, 0.25));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.36 })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; stage.add(f); }
  UI.onTeam = () => { const d = G.DRIVERS[UI.driver()]; if (menuMesh) { stage.remove(menuMesh); menuMesh.traverse((o) => { if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } }); } menuCar.team = G.TEAMS[cfg.team]; menuCar.num = d[2]; menuCar.comp = cfg.weather === 'wet' ? 'W' : cfg.tyre; menuMesh = G.makeCarMesh(menuCar); menuMesh.userData.hull.traverse((o) => (o.receiveShadow = true)); stage.add(menuMesh); };
  function drawMenu(dt) {
    const w = innerWidth, h = innerHeight, wide = w > 820; if (!drag && !reduce) menuYaw += dt * 0.16;
    menuCar.aero = clamp(Math.sin(clock * 0.8) * 3, 0, 1); menuCar.h = menuYaw; G.poseCar(menuMesh, menuCar, dt, clock, null);
    renderer.toneMappingExposure = 1.05; const vw = wide ? w - 400 : w, vh = wide ? h : h * 0.62, fit = Math.max(1, 1.75 / (vw / vh));
    cam.fov = 30; cam.aspect = w / h; cam.position.set(0, 1.9 * fit, 8.7 * fit); cam.lookAt(0, 0.45, 0); cam.setViewOffset(vw, vh, 0, wide ? -h * 0.03 : h * 0.02, w, h); cam.aspect = vw / vh; cam.updateProjectionMatrix();
    renderer.render(stage, cam);
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('menu').addEventListener('pointerdown', (e) => { if (!e.target.closest('form')) drag = e.clientX; }); $('view').addEventListener('pointerdown', (e) => { if (state === 'menu') drag = e.clientX; });
  addEventListener('pointermove', (e) => { if (drag != null) { menuYaw += (e.clientX - drag) * 0.009; drag = e.clientX; } }); addEventListener('pointerup', () => (drag = null)); addEventListener('pointercancel', () => (drag = null));

  // ---------------------------------------------------------------- input
  const key = {}, tap = {}; let steer = 0, padWas = {}, usedPad = false;
  const MAP = { ArrowUp: 'thr', KeyW: 'thr', ArrowDown: 'brk', KeyS: 'brk', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'aero', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'ot', KeyV: 'back' };
  const busy = () => document.querySelector('dialog[open]');
  addEventListener('keydown', (e) => {
    if (state !== 'race' || busy()) return;
    if (MAP[e.code]) { key[MAP[e.code]] = true; e.preventDefault(); return; }
    if (e.repeat) return; const act = { KeyP: 'pit', KeyC: 'cam', KeyR: 'reset', Escape: 'pause', KeyM: 'mute', Digit1: 'S', Digit2: 'M', Digit3: 'H' }[e.code]; if (act) { e.preventDefault(); action(act); }
  });
  addEventListener('keyup', (e) => { if (MAP[e.code]) key[MAP[e.code]] = false; });
  addEventListener('blur', () => { for (const k in key) key[k] = false; if (state === 'race' && race && race.phase !== 'done') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'race' && race && race.phase !== 'done') pause(); });
  for (const b of $('touch').querySelectorAll('button')) {
    const k = b.dataset.k, on = (e) => { e.preventDefault(); b.classList.add('down'); if (k) key[k] = true; else action(b.dataset.t); }, off = () => { b.classList.remove('down'); if (k) key[k] = false; };
    b.addEventListener('pointerdown', (e) => { try { b.setPointerCapture(e.pointerId); } catch (x) { /* fine without */ } on(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  function action(a) {
    const c = race && race.me; if (!c) return;
    if (a === 'pause') pause();
    else if (a === 'cam') { cfg.cam = (cfg.cam + 1) % 4; UI.save(); }
    else if (a === 'mute') { cfg.sound = !cfg.sound; G.audio.on = cfg.sound; G.audio.set(); UI.sync(); UI.save(); UI.msg(cfg.sound ? 'Sound on' : 'Sound off', '', 1); }
    else if (a === 'reset' && race.phase === 'race' && !c.pit) race.rescue(c);
    else if (race.mode !== 'race' || c.finished) return;
    else if (a === 'pit') { if (c.pit) return; c.pitReq = !c.pitReq; UI.msg(c.pitReq ? `Box at the end of this lap. ${G.COMPOUNDS[race.wet ? 'W' : c.nextTyre].name}s are ready.` : 'Stay out, stay out.', c.pitReq ? 'good' : ''); }
    else if ('SMH'.includes(a) && !race.wet) { c.nextTyre = a; UI.msg('Next set: ' + G.COMPOUNDS[a].name + 's', '', 1.4); }
  }
  function readInput(dt) {
    const c = race.me; let ana = null, thr = key.thr ? 1 : 0, brk = key.brk ? 1 : 0, aero = key.aero, boost = key.boost, ot = key.ot; lookBack = !!key.back;
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected && g.buttons.length > 9) : null;
    if (gp) {
      const x = Math.abs(gp.axes[0]) > 0.08 ? gp.axes[0] : 0, B = (i) => gp.buttons[i] && gp.buttons[i].value; if (x || B(7) > 0.05) usedPad = true; if (usedPad && !key.left && !key.right) ana = -Math.sign(x) * Math.abs(x) ** 1.5;
      thr = Math.max(thr, B(7) || 0); brk = Math.max(brk, B(6) || 0); aero = aero || B(0) > 0.5; boost = boost || B(2) > 0.5 || B(5) > 0.5; ot = ot || B(1) > 0.5; lookBack = lookBack || B(4) > 0.5;
      for (const [i, a] of [[3, 'cam'], [12, 'pit'], [9, 'pause']]) { const d = B(i) > 0.5; if (d && !padWas[i]) action(a); padWas[i] = d; }
    }
    const want = ana != null ? ana : (key.left ? 1 : 0) - (key.right ? 1 : 0), fast = clamp(c.v / 80, 0, 1);
    if (ana != null) steer += clamp(want - steer, -dt * 9, dt * 9);
    else { const r = want === 0 ? 6.5 : want * steer < 0 ? 8 : lerp(4.2, 2.5, fast); steer += clamp(want - steer, -dt * r, dt * r); }
    let s = Math.sign(steer) * Math.abs(steer) ** (ana != null ? 1 : 1.35);
    if (cfg.steer && c.v > 12) { const T = race.T, j = Math.floor((c.s + 4 + c.v * 0.22) / T.ds) % T.N, a = T.at(c.s + 12 + c.v * 0.35, T.line[j] * 0.6), px = a.x - c.x, pz = a.z - c.z, side = px * Math.cos(c.h) - pz * Math.sin(c.h), k = (2 * side) / Math.max(9, px * px + pz * pz); s = clamp(s * 0.85 + clamp(k / Math.max(1e-5, c.kMax), -0.8, 0.8) * (want ? 0.45 : 0.85), -1, 1); }
    return { steer: s, thr, brk, aero, boost, ot };
  }

  // ---------------------------------------------------------------- sessions
  // session: {kind: weekend|race|champ|trial, stage: quali|race|trial, track, grid, seed}
  function clear() {
    for (const m of meshes.values()) { m.traverse((o) => { if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } }); if (world) world.scene.remove(m); } meshes.clear(); ghostMesh = null;
    if (world) { world.dispose(); world = null; } fx = null; race = null; G.audio.hush();
  }
  function open(ses) {
    session = ses; state = 'loading'; paused = false; UI.hideHud(); const def = G.TRACKS[ses.track]; UI.load(def.name); UI.paint(G.TEAMS[cfg.team]); document.body.classList.remove('at-menu');
    setTimeout(() => {
      clear(); UI.outline(def); const T = UI.tracks[def.id], wet = cfg.weather === 'wet', me = UI.driver();
      world = G.buildWorld(T, renderer, { wet, low: low(), shadow: low() ? 1024 : 2048 });
      const mode = ses.stage; race = new G.Race({ track: T, laps: mode === 'race' ? cfg.laps : mode === 'quali' ? 1 : 999, mode, level: cfg.level, wet, tyre: mode === 'race' ? cfg.tyre : 'S', grid: mode === 'race' ? ses.grid : [me], player: me, assists: cfg, seed: ses.seed + (mode === 'race' ? 7 : 0) });
      if (mode !== 'race') race.cars[0].wearRate = 0.05;
      race.me.nextTyre = cfg.tyre === 'H' ? 'M' : 'H';
      for (const c of race.cars) { const m = G.makeCarMesh(c); c.wetLamp = wet; meshes.set(c, m); world.scene.add(m); snap(c); snap(c); }
      fx = new G.Fx(world.scene, T, wet); ghost = null; rec = []; recT = 0;
      if (mode === 'trial') { const b = UI.store.get('best.' + def.id, null); if (b && b.path && b.wet === wet) setGhost(b); }
      camH = race.me.h; steer = 0; for (const k in key) key[k] = false; acc = 0; endT = 0; cam.clearViewOffset(); cam.near = 0.12; size(); UI.hud(race, T); world.lights(0); renderer.compile(world.scene, cam);
      renderer.toneMappingExposure = world.th.exp; state = 'race'; UI.load(''); G.audio.muted = false; G.audio.set(); slowT = slowN = 0; last = performance.now();
      if (mode === 'race') UI.msg(`P${race.me.pos} on the grid. Go when the lights go out.`, '', 5);
      else UI.msg(mode === 'quali' ? 'Build speed through the last corner. The lap starts at the line.' : 'The lap starts at the line. Space opens the wings.', '', 5);
    }, 40);
  }
  function gridFrom(times) { return times.slice().sort((a, b) => a.time - b.time).map((q) => q.id); }
  function begin() {
    G.audio.on = cfg.sound; G.audio.start(); const seed = (Math.random() * 1e6) | 0, me = UI.driver();
    if (cfg.mode === 'trial') return open({ kind: 'trial', stage: 'trial', track: cfg.track, seed });
    if (cfg.mode === 'champ') { if (UI.champ && UI.champ.me !== me) UI.champ = null; if (!UI.champ) UI.champ = { round: 0, pts: {}, me }; UI.save(); return open({ kind: 'champ', stage: 'quali', track: UI.champ.round, seed }); }
    if (cfg.mode === 'weekend') return open({ kind: 'weekend', stage: 'quali', track: cfg.track, seed });
    const T = UI.tracks[G.TRACKS[cfg.track].id], g = gridFrom(G.qualiTimes(T, cfg.level, false, me, seed)); g.splice(11, 0, me); open({ kind: 'race', stage: 'race', track: cfg.track, seed, grid: g });
  }
  function toMenu() { for (const d of document.querySelectorAll('dialog[open]')) d.close(); clear(); cam.clearViewOffset(); state = 'menu'; paused = false; UI.hideHud(); size(); UI.menu(); }
  function pause() { if (state !== 'race' || paused || busy()) return; paused = true; G.audio.hush(); $('pause').showModal(); }
  function resume() { paused = false; last = performance.now(); for (const k in key) key[k] = false; }

  function showQuali() {
    const me = race.me, T = race.T, list = G.qualiTimes(T, cfg.level, race.wet, me.id, session.seed), t = me.best; list.push({ id: me.id, time: t || 9999 }); list.sort((a, b) => a.time - b.time);
    const pos = list.findIndex((q) => q.id === me.id) + 1;
    UI.result(t ? `You qualified P${pos}` : `P${pos}: no valid lap`, t ? `${G.fmt(t)}, ${pos === 1 ? 'fastest of all' : (t - list[0].time).toFixed(3) + ' s off pole'}.` : 'The lap was deleted for track limits, so you start from the back.',
      UI.table([['Pos', 1], ['Driver'], ['Team'], ['Time', 1]], list.map((q, i) => { const d = G.DRIVERS[q.id], tm = G.TEAMS[d[3]]; return { me: q.id === me.id, color: tm.c1, cells: [i + 1, d[0], tm.name, q.time > 9000 ? 'No time' : G.fmt(q.time)] }; })), 'To the grid', () => open(Object.assign({}, session, { stage: 'race', grid: list.map((q) => q.id) })));
  }
  function showRace() {
    const res = race.results(), me = res.find((r) => r.car === race.me), f = race.fastest, extra = [me.pen ? `${me.pen} s of penalties were added${race.me.noStop ? ' (no pit stop)' : ''}.` : '', f ? `Fastest lap: ${f.car.name}, ${G.fmt(f.time)}.` : ''].filter(Boolean).join(' '), g = race.me.gridPos - me.pos;
    const html = UI.table([['Pos', 1], ['Driver'], ['Gap', 1], ['Best lap', 1], ['Stops', 1], ['Pts', 1]], res.map((r) => ({ me: r.car === race.me, color: r.car.team.c1, cells: [r.pos, r.car.name, r.gap, G.fmt(r.best), r.stops, r.pts || ''] })));
    const title = me.pos === 1 ? 'You win' : me.pos <= 3 ? `P${me.pos}, on the podium` : `P${me.pos}`, sub = `${g > 0 ? `Up ${g} from the grid.` : g < 0 ? `Down ${-g} from the grid.` : 'Finished where you started.'} ${extra}`;
    if (session.kind !== 'champ') return UI.result(title, sub, html, 'Race again', () => open(Object.assign({}, session, { seed: session.seed + 1 })));
    const ch = UI.champ; for (const r of res) ch.pts[r.car.id] = (ch.pts[r.car.id] || 0) + r.pts; ch.round++; const done = ch.round >= G.TRACKS.length, stand = Object.entries(ch.pts).sort((a, b) => b[1] - a[1]); const my = stand.findIndex((s) => +s[0] === ch.me) + 1, table = UI.table([['Pos', 1], ['Driver'], ['Team'], ['Points', 1]], stand.map(([id, p], i) => { const d = G.DRIVERS[id], tm = G.TEAMS[d[3]]; return { me: +id === ch.me, color: tm.c1, cells: [i + 1, d[0], tm.name, p] }; }));
    if (done) UI.champ = null; UI.save();
    UI.result(title, sub, html, 'Standings', () => UI.result(done ? (my === 1 ? 'You are champion' : `P${my} in the championship`) : `Standings after round ${ch.round}`, done ? 'The season is over.' : `Next: ${G.TRACKS[ch.round].name}.`, table, done ? 'New season' : 'Next round', () => { if (done) { toMenu(); } else open({ kind: 'champ', stage: 'quali', track: ch.round, seed: session.seed + 31 }); }));
  }

  // ---------------------------------------------------------------- ghost for time attack
  function setGhost(b) { ghost = b; if (!ghostMesh) { const c = { id: 99, num: 0, team: race.me.team, comp: 'S', aero: 0 }; ghostMesh = G.makeCarMesh(c); ghostMesh.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.material = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, depthWrite: false }); } }); ghostMesh.visible = false; world.scene.add(ghostMesh); } }
  const GH = 0.1;
  function ghostAt(t) { const p = ghost.path, n = p.length / 3, f = t / GH, i = Math.floor(f); if (i + 1 >= n || i < 0) return null; const k = f - i, a = i * 3; let dh = p[a + 5] - p[a + 2]; if (dh > 3.14) dh -= 6.283; else if (dh < -3.14) dh += 6.283; return [lerp(p[a], p[a + 3], k), lerp(p[a + 1], p[a + 4], k), p[a + 2] + dh * k]; }
  function trialStep() {
    const c = race.me; if (c.lap < 0) return; const t = race.t - c.lapStart; while (recT <= t) { rec.push(+c.x.toFixed(2), +c.z.toFixed(2), +c.h.toFixed(3)); splits.push(c.s); recT += GH; }
  }
  let splits = [];
  function delta() { // time against the best lap at this point of the track
    const c = race.me; if (!ghost || !ghost.splits || c.lap < 0) return null; const s = ghost.splits; let a = 0, b = s.length - 1; if (c.s < s[0] || c.s > s[b]) return null; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= c.s) a = m; else b = m; } return race.t - c.lapStart - (a + (c.s - s[a]) / Math.max(0.1, s[b] - s[a])) * GH;
  }

  function events() {
    for (const e of race.events.splice(0)) {
      if (e.type === 'light') { UI.lights(e.n, true); world.lights(e.n); G.audio.beep(440, 0.18, 0.2); }
      else if (e.type === 'go') { UI.lights(0, true); world.lights(0); setTimeout(() => UI.lights(0, false), 500); G.audio.beep(880, 0.4, 0.22); }
      else if (e.type === 'msg') UI.msg(e.text, e.tone);
      else if (e.type === 'ot') { UI.msg(`Overtake boost ready. Hold ${UI.touch ? 'Pass' : 'E'} on the straight.`, 'good'); G.audio.beep(1200, 0.12, 0.12, 'sine'); }
      else if (e.type === 'pitin') UI.msg('Pit limiter on. We have the car.', '');
      else if (e.type === 'pitout') UI.msg(`${e.time.toFixed(1)} s stop. Push now.`, 'good');
      else if (e.type === 'flag' && !race.me.finished) UI.msg('The winner is home. Finish your lap.', '');
      else if (e.type === 'lapstart') { rec = []; splits = []; recT = 0; }
      else if (e.type === 'finish') endT = clock + (race.mode === 'race' ? 3 : 1.4);
      else if (e.type === 'lap') {
        if (!e.car.player) { if (e.fast) UI.msg(`Fastest lap: ${e.car.name}, ${G.fmt(e.time)}`, ''); continue; }
        if (race.mode === 'trial') {
          const id = race.T.def.id, b = UI.store.get('best.' + id, null); if (e.valid && rec.length && (!b || e.time < b.time)) { const n = { time: +e.time.toFixed(3), path: rec, splits: splits.map((s) => +s.toFixed(1)), wet: race.wet }; UI.store.set('best.' + id, n); setGhost(n); UI.msg('New best: ' + G.fmt(e.time), 'good'); } else UI.msg(e.valid ? G.fmt(e.time) : 'Lap not counted', e.valid ? '' : 'warn');
          rec = []; splits = []; recT = 0;
        } else if (race.mode === 'race' && race.phase === 'race') { const c = race.me; UI.msg(e.fast ? 'Fastest lap: ' + G.fmt(e.time) : `P${c.pos}. ${c.pos > 1 ? c.ahead.toFixed(1) + ' s to ' + race.order[c.pos - 2].code : 'Clear ahead'}${c.wear > 0.7 ? '. Tyres are going off.' : '.'}`, e.fast ? 'good' : ''); }
      }
    }
  }

  // ---------------------------------------------------------------- frame
  function snap(c) { c.px = c.nx2 == null ? c.x : c.nx2; c.pz = c.nz2 == null ? c.z : c.nz2; c.ph = c.nh2 == null ? c.h : c.nh2; c.py = c.ny2 == null ? c.y : c.ny2; c.nx2 = c.x; c.nz2 = c.z; c.nh2 = c.h; c.ny2 = c.y; }
  const v3 = new THREE.Vector3(), tgt = new THREE.Vector3();
  function camera(dt) {
    const c = race.me, f = clamp(c.v / 90, 0, 1.1), sx = Math.sin(c.rh), cz = Math.cos(c.rh); let dh = c.rh - camH; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); camH += dh * Math.min(1, dt * 7.5);
    shake = Math.max(0, shake - dt * 3); if (c.hit > 4) shake = Math.min(1, c.hit / 14); const q = cfg.shake && !reduce ? (0.006 * f * f + (c.kerb ? 0.018 : 0) * f + (c.onGrass ? 0.03 * f : 0) + shake * 0.08) : 0, j = () => (Math.random() - 0.5) * q; const T = race.T, sl = (T.y[(c.i + 6) % T.N] - T.y[(c.i + T.N - 6) % T.N]) / (12 * T.ds);
    let fov;
    if (cfg.cam < 2) { const far = cfg.cam === 1, D = (far ? 8.6 : 5.7) + f * 0.9, Hh = far ? 3.2 : 1.95, b = lookBack ? -1 : 1, hx = Math.sin(camH), hz = Math.cos(camH); cam.position.set(c.rx - hx * D * b + j(), c.ry + Hh - sl * D * b * 0.9 + j(), c.rz - hz * D * b + j()); tgt.set(c.rx + sx * 5 * b, c.ry + (far ? 0.7 : 0.85) + sl * 5 * b, c.rz + cz * 5 * b); fov = 56 + 17 * f; }
    else { const top = cfg.cam === 2, y = top ? 1.3 : 0.93, z = top ? -0.62 : 0.02, b = lookBack ? -1 : 1; cam.position.set(c.rx + sx * z + j(), c.ry + y + j() * 0.6, c.rz + cz * z + j()); tgt.set(cam.position.x + sx * 10 * b, cam.position.y + sl * 10 * b - (top ? 0.75 : 0.25), cam.position.z + cz * 10 * b); fov = 62 + 12 * f; }
    if (innerWidth < innerHeight) fov += 12; cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.updateProjectionMatrix();
  }
  function frame(now) {
    requestAnimationFrame(frame); let dt = Math.min(0.1, (now - last) / 1000); last = now; if (dt <= 0) return; clock += dt;
    if (innerWidth !== W || innerHeight !== H) { W = innerWidth; H = innerHeight; size(); }
    if (state === 'menu') return drawMenu(dt); if (state !== 'race' || !race) return;
    const live = !paused; if (live) {
      acc += dt; const inp = readInput(dt); let hit = 0;
      while (acc >= DT) { race.step(DT, inp); acc -= DT; hit = Math.max(hit, race.me.hit); for (const c of race.cars) snap(c); if (race.mode === 'trial') trialStep(); }
      race.me.hit = hit; const a = acc / DT;
      for (const c of race.cars) { let d = c.nh2 - c.ph; if (d > 3.14) d -= 6.2832; else if (d < -3.14) d += 6.2832; const jump = Math.abs(c.nx2 - c.px) + Math.abs(c.nz2 - c.pz) > 6; c.rx = jump ? c.nx2 : lerp(c.px, c.nx2, a); c.rz = jump ? c.nz2 : lerp(c.pz, c.nz2, a); c.ry = lerp(c.py, c.ny2, a); c.rh = c.ph + d * a; const sv = clamp(Math.atan(3.4 * (c.steer * (c.kMax || 0.1))) , -0.42, 0.42) * (c.v > 20 ? 1.6 : 1); c.steerVis = lerp(c.steerVis || 0, sv, Math.min(1, dt * 14)); G.poseCar(meshes.get(c), c, dt, clock, race.T); }
      events(); if (hit > 3) G.audio.thud(hit / 14);
      camera(dt); world.follow(cam.position); for (const f of world.tick) f(clock);
      if (ghostMesh) { const g = ghost && race.me.lap >= 0 ? ghostAt(race.t - race.me.lapStart) : null; ghostMesh.visible = !!g; if (g) { const y = race.T.at(race.T.locate(g[0], g[1], ghost.hint).s, 0); ghost.hint = y.i; ghostMesh.position.set(g[0], y.y, g[1]); ghostMesh.rotation.y = g[2]; } }
      fx.line(race.me, cfg.guide && !race.me.finished, Math.sqrt(G.tyreGrip(race.me, race.wet)) * 0.97); fx.cars(race.cars, cam.position, dt); fx.rain(cam.position, { x: race.me.vx, z: race.me.vz }, dt);
      const inside = cfg.cam > 1 && !lookBack; meshes.get(race.me).userData.hull.children[3].visible = !inside;
      G.audio.update(race.me, race.cars, cam.position); UI.frame(race, now, race.mode === 'trial' ? delta() : null);
      if (endT && clock > endT) { endT = 0; UI.hideHud(); G.audio.muted = true; G.audio.set(); race.mode === 'quali' ? showQuali() : showRace(); }
      // drop resolution if the device cannot keep up
      if (cfg.quality === 'auto') { slowT += dt; slowN++; if (slowT > 2) { const f = slowN / slowT; if (f < 42 && scale > 0.5) { scale *= 0.84; size(); } slowT = slowN = 0; } }
    }
    renderer.render(world.scene, cam);
  }

  // ---------------------------------------------------------------- wiring
  $('setup').addEventListener('submit', (e) => { e.preventDefault(); $('start').blur(); begin(); });
  $('open-help').onclick = $('p-help').onclick = () => $('help').showModal();
  $('pause-btn').onclick = pause; $('p-resume').onclick = () => $('pause').close(); $('pause').addEventListener('close', () => { if (state === 'race') resume(); });
  $('p-restart').onclick = () => { const s = session; $('pause').close(); open(s); }; $('p-quit').onclick = $('r-quit').onclick = toMenu; $('result').addEventListener('cancel', (e) => e.preventDefault());
  UI.onOpts = () => { G.audio.on = cfg.sound; G.audio.set(); scale = 1; size(); };
  G.debug = { get race() { return race; }, get state() { return state; }, cam, renderer, get world() { return world; } };

  const boot = (saved) => {
    if (saved && saved.cfg) { Object.assign(cfg, saved.cfg); UI.champ = saved.champ || UI.champ; UI.sync(); } size(); UI.menu(); last = performance.now(); requestAnimationFrame(frame);
    if (document.fonts && document.fonts.load) document.fonts.load('italic 900 40px "Sofia Sans Extra Condensed"').then(() => state === 'menu' && UI.onTeam()).catch(() => {});
  };
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ cfg, champ: UI.champ }));
  if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
