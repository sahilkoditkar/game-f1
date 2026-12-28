// Ties it together: rendering loop, input, cameras and the flow between sessions.
(function () {
  const G = window.G, UI = G.ui, cfg = UI.cfg, $ = (id) => document.getElementById(id), { clamp, lerp } = G, DT = 1 / 90;
  let renderer, post = null;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { UI.load('This game needs WebGL, which this browser has turned off.'); return; }
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const cam = new THREE.PerspectiveCamera(60, 1, 0.12, 2600); let W = null, H = null, scale = 1;
  const low = () => cfg.quality === 'low' || (cfg.quality === 'auto' && UI.touch);
  function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low() ? 1.25 : 2) * scale); renderer.setSize(w, h, false); cam.aspect = w / h; if (state !== 'menu') { if (UI.touch && h > w) cam.setViewOffset(w, h, 0, h * 0.14, w, h); else cam.clearViewOffset(); } cam.updateProjectionMatrix(); if (fx) fx.size(h * renderer.getPixelRatio() * 0.9); if (post && hdr()) post.size(); }
  let weak = false; const hdr = () => !low() && !weak && !!post;

  // ---------------------------------------------------------------- state
  let state = 'menu', race = null, world = null, fx = null, meshes = new Map(), acc = 0, last = 0, clock = 0, paused = false, session = null, endT = 0;
  let rep = null, flash = 0, stageShot = 0, screenT = 0, told = UI.store.get('told', {});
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
    if (MAP[e.code]) { key[MAP[e.code]] = true; e.preventDefault(); if (e.code !== 'KeyV') skipIntro(); return; }
    if (e.repeat) return; const act = { KeyP: 'pit', KeyC: 'cam', KeyR: 'reset', Escape: 'pause', KeyM: 'mute', KeyF: 'rewind', Digit1: 'S', Digit2: 'M', Digit3: 'H', Digit4: 'I', Digit5: 'W' }[e.code]; skipIntro(); if (act) { e.preventDefault(); action(act); }
  });
  addEventListener('keyup', (e) => { if (MAP[e.code]) key[MAP[e.code]] = false; });
  addEventListener('blur', () => { for (const k in key) key[k] = false; if (state === 'race' && race && race.phase !== 'done') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'race' && race && race.phase !== 'done') pause(); });
  for (const b of $('touch').querySelectorAll('button')) {
    const k = b.dataset.k, on = (e) => { e.preventDefault(); b.classList.add('down'); if (k) key[k] = true; else action(b.dataset.t); }, off = () => { b.classList.remove('down'); if (k) key[k] = false; };
    b.addEventListener('pointerdown', (e) => { try { b.setPointerCapture(e.pointerId); } catch (x) { /* fine without */ } on(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  addEventListener('pointerdown', () => skipIntro());
  function skipIntro() { if (state === 'race' && race && race.phase === 'lights' && race.lightT < -1.3) race.lightT = -1.3; }
  function doRewind() { const c = race.me; if (race.mode !== 'race' || c.finished) return; if (race.rewind()) { for (const q of race.cars) { snap(q); snap(q); } steer = 0; camH = c.h; flash = 0.75; if (rep) rep.frames.length = Math.min(rep.frames.length, Math.floor(race.t / rep.dt)); UI.msg(`Rewound. ${race.rewinds} left.`, 'good', 1.6); } else UI.msg(race.rewinds ? 'Nothing to rewind yet.' : 'No rewinds left.', 'warn', 1.4); }
  function action(a) {
    const c = race && race.me; if (!c) return;
    if (a === 'pause') pause();
    else if (a === 'cam') { cfg.cam = (cfg.cam + 1) % 4; UI.save(); }
    else if (a === 'mute') { cfg.sound = !cfg.sound; G.audio.on = cfg.sound; G.audio.set(); UI.sync(); UI.save(); UI.msg(cfg.sound ? 'Sound on' : 'Sound off', '', 1); }
    else if (a === 'rewind') doRewind();
    else if (a === 'reset' && race.phase === 'race' && !c.pit) race.rescue(c);
    else if (race.mode !== 'race' || c.finished) return;
    else if (a === 'pit') { if (c.pit) return; c.pitReq = !c.pitReq; UI.msg(c.pitReq ? `Box at the end of this lap. ${G.COMPOUNDS[c.nextTyre].name}s are ready.` : 'Stay out, stay out.', c.pitReq ? 'good' : ''); }
    else if ('SMHIW'.includes(a)) { c.nextTyre = a; c.chose = true; UI.msg('Next set: ' + G.COMPOUNDS[a].name + 's', '', 1.4); }
  }
  function readInput(dt) {
    const c = race.me; let ana = null, thr = key.thr ? 1 : 0, brk = key.brk ? 1 : 0, aero = key.aero, boost = key.boost, ot = key.ot; lookBack = !!key.back;
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected && g.buttons.length > 9) : null;
    if (gp) {
      const x = Math.abs(gp.axes[0]) > 0.08 ? gp.axes[0] : 0, B = (i) => gp.buttons[i] && gp.buttons[i].value; if (x || B(7) > 0.05) usedPad = true; if (usedPad && !key.left && !key.right) ana = -Math.sign(x) * Math.abs(x) ** 1.5;
      thr = Math.max(thr, B(7) || 0); brk = Math.max(brk, B(6) || 0); aero = aero || B(0) > 0.5; boost = boost || B(2) > 0.5 || B(5) > 0.5; ot = ot || B(1) > 0.5; lookBack = lookBack || B(4) > 0.5;
      for (const [i, a] of [[3, 'cam'], [12, 'pit'], [13, 'rewind'], [9, 'pause']]) { const d = B(i) > 0.5; if (d && !padWas[i]) action(a); padWas[i] = d; }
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
    rep = null; UI.inIntro = null;
    for (const m of meshes.values()) { m.traverse((o) => { if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } }); if (world) world.scene.remove(m); } meshes.clear(); ghostMesh = null;
    if (world) { world.dispose(); world = null; } fx = null; race = null; G.audio.hush();
  }
  function open(ses) {
    session = ses; state = 'loading'; paused = false; UI.hideHud(); const def = G.TRACKS[ses.track]; UI.load(def.name); UI.paint(G.TEAMS[cfg.team]); document.body.classList.remove('at-menu');
    setTimeout(() => {
      clear(); UI.outline(def); const T = UI.tracks[def.id], me = UI.driver(), wx = ses.weather || cfg.weather, rainy = wx !== 'dry'; ses.weather = wx; if (!post && !low()) { try { post = new G.Post(renderer); } catch (e) { post = null; } }
      world = G.buildWorld(T, renderer, { rainy, low: low(), shadow: low() ? 1024 : 2048 });
      const mode = ses.stage; race = new G.Race({ track: T, laps: mode === 'race' ? cfg.laps : mode === 'quali' ? 1 : 999, mode, level: cfg.level, weather: wx, wing: cfg.wing, up: ses.kind === 'champ' && UI.champ ? UI.champ.up : null, intro: mode === 'race' && !reduce, tyre: mode === 'race' ? cfg.tyre : 'S', grid: mode === 'race' ? ses.grid : [me], player: me, assists: cfg, seed: ses.seed + (mode === 'race' ? 7 : 0) });
      if (mode !== 'race') race.cars[0].wearRate = 0.05;
      race.me.nextTyre = race.water > 0.3 ? 'I' : cfg.tyre === 'H' ? 'M' : 'H'; rep = mode === 'race' ? { dt: 1 / 12, frames: [] } : null; flash = 0;
      for (const c of race.cars) { const m = G.makeCarMesh(c); c.wetLamp = race.water > 0.3; meshes.set(c, m); world.scene.add(m); snap(c); snap(c); }
      G.addCockpit(meshes.get(race.me)); fx = new G.Fx(world.scene, T, { rainy, hdr: hdr(), night: world.th.night }); world.weather(race.rain, race.water); ghost = null; rec = []; recT = 0;
      if (mode === 'trial') { const b = UI.store.get('best.' + def.id, null); if (b && b.path && !!b.wet === rainy) setGhost(b); }
      camH = race.me.h; steer = 0; for (const k in key) key[k] = false; acc = 0; endT = 0; cam.clearViewOffset(); cam.near = 0.12; size(); UI.hud(race, T); world.lights(0); renderer.compile(world.scene, cam);
      renderer.toneMappingExposure = world.th.exp; state = 'race'; UI.load(''); G.audio.muted = false; G.audio.set(); slowT = slowN = 0; last = performance.now();
      if (mode === 'race') { if (race.opt.intro) UI.caption(def.name, `${ses.kind === 'champ' ? `Round ${ses.track + 1} of ${G.TRACKS.length}, ` : ''}${race.laps} laps, ${{ dry: 'dry', wet: 'heavy rain', mixed: 'changeable skies' }[wx]}. You start P${race.me.pos}.`); else UI.msg(`P${race.me.pos} on the grid. Go when the lights go out.`, '', 5); }
      else UI.msg(mode === 'quali' ? 'Build speed through the last corner. The lap starts at the line.' : 'The lap starts at the line. Space opens the wings.', '', 5);
    }, 40);
  }
  function gridFrom(times) { return times.slice().sort((a, b) => a.time - b.time).map((q) => q.id); }
  function tuneAuto() { G.LEVELS.auto.pace = UI.store.get('skill', 0.89); }
  function begin() {
    tuneAuto();
    G.audio.on = cfg.sound; G.audio.voice = cfg.voice; G.audio.start(); const seed = (Math.random() * 1e6) | 0, me = UI.driver();
    if (cfg.mode === 'trial') return open({ kind: 'trial', stage: 'trial', track: cfg.track, seed });
    if (cfg.mode === 'champ') { if (UI.champ && UI.champ.me !== me) UI.champ = null; if (!UI.champ) UI.champ = { round: 0, pts: {}, me, up: {}, rd: 1 }; UI.champ.up = UI.champ.up || {}; UI.save(); return open({ kind: 'champ', stage: 'quali', track: UI.champ.round, seed, weather: seasonWeather(UI.champ.round, seed) }); }
    if (cfg.mode === 'weekend') return open({ kind: 'weekend', stage: 'quali', track: cfg.track, seed });
    const T = UI.tracks[G.TRACKS[cfg.track].id], g = gridFrom((tuneAuto(), G.qualiTimes(T, cfg.level, false, me, seed))); g.splice(11, 0, me); open({ kind: 'race', stage: 'race', track: cfg.track, seed, grid: g });
  }
  function toMenu() { G.audio.quiet(); UI.replay(null); UI.caption(); for (const d of document.querySelectorAll('dialog[open]')) d.close(); clear(); cam.clearViewOffset(); state = 'menu'; paused = false; UI.hideHud(); size(); UI.menu(); }
  function pause() { if (state !== 'race' || paused || busy()) return; paused = true; G.audio.hush(); $('pause').showModal(); }
  function resume() { paused = false; last = performance.now(); for (const k in key) key[k] = false; }

  function showQuali() {
    const me = race.me, T = race.T, list = G.qualiTimes(T, cfg.level, session.weather === 'wet', me.id, session.seed), t = me.best; list.push({ id: me.id, time: t || 9999 }); list.sort((a, b) => a.time - b.time);
    const pos = list.findIndex((q) => q.id === me.id) + 1;
    UI.result(t ? `You qualified P${pos}` : `P${pos}: no valid lap`, t ? `${G.fmt(t)}, ${pos === 1 ? 'fastest of all' : (t - list[0].time).toFixed(3) + ' s off pole'}.` : 'The lap was deleted for track limits, so you start from the back.',
      UI.table([['Pos', 1], ['Driver'], ['Team'], ['Time', 1]], list.map((q, i) => { const d = G.DRIVERS[q.id], tm = G.TEAMS[d[3]]; return { me: q.id === me.id, color: tm.c1, cells: [i + 1, d[0], tm.name, q.time > 9000 ? 'No time' : G.fmt(q.time)] }; })), 'To the grid', () => open(Object.assign({}, session, { stage: 'race', grid: list.map((q) => q.id) })));
  }
  function showRace() {
    const res = race.results(), me = res.find((r) => r.car === race.me), f = race.fastest, extra = [me.pen ? `${me.pen} s of penalties were added${race.me.noStop ? ' (no pit stop)' : ''}.` : '', f ? `Fastest lap: ${f.car.name}, ${G.fmt(f.time)}.` : ''].filter(Boolean).join(' '), g = race.me.gridPos - me.pos;
    const html = UI.table([['Pos', 1], ['Driver'], ['Gap', 1], ['Best lap', 1], ['Stops', 1], ['Pts', 1]], res.map((r) => ({ me: r.car === race.me, color: r.car.team.c1, cells: [r.pos, r.car.name, r.gap, G.fmt(r.best), r.stops, r.pts || ''] })));
    const title = me.pos === 1 ? 'You win' : me.pos <= 3 ? `P${me.pos}, on the podium` : `P${me.pos}`, sub = `${g > 0 ? `Up ${g} from the grid.` : g < 0 ? `Down ${-g} from the grid.` : 'Finished where you started.'} ${extra}`;
    const st = UI.store.get('stats', { races: 0, wins: 0, podiums: 0, points: 0 }); st.races++; st.points += me.pts; if (me.pos === 1) st.wins++; if (me.pos <= 3) st.podiums++; UI.store.set('stats', st);
    if (cfg.level === 'auto') UI.store.set('skill', clamp(UI.store.get('skill', 0.89) + clamp((5 - me.pos) * 0.003, -0.02, 0.012), 0.8, 1));
    G.audio.speak(me.pos === 1 ? 'P1! You win the race. Superb driving.' : me.pos <= 3 ? `P${me.pos}. That is a podium. Great job.` : me.pos <= 10 ? `P${me.pos}. Points on the board. Good work.` : `P${me.pos}. We regroup and go again.`);
    const watch = ['Watch replay', () => startReplay(show)];
    let show;
    if (session.kind !== 'champ') { show = () => UI.result(title, sub, html, 'Race again', () => open(Object.assign({}, session, { seed: session.seed + 1 })), watch); return show(); }
    const ch = UI.champ; for (const r of res) ch.pts[r.car.id] = (ch.pts[r.car.id] || 0) + r.pts; ch.round++; const gain = 1 + (me.pos <= 10 ? 1 : 0) + (me.pos <= 3 ? 1 : 0); ch.rd = (ch.rd || 0) + gain; ch.up = ch.up || {}; const done = ch.round >= G.TRACKS.length; UI.save();
    show = () => UI.result(title, sub, html, 'Standings', () => standings(done, gain), watch); show();
  }
  function standings(done, gain) {
    const ch = UI.champ, stand = Object.entries(ch.pts).sort((a, b) => b[1] - a[1]), my = stand.findIndex((s) => +s[0] === ch.me) + 1, tp = {}; for (const [id, p] of stand) { const t = G.DRIVERS[id][3]; tp[t] = (tp[t] || 0) + p; }
    const drivers = UI.table([['Pos', 1], ['Driver'], ['Points', 1]], stand.map(([id, p], i) => ({ me: +id === ch.me, color: G.TEAMS[G.DRIVERS[id][3]].c1, cells: [i + 1, G.DRIVERS[id][0], p] }))), teams = UI.table([['Pos', 1], ['Team'], ['Points', 1]], Object.entries(tp).sort((a, b) => b[1] - a[1]).map(([t, p], i) => ({ me: +t === cfg.team, color: G.TEAMS[t].c1, cells: [i + 1, G.TEAMS[t].name, p] })));
    const body = `${done ? '' : '<div id="shop"></div>'}<div class="cols even">${drivers}${teams}</div>`, next = ch.round;
    UI.result(done ? (my === 1 ? 'You are champion' : `P${my} in the championship`) : `Standings after round ${ch.round}`, done ? 'The season is over.' : `Next: ${G.TRACKS[next].name}. You earned ${gain} development point${gain > 1 ? 's' : ''}.`, body, done ? 'New season' : 'Next round', () => { if (done) { UI.champ = null; UI.save(); toMenu(); } else open({ kind: 'champ', stage: 'quali', track: next, seed: session.seed + 31, weather: seasonWeather(next, session.seed) }); });
    if (!done) UI.shop();
  }
  function seasonWeather(i, seed) { const r = G.rng(seed + i * 77)(); return cfg.weather === 'dry' ? 'dry' : cfg.weather === 'wet' ? 'wet' : r < 0.5 ? 'dry' : r < 0.85 ? 'mixed' : 'wet'; }

  // ---------------------------------------------------------------- replay with trackside cameras
  function record() {
    if (!rep || race.phase === 'lights' || race.t < rep.frames.length * rep.dt || rep.frames.length > 12000) return;
    const f = new Float32Array(race.cars.length * 6); race.cars.forEach((c, i) => f.set([c.x, c.z, c.h, c.v, c.aero, (c.out ? 1 : 0) + (c.brk > 0.3 ? 2 : 0) + (c.pit ? 4 : 0)], i * 6)); rep.frames.push(f); (rep.sky = rep.sky || []).push(race.rain, race.water); rep.sky.length = rep.frames.length * 2;
  }
  function startReplay(back) {
    if (!rep || rep.frames.length < 24) return back(); const T = race.T; state = 'replay'; UI.hideHud(); G.audio.quiet(); G.audio.muted = false; G.audio.set();
    rep.t = 0; rep.rate = 1; rep.who = race.cars.indexOf(race.me); rep.back = back; rep.cut = -1; rep.auto = true;
    rep.view = race.cars.map((c) => Object.assign({}, c, { slide: 0, hit: 0, harvest: 0, pit: null, dmg: 0, steerVis: 0, i: T.locate(rep.frames[0][0], rep.frames[0][1]).i, gLat: 0, gLong: 0 }));
    rep.view.forEach((v, i) => { v.i = T.locate(rep.frames[0][i * 6], rep.frames[0][i * 6 + 1]).i; });
    rep.cams = []; for (let s = 70, k = 0; s < T.L - 40; s += 185, k++) { const i = Math.round(s / T.ds) % T.N; let sm = 0; for (let j = -12; j < 12; j++) sm += T.k[(i + j + T.N) % T.N]; const side = Math.abs(sm) > 0.02 ? -Math.sign(sm) : k % 2 ? 1 : -1, a = T.at(s, side * (world.wallOut(i, side) + 1.6)); rep.cams.push({ s, x: a.x, y: a.y + [2.4, 5.5, 3.4, 8][k % 4], z: a.z, kind: k % 5 === 4 ? 'heli' : k % 5 === 2 ? 'board' : 'post' }); }
    UI.replay({ len: rep.frames.length * rep.dt, seek: (v) => { rep.t = v; }, who: (d) => { rep.who = (rep.who + d + race.cars.length) % race.cars.length; rep.cut = -1; }, rate: () => (rep.rate = rep.rate === 1 ? 0.35 : rep.rate === 0.35 ? 0 : 1), close: endReplay });
  }
  function endReplay() { UI.replay(null); G.audio.muted = true; G.audio.set(); G.audio.hush(); state = 'race'; paused = true; rep.back(); }
  function replayFrame(dt) {
    const T = race.T, F = rep.frames, max = (F.length - 2) * rep.dt; rep.t = Math.min(max, rep.t + dt * rep.rate); const k = clamp(rep.t / rep.dt, 0, F.length - 2), a = Math.floor(k), u = k - a, A = F[a], B = F[a + 1], sd = dt * rep.rate;
    rep.view.forEach((v, i) => { const o = i * 6; let dh = B[o + 2] - A[o + 2]; if (dh > 3.14) dh -= 6.2832; else if (dh < -3.14) dh += 6.2832; const jump = Math.abs(A[o] - B[o]) + Math.abs(A[o + 1] - B[o + 1]) > 14; const w = jump ? 1 : u; v.rx = v.x = lerp(A[o], B[o], w); v.rz = v.z = lerp(A[o + 1], B[o + 1], w); v.rh = v.h = A[o + 2] + dh * w; v.v = lerp(A[o + 3], B[o + 3], u); v.aero = lerp(A[o + 4], B[o + 4], u); const fl = B[o + 5]; v.out = !!(fl & 1); v.brk = fl & 2 ? 1 : 0; v.thr = v.brk ? 0 : 1; v.harvest = v.brk;
      let q = T.locate(v.x, v.z, v.i); if (Math.abs(q.lat) > 45) q = T.locate(v.x, v.z); v.i = q.i; v.s = q.s; v.lat = q.lat; v.prog = q.s; v.ry = v.y = T.at(q.s, 0).y; v.vx = Math.sin(v.h) * v.v; v.vz = Math.cos(v.h) * v.v; v.steerVis = lerp(v.steerVis, clamp(Math.atan(3.4 * dh / Math.max(0.5, v.v * rep.dt)) * 1.5, -0.4, 0.4), 0.2); v.gLat = dh / rep.dt * v.v / 9.8; v.onGrass = Math.abs(q.lat) > T.hw + 1.6 && !(fl & 4) && T.def.theme !== 'city'; v.kerb = 0; G.gearbox(v, Math.max(0.001, sd)); G.poseCar(meshes.get(race.cars[i]), v, sd, clock, T); });
    const c = rep.view[rep.who]; let best = 0, bd = 1e9; rep.cams.forEach((q, i) => { let d = q.s - c.s + 70; d = Math.abs(((d % T.L) + T.L * 1.5) % T.L - T.L / 2); if (d < bd) { bd = d; best = i; } }); const q = rep.cams[best]; if (best !== rep.cut) { rep.cut = best; cam.fov = 40; rep.look = null; }
    const sx = Math.sin(c.rh), cz = Math.cos(c.rh); let kind = q.kind; if (kind === 'post') { cam.position.set(q.x, q.y, q.z); const d = Math.hypot(c.rx - q.x, c.rz - q.z); cam.fov += (clamp((2 * Math.atan(6.5 / d) * 180) / Math.PI, 7, 62) - cam.fov) * 0.12; tgt.set(c.rx, c.ry + 0.6, c.rz); } else if (kind === 'heli') { cam.position.set(c.rx - sx * 17 + cz * 9, c.ry + 13, c.rz - cz * 17 - sx * 9); tgt.set(c.rx + sx * 6, c.ry, c.rz + cz * 6); cam.fov = 48; } else { cam.position.set(c.rx + sx * 4.2 + cz * 1.7, c.ry + 0.75, c.rz + cz * 4.2 - sx * 1.7); tgt.set(c.rx - sx * 3, c.ry + 0.7, c.rz - cz * 3); cam.fov = 58; }
    cam.lookAt(tgt); cam.updateProjectionMatrix(); world.weather(rep.sky[a * 2], rep.sky[a * 2 + 1]); fx.water = rep.sky[a * 2 + 1]; fx.rain_ = rep.sky[a * 2]; fx.guide.visible = false; if (sd) fx.cars(rep.view, cam.position, sd); fx.rain(cam.position, { x: 0, z: 0 }, dt); world.follow(cam.position); world.chase(c, clock); for (const f of world.tick) f(clock);
    const dx = c.rx - cam.position.x, dz = c.rz - cam.position.z, d = Math.hypot(dx, dz) || 1; G.audio.update(rep.rate ? c : Object.assign({}, c, { rpm: 0, thr: 0 }), rep.view, cam.position, { dist: d, dop: kind === 'post' ? clamp(1 - (c.vx * dx + c.vz * dz) / d / 340, 0.75, 1.3) : 1, rain: fx.rain_ }); UI.replayTick(rep.t, c, rep.rate);
    draw(0, null);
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

  function draw(speed, mir) {
    flash = Math.max(0, flash - 0.035); const T = race.T;
    if (!hdr()) { $('hud').classList.remove('mir'); renderer.setRenderTarget(null); return renderer.render(world.scene, cam); }
    let m = null; if (mir) { const sl = (T.y[(mir.i + 6) % T.N] - T.y[(mir.i + T.N - 6) % T.N]) / (12 * T.ds); m = { x: mir.rx, y: mir.ry, z: mir.rz, h: mir.rh, sl, hide: meshes.get(mir) }; }
    $('hud').classList.toggle('mir', !!m && innerWidth > 900);
    const w = Math.min(380, innerWidth * 0.32), h = w / 4, top = 14; post.render(world.scene, cam, { speed: reduce || !cfg.shake ? 0 : speed, exposure: world.th.exp, rain: cfg.cam > 2 ? 0 : fx.rain_, time: clock, flash, tint: world.th.night ? [0.97, 0.99, 1.05] : [1.03, 1, 0.965], mirror: innerWidth > 900 ? m : null, mirrorRect: [(innerWidth - w) / 2, innerHeight - top - h, w, h] });
  }
  function introCam() { // three short shots of the grid before the lights
    const t = race.lightT + 7.5, T = race.T, c = race.me, shot = Math.floor(t / 2.1), u = (t % 2.1) / 2.1; if (shot === 0) { const a = T.at(T.L + 16 - u * 9, 2.6 - u * 5); cam.position.set(a.x, a.y + 0.7 + u * 0.5, a.z); const b = T.at(T.L - 26, 0); tgt.set(b.x, b.y + 0.7, b.z); cam.fov = 42; } else if (shot === 1) { const a = T.at(T.L - 215 + u * 45, -T.pit.side * 16), b = T.at(T.L - 95 + u * 45, 0); cam.position.set(a.x, a.y + 19 - u * 3, a.z); tgt.set(b.x, b.y, b.z); cam.fov = 46; } else { const an = c.rh + 0.5 + u * 1.1, d = 5.4; cam.position.set(c.rx + Math.sin(an) * d, c.ry + 0.9 + u * 0.5, c.rz + Math.cos(an) * d); tgt.set(c.rx, c.ry + 0.55, c.rz); cam.fov = 44; }
    if (innerWidth < innerHeight) cam.fov += 14; cam.lookAt(tgt); cam.updateProjectionMatrix();
  }
  let rumT = 0;
  function rumble(hit) { const c = race.me; if (!usedPad || clock < rumT) return; const a = hit > 3 ? Math.min(1, hit / 12) : c.kerb || c.onGrass ? 0.35 : c.slide > 0.5 ? 0.2 : 0; if (!a) return; rumT = clock + 0.09; for (const g of navigator.getGamepads()) if (g && g.vibrationActuator) g.vibrationActuator.playEffect('dual-rumble', { duration: 110, strongMagnitude: a, weakMagnitude: a * 0.7 }).catch(() => {}); }
  function hints() { // each tip appears once, the first time it is useful
    const c = race.me; if (race.phase !== 'race' || c.finished || clock < hintT) return; const T = UI.touch, tip = (k, text) => { if (told[k]) return false; told[k] = 1; UI.store.set('told', told); UI.msg(text, '', 5); hintT = clock + 7; return true; };
    if (c.canAero && !c.aeroReq && !cfg.aero && c.v > 40 && tip('aero', T ? 'Aero zone. Tap Aero to open the wings.' : 'Aero zone. Press Space to open the wings.')) return;
    if (race.mode === 'race' && c.onGrass && c.lap >= 0 && tip('rewind', T ? 'Made a mistake? Tap Rewind to go back 7 seconds.' : 'Made a mistake? Press F to go back 7 seconds.')) return;
    if (c.v > 45 && c.thr > 0.9 && c.soc > 2.6e6 && race.t > 14 && tip('boost', T ? 'Hold Boost to spend battery on the way out of corners.' : 'Hold Shift to spend battery on the way out of corners.')) return;
    if (race.needStop && c.lap >= 1 && !c.pitReq && !c.stops && !c.pit && tip('pit', T ? 'You need one stop. Tap Pit any lap before the end.' : 'You need one stop. Press P on any lap before the last.')) return;
  }
  let hintT = 0;

  function events() {
    for (const e of race.events.splice(0)) {
      if (e.type === 'rewound' || e.type === 'flagcolor') continue;
      if (e.type === 'light') { UI.lights(e.n, true); world.lights(e.n); G.audio.beep(440, 0.18, 0.2); }
      else if (e.type === 'go') { UI.lights(0, true); world.lights(0); setTimeout(() => UI.lights(0, false), 500); G.audio.beep(880, 0.4, 0.22); }
      else if (e.type === 'msg') { UI.msg(e.text, e.tone, e.radio ? 4.5 : 3.2); if (e.radio) { G.audio.speak(e.text); const c = race.me; if (!c.chose || race.water > 0.2) { const b = race.bestTyre(); c.nextTyre = b === 'M' ? (c.comp === 'H' ? 'M' : 'H') : b; } } }
      else if (e.type === 'sector') UI.sector(e);
      else if (e.type === 'ot') { UI.msg(`Overtake boost ready. Hold ${UI.touch ? 'Pass' : 'E'} on the straight.`, 'good'); G.audio.beep(1200, 0.12, 0.12, 'sine'); }
      else if (e.type === 'pitin') { UI.msg('Pit limiter on. We have the car.', ''); G.audio.speak('Pit limiter on. We have the car.'); }
      else if (e.type === 'pitout') UI.msg(`${e.time.toFixed(1)} s stop. Push now.`, 'good');
      else if (e.type === 'flag' && !race.me.finished) UI.msg('The winner is home. Finish your lap.', '');
      else if (e.type === 'lapstart') { UI.clearSectors(); rec = []; splits = []; recT = 0; }
      else if (e.type === 'finish') endT = clock + (race.mode === 'race' ? 3 : 1.4);
      else if (e.type === 'lap') {
        if (!e.car.player) { if (e.fast) UI.msg(`Fastest lap: ${e.car.name}, ${G.fmt(e.time)}`, ''); continue; }
        if (race.mode === 'trial') {
          const id = race.T.def.id, b = UI.store.get('best.' + id, null); if (e.valid && rec.length && (!b || e.time < b.time)) { const n = { time: +e.time.toFixed(3), path: rec, splits: splits.map((s) => +s.toFixed(1)), wet: session.weather !== 'dry' }; UI.store.set('best.' + id, n); setGhost(n); UI.msg('New best: ' + G.fmt(e.time), 'good'); } else UI.msg(e.valid ? G.fmt(e.time) : 'Lap not counted', e.valid ? '' : 'warn');
          rec = []; splits = []; recT = 0;
        } else if (race.mode === 'race' && race.phase === 'race') { const c = race.me; UI.msg(e.fast ? 'Fastest lap: ' + G.fmt(e.time) : `P${c.pos}. ${c.pos > 1 ? c.ahead.toFixed(1) + ' s to ' + race.order[c.pos - 2].code : 'Clear ahead'}${c.wear > 0.7 ? '. Tyres are going off.' : '.'}`, e.fast ? 'good' : ''); UI.clearSectors(); const left = race.laps - c.lap; if (left > 0) G.audio.speak(e.fast ? `Fastest lap. ${left} to go.` : `P${c.pos}. ${c.pos > 1 ? `${c.ahead.toFixed(1)} to the car ahead. ` : 'You lead. '}${left === 1 ? 'Final lap.' : left + ' laps to go.'}${c.wear > 0.7 ? ' Tyres are fading.' : ''}`); }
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
    else { const top = cfg.cam === 2, y = top ? 1.34 : 0.9, z = top ? -0.62 : -0.06, b = lookBack ? -1 : 1; cam.position.set(c.rx + sx * z + j(), c.ry + y + j() * 0.6, c.rz + cz * z + j()); tgt.set(cam.position.x + sx * 10 * b, cam.position.y + sl * 10 * b - (top ? 0.75 : 0.5), cam.position.z + cz * 10 * b); fov = 62 + 12 * f; }
    if (innerWidth < innerHeight) fov += 12; cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.updateProjectionMatrix();
  }
  function frame(now) {
    requestAnimationFrame(frame); let dt = Math.min(0.1, (now - last) / 1000); last = now; if (dt <= 0) return; clock += dt;
    if (innerWidth !== W || innerHeight !== H) { W = innerWidth; H = innerHeight; size(); }
    if (state === 'menu') return drawMenu(dt); if (state === 'replay') return replayFrame(dt); if (state !== 'race' || !race) return;
    const live = !paused; if (live) {
      acc += dt; const inp = readInput(dt); let hit = 0;
      while (acc >= DT) { race.step(DT, inp); acc -= DT; hit = Math.max(hit, race.me.hit); for (const c of race.cars) snap(c); if (race.mode === 'trial') trialStep(); record(); }
      race.me.hit = hit; const a = acc / DT;
      for (const c of race.cars) { let d = c.nh2 - c.ph; if (d > 3.14) d -= 6.2832; else if (d < -3.14) d += 6.2832; const jump = Math.abs(c.nx2 - c.px) + Math.abs(c.nz2 - c.pz) > 6; c.rx = jump ? c.nx2 : lerp(c.px, c.nx2, a); c.rz = jump ? c.nz2 : lerp(c.pz, c.nz2, a); c.ry = lerp(c.py, c.ny2, a); c.rh = c.ph + d * a; const sv = clamp(Math.atan(3.4 * (c.steer * (c.kMax || 0.1))) , -0.42, 0.42) * (c.v > 20 ? 1.6 : 1); c.steerVis = lerp(c.steerVis || 0, sv, Math.min(1, dt * 14)); G.poseCar(meshes.get(c), c, dt, clock, race.T); }
      events(); if (hit > 3) G.audio.thud(hit / 14); rumble(hit);
      const intro = race.phase === 'lights' && race.lightT < -1.2; if (intro !== UI.inIntro) { UI.inIntro = intro; UI.intro(intro); if (!intro) { UI.caption(); camH = race.me.h; } } if (intro) introCam(); else camera(dt);
      world.weather(race.rain, race.water); fx.water = race.water; fx.rain_ = race.rain; for (const c of race.cars) c.wetLamp = race.water > 0.3; world.chase(race.me, clock); hints();
      world.flag(race.vsc ? 'vsc' : race.leaderDone ? 'end' : race.yellow ? 'yellow' : race.phase === 'race' && race.t < 8 ? 'green' : '', race.yellow ? race.yellow.s : 0, clock);
      if (clock > screenT) { screenT = clock + 1; world.screen({ title: race.mode === 'race' ? `LAP ${clamp(race.order[0].lap + 1, 1, race.laps)} / ${race.laps}` : race.T.def.name.toUpperCase(), list: race.order.slice(0, 5).map((c, i) => ({ name: c.name, color: c.team.c1, gap: i ? '+' + Math.min(99, c.ahead).toFixed(1) : '' })) }); }
      world.follow(cam.position); for (const f of world.tick) f(clock);
      if (ghostMesh) { const g = ghost && race.me.lap >= 0 ? ghostAt(race.t - race.me.lapStart) : null; ghostMesh.visible = !!g; if (g) { const y = race.T.at(race.T.locate(g[0], g[1], ghost.hint).s, 0); ghost.hint = y.i; ghostMesh.position.set(g[0], y.y, g[1]); ghostMesh.rotation.y = g[2]; } }
      fx.line(race.me, cfg.guide && !race.me.finished && !intro, Math.sqrt(G.tyreGrip(race.me, race.water)) * 0.97); fx.cars(race.cars, cam.position, dt); fx.rain(cam.position, { x: race.me.vx, z: race.me.vz }, dt);
      const inside = cfg.cam > 1 && !lookBack && !intro, mm = meshes.get(race.me); mm.userData.helm.visible = !inside; mm.userData.cockpit.g.visible = inside && cfg.cam === 3; G.drawCockpit(mm, race.me, now, race.me.canAero ? 'AERO' : race.me.otArmed && race.me.otE > 0 ? 'PASS' : G.COMPOUNDS[race.me.comp].name);
      G.audio.update(race.me, race.cars, cam.position, { rain: race.rain, crowd: race.phase === 'lights' ? 0.5 : (race.me.s > race.T.L - 260 || race.me.s < 130) ? 0.8 : 0.12 }); UI.frame(race, now, race.mode === 'trial' ? delta() : null);
      if (endT && clock > endT) { endT = 0; UI.hideHud(); G.audio.muted = true; G.audio.set(); race.mode === 'quali' ? showQuali() : showRace(); }
      // drop resolution if the device cannot keep up
      if (cfg.quality === 'auto') { slowT += dt; slowN++; if (slowT > 2) { const f = slowN / slowT; if (f < 42 && scale > 0.5) { scale *= 0.84; if (scale < 0.62) weak = true; size(); } slowT = slowN = 0; } }
    }
    draw(clamp((race.me.v - 25) / 65, 0, 1), cfg.mirror && !low() && race.phase !== 'done' && !UI.inIntro && !lookBack ? race.me : null);
  }

  // ---------------------------------------------------------------- wiring
  $('setup').addEventListener('submit', (e) => { e.preventDefault(); $('start').blur(); begin(); });
  $('open-help').onclick = $('p-help').onclick = () => $('help').showModal();
  $('pause-btn').onclick = pause; $('p-resume').onclick = () => $('pause').close(); $('pause').addEventListener('close', () => { if (state === 'race') resume(); });
  $('r-extra').onclick = () => { $('result').close(); if (UI.extra) UI.extra(); };
  $('p-restart').onclick = () => { const s = session; $('pause').close(); open(s); }; $('p-quit').onclick = $('r-quit').onclick = toMenu; $('result').addEventListener('cancel', (e) => e.preventDefault());
  UI.onOpts = () => { G.audio.on = cfg.sound; G.audio.voice = cfg.voice; if (!cfg.voice) G.audio.quiet(); G.audio.set(); scale = 1; weak = false; size(); };
  G.debug = { tape: () => record(), get race() { return race; }, get state() { return state; }, cam, renderer, get world() { return world; } };

  const boot = (saved) => {
    if (saved && saved.cfg) { Object.assign(cfg, saved.cfg); UI.champ = saved.champ || UI.champ; UI.sync(); } size(); UI.menu(); last = performance.now(); requestAnimationFrame(frame);
    if (document.fonts && document.fonts.load) document.fonts.load('italic 900 40px "Sofia Sans Extra Condensed"').then(() => state === 'menu' && UI.onTeam()).catch(() => {});
  };
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ cfg, champ: UI.champ }));
  if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
