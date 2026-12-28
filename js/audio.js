// All sound is synthesised: hybrid V6 note, motor whine, wind, tyres, contact, start beeps.
(function () {
  const G = window.G, { clamp } = G;
  const A = (G.audio = { on: true, vol: 0.7 });
  let ac, master, eng, riv, noise;
  function engine(gain) {
    const o = [], g = ac.createGain(), f = ac.createBiquadFilter(), sh = ac.createWaveShaper(), cv = new Float32Array(257); g.gain.value = 0; f.type = 'lowpass'; f.Q.value = 1.2;
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 2.6); } sh.curve = cv;
    for (const [t, m, v, det] of [['sawtooth', 1, 0.5, 0], ['sawtooth', 1.5, 0.28, 7], ['square', 0.5, 0.3, -5], ['triangle', 3, 0.16, 3]]) { const s = ac.createOscillator(), q = ac.createGain(); s.type = t; s.detune.value = det; q.gain.value = v; s.connect(q).connect(sh); s.start(); o.push([s, m]); }
    sh.connect(f).connect(g).connect(master); return { o, g, f, k: gain };
  }
  function hiss(type, freq, q) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start(); return { f, g }; }
  A.start = function () {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); const cp = ac.createDynamicsCompressor(); master.connect(cp).connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        eng = engine(0.2); riv = engine(0.1); A.wind = hiss('bandpass', 700, 0.4); A.tyre = hiss('bandpass', 1500, 3); A.rough = hiss('lowpass', 170, 1); A.rain = hiss('highpass', 2600, 0.3); A.crowd = hiss('bandpass', 850, 0.7); A.air = hiss('bandpass', 2300, 1.4);
        const w = ac.createOscillator(), wg = ac.createGain(); w.type = 'sine'; wg.gain.value = 0; w.connect(wg).connect(master); w.start(); A.whine = [w, wg];
      }
      if (ac.state === 'suspended') ac.resume(); A.set();
    } catch (e) { ac = null; }
  };
  A.set = function () { if (ac) master.gain.setTargetAtTime(A.on && !A.muted ? A.vol : 0, ac.currentTime, 0.03); };
  A.beep = function (f, d = 0.16, v = 0.25, type = 'square') { if (!ac || !A.on) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(master); o.start(t); o.stop(t + d); };
  A.thud = function (v) { if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; f.type = 'lowpass'; f.frequency.value = 420; g.gain.setValueAtTime(clamp(v, 0, 1) * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + 0.32); };
  A.pop = function (v) { if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 1.4; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09); s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + 0.1); };
  A.gun = function () { if (!ac) return; for (const d of [0, 0.09, 1.5, 1.62]) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + d; o.type = 'sawtooth'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.28); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); o.connect(g).connect(master); o.start(t); o.stop(t + 0.36); } };
  // the engineer: a radio click, then the browser's own speech voice
  A.speak = function (text) { if (!A.voice || !A.on || !window.speechSynthesis) return; try { const q = window.speechSynthesis; if (q.speaking) q.cancel(); A.beep(1500, 0.05, 0.06, 'sine'); const u = new SpeechSynthesisUtterance(text.replace(/\bP(\d+)/g, 'P $1')); u.lang = 'en-GB'; u.rate = 1.12; u.pitch = 0.92; u.volume = 0.85; q.speak(u); } catch (e) { /* no speech here */ } };
  A.quiet = function () { try { window.speechSynthesis.cancel(); } catch (e) { /* no speech here */ } };
  A.update = function (c, cars, cam, o = {}) {
    if (!ac || !c) return; const t = ac.currentTime, S = (p, v, k = 0.03) => p.setTargetAtTime(v, t, k);
    const run = (e, r, load, vol, dop) => { const f = (52 + 148 * r) * dop; for (const [o, m] of e.o) S(o.frequency, f * m, 0.02); S(e.f.frequency, 420 + 3800 * r * (0.35 + 0.65 * load), 0.04); S(e.g.gain, vol * e.k, 0.04); };
    const dist = o.dist || 0, near = clamp(1.15 - dist / 170, 0.05, 1); run(eng, c.rpm, c.thr, (0.55 + 0.45 * c.thr) * near, o.dop || 1); if (c.shift) { A.pop(c.shift > 0 ? 0.3 * near : 0.2 * near); c.shift = 0; }
    S(A.rain.g.gain, (o.rain || 0) * 0.07); S(A.crowd.g.gain, (o.crowd || 0) * 0.1, 0.2); S(A.air.g.gain, (c.aero || 0) * clamp(c.v / 90, 0, 1) * 0.05);
    let n = null, nd = 1e9; for (const o of cars) if (o !== c) { const d = Math.hypot(o.x - cam.x, o.z - cam.z); if (d < nd) { nd = d; n = o; } }
    if (n && nd < 110) { const dx = (n.x - cam.x) / nd, dz = (n.z - cam.z) / nd, rv = (n.vx - c.vx) * dx + (n.vz - c.vz) * dz; run(riv, n.rpm, 0.8, clamp(1.1 - nd / 100, 0, 1), clamp(1 - rv / 340, 0.7, 1.4)); } else S(riv.g.gain, 0);
    const v = Math.max(0, c.v) / 90; S(A.wind.g.gain, v * v * 0.17); S(A.wind.f.frequency, 500 + 900 * v); S(A.tyre.g.gain, c.onGrass || c.pit ? 0 : clamp(c.slide - 0.25, 0, 1) * 0.2); S(A.rough.g.gain, (c.onGrass ? 0.9 : c.kerb ? 0.75 : 0) * clamp(c.v / 30, 0, 1));
    const el = c.harvest > 0 ? 0.03 : c.deploy > 2e5 ? 0.034 : 0.008; S(A.whine[0].frequency, 500 + c.v * 30, 0.03); S(A.whine[1].gain, el * clamp(c.v / 20, 0, 1), 0.06);
  };
  A.hush = function () { if (!ac) return; for (const g of [eng.g, riv.g, A.wind.g, A.tyre.g, A.rough.g, A.rain.g, A.crowd.g, A.air.g, A.whine[1]]) g.gain.setTargetAtTime(0, ac.currentTime, 0.08); };
})();
