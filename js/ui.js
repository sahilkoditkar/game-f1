// Menu, HUD, dialogs and saved settings.
(function () {
  const G = window.G, $ = (id) => document.getElementById(id), { clamp } = G;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('overcut.' + k)); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('overcut.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
  const touch = matchMedia('(pointer: coarse)').matches;
  const DEF = { team: 0, seat: 0, mode: 'weekend', track: 0, laps: 5, weather: 'dry', level: 'rookie', tyre: 'M', guide: true, tc: true, brake: touch, aero: touch, steer: touch, shake: true, sound: true, cam: 0, quality: 'auto', wing: 'mid', mirror: true, voice: true };
  const UI = (G.ui = { store, cfg: Object.assign({}, DEF, store.get('cfg', {})), champ: store.get('champ', null), touch });
  const cfg = UI.cfg;
  UI.save = () => { store.set('cfg', cfg); store.set('champ', UI.champ); };
  UI.driver = () => cfg.team * 2 + cfg.seat;

  const MODES = { weekend: 'Qualify + race', race: 'Race', champ: 'Championship', trial: 'Time attack' };
  const NOTES = {
    weekend: 'One flying lap sets your grid slot, then the race.',
    race: 'Straight to the lights from 12th on the grid.',
    champ: 'Six rounds with qualifying. Points buy car upgrades between races.',
    trial: 'Laps on your own against your best time and its ghost.'
  };
  const seg = (id, name, opts, val, cb) => {
    $(id).innerHTML = opts.map(([v, t]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${String(v) === String(val) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('');
    $(id).onchange = (e) => cb(e.target.value);
  };

  UI.outline = (def) => {
    if (!UI.tracks) UI.tracks = {};
    const T = UI.tracks[def.id] || (UI.tracks[def.id] = G.buildTrack(def)); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, d = '';
    for (let i = 0; i < T.N; i += 8) { x0 = Math.min(x0, -T.x[i]); x1 = Math.max(x1, -T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); d += (i ? 'L' : 'M') + (-T.x[i]).toFixed(0) + ' ' + T.z[i].toFixed(0); }
    return `<svg viewBox="${x0 - 30} ${z0 - 30} ${x1 - x0 + 60} ${z1 - z0 + 60}" aria-hidden="true"><path d="${d}Z"/></svg>`;
  };

  UI.menu = function () {
    document.body.classList.add('at-menu');
    $('teams').innerHTML = G.TEAMS.map((t, i) => `<label title="${esc(t.name)}"><input type="radio" name="team" id="team-${t.id}" value="${i}"${i === cfg.team ? ' checked' : ''} aria-label="${esc(t.name)}"><span style="--a:${t.c1};--b:${t.c2}"></span></label>`).join('');
    $('teams').onchange = (e) => { cfg.team = +e.target.value; UI.refresh(); };
    seg('modes', 'mode', [['weekend', 'Weekend'], ['race', 'Race'], ['champ', 'Championship'], ['trial', 'Time attack']], cfg.mode, (v) => { cfg.mode = v; UI.refresh(); });
    $('tracks').innerHTML = G.TRACKS.map((t, i) => { const b = store.get('best.' + t.id, null); return `<label><input type="radio" name="track" id="track-${t.id}" value="${i}"${i === cfg.track ? ' checked' : ''}><span>${UI.outline(t)}<b>${esc(t.name)}</b>${b ? 'Best ' + G.fmt(b.time) : (UI.tracks[t.id].L / 1000).toFixed(2) + ' km'}</span></label>`; }).join('');
    $('tracks').onchange = (e) => { cfg.track = +e.target.value; UI.refresh(); };
    seg('laps', 'laps', [[3, '3'], [5, '5'], [8, '8'], [12, '12']], cfg.laps, (v) => { cfg.laps = +v; UI.refresh(); });
    seg('weather', 'weather', [['dry', 'Dry'], ['mixed', 'Mixed'], ['wet', 'Rain']], cfg.weather, (v) => { cfg.weather = v; UI.refresh(); });
    seg('level', 'level', Object.entries(G.LEVELS).map(([k, l]) => [k, l.name]), cfg.level, (v) => { cfg.level = v; UI.refresh(); });
    seg('tyre', 'tyre', [['S', 'Soft'], ['M', 'Med'], ['H', 'Hard']], cfg.tyre, (v) => { cfg.tyre = v; UI.refresh(); });
    seg('wing', 'wing', Object.entries(G.WINGS).map(([k, w]) => [k, w.name]), cfg.wing, (v) => { cfg.wing = v; UI.refresh(); });
    const st = store.get('stats', null); $('stats').textContent = st ? `${st.races} race${st.races === 1 ? '' : 's'}, ${st.wins} win${st.wins === 1 ? '' : 's'}, ${st.podiums} podium${st.podiums === 1 ? '' : 's'}, ${st.points} points` : '';
    UI.refresh();
  };
  UI.paint = (tm) => { const s = document.documentElement.style; s.setProperty('--field', tm.c2); s.setProperty('--on', G.inkOn(tm.c2)); const c = new THREE.Color(tm.c2).convertSRGBToLinear(), b = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.06 ? tm.c1 : tm.c2; s.setProperty('--btn', b); s.setProperty('--onbtn', G.inkOn(b)); };
  UI.refresh = function () {
    const tm = G.TEAMS[cfg.team], a = cfg.team * 2, d = G.DRIVERS[UI.driver()], ch = cfg.mode === 'champ', tr = cfg.mode === 'trial', run = ch && UI.champ;
    UI.paint(tm);
    seg('drivers', 'seat', [0, 1].map((k) => [k, G.DRIVERS[a + k][2] + ' ' + G.DRIVERS[a + k][0]]), cfg.seat, (v) => { cfg.seat = +v; UI.refresh(); });
    $('bignum').textContent = d[2]; $('who-name').textContent = d[0]; $('who-team').textContent = tm.name;
    $('f-track').hidden = ch; $('f-laps').hidden = tr; $('f-level').hidden = tr; $('f-tyre').hidden = tr || cfg.weather === 'wet';
    let n = NOTES[cfg.mode]; if (!tr && cfg.level === 'auto') n += ' Rivals adjust to your results.'; if (!tr && cfg.laps >= 5 && cfg.weather === 'dry') n += ' Races of five laps or more need one pit stop.';
    if (run) n = `Round ${UI.champ.round + 1} of ${G.TRACKS.length} is next, at ${G.TRACKS[UI.champ.round].name}. You have ${UI.champ.pts[UI.champ.me] || 0} points.`;
    $('note').textContent = n; $('start').textContent = run ? 'Continue season' : tr ? 'Start lapping' : 'Go racing';
    if (UI.onTeam) UI.onTeam(); UI.save();
  };

  // ---- dialogs
  const OPTS = [['guide', 'Driving line'], ['steer', 'Steering help'], ['brake', 'Automatic braking'], ['aero', 'Automatic aero'], ['tc', 'Traction control'], ['mirror', 'Rear-view mirror'], ['shake', 'Speed effects and shake'], ['voice', 'Engineer voice'], ['sound', 'Sound']];
  $('assists').innerHTML = OPTS.map(([k, t]) => `<label><input type="checkbox" id="opt-${k}"${cfg[k] ? ' checked' : ''}>${t}</label>`).join('') + '<fieldset style="margin-top:8px"><legend>Graphics</legend><div id="quality" class="seg"></div></fieldset>';
  $('assists').addEventListener('change', (e) => { if (e.target.type !== 'checkbox') return; cfg[e.target.id.slice(4)] = e.target.checked; UI.save(); if (UI.onOpts) UI.onOpts(); });
  seg('quality', 'quality', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']], cfg.quality, (v) => { cfg.quality = v; UI.save(); if (UI.onOpts) UI.onOpts(); });
  UI.sync = () => { for (const [k] of OPTS) $('opt-' + k).checked = !!cfg[k]; };

  // ---- hud
  const rows = []; let lastTower = 0, msgT = 0, map, mapT;
  UI.hud = function (race, T) {
    document.body.classList.remove('at-menu'); document.body.classList.toggle('touch', touch); $('hud').hidden = false; $('touch').hidden = !touch;
    $('tower').innerHTML = ''; rows.length = 0; const n = race.mode === 'race' ? 22 : 0; $('tower').hidden = !n;
    for (let i = 0; i < n; i++) { const li = document.createElement('li'); li.innerHTML = '<span class="p"></span><span class="c"></span><span class="n"></span><span class="g"></span><span class="y"></span>'; $('tower').append(li); rows.push({ li, p: li.children[0], c: li.children[1], n: li.children[2], g: li.children[3], y: li.children[4] }); }
    $('revs').innerHTML = '<i></i>'.repeat(12); $('delta').textContent = ''; $('msg').className = ''; $('lamps').className = '';
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, -T.x[i]); x1 = Math.max(x1, -T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    const k = Math.min(330 / (x1 - x0), 250 / (z1 - z0)), ox = 180 - (k * (x0 + x1)) / 2, oz = 140 - (k * (z0 + z1)) / 2; mapT = (x, z) => [ox - x * k, oz + z * k];
    map = new Path2D(); for (let i = 0; i < T.N; i += 3) { const p = mapT(T.x[i], T.z[i]); i ? map.lineTo(...p) : map.moveTo(...p); } map.closePath(); lastTower = 0; UI.zonePaths = T.zones.map((q) => { const z = new Path2D(); for (let s = 0; s <= q.len; s += 12) { const a = T.at(q.a + s, 0), p = mapT(a.x, a.z); s ? z.lineTo(...p) : z.moveTo(...p); } return z; });
  };
  UI.hideHud = () => { $('hud').hidden = $('touch').hidden = true; };
  UI.msg = (text, tone, hold = 3.2) => { const m = $('msg'); m.textContent = text; m.className = 'on ' + (tone || ''); msgT = performance.now() + hold * 1000; };
  UI.lights = (n, on) => { $('lamps').className = on ? 'on' : ''; [...$('lamps').children].forEach((e, i) => e.classList.toggle('lit', i < n)); };
  const set = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  UI.frame = function (race, now, delta) {
    const c = race.me; if (!c) return;
    if (msgT && now > msgT) { $('msg').className = $('msg').className.replace('on', ''); msgT = 0; }
    set($('speed'), String(Math.max(0, Math.round(c.v * 3.6)))); set($('gear'), c.v < -0.5 ? 'R' : race.phase === 'lights' ? 'N' : String(c.gear));
    const lit = Math.round(clamp((c.rpm - 0.55) / 0.42, 0, 1) * 12); [...$('revs').children].forEach((e, i) => { e.style.background = i < lit ? (i < 5 ? '#45d483' : i < 9 ? '#ff5a47' : '#5aa9ff') : ''; });
    if (now - lastTower < 100) return; lastTower = now;
    const cls = (id, s) => { const e = $(id); if (e.className !== s) e.className = s; };
    cls('s-aero', c.aero > 0.5 ? 'on' : c.canAero ? 'can' : ''); cls('s-boost', c.deploy > 1.4e5 && !c.otOn ? 'on' : c.soc > 4e5 ? 'can' : ''); cls('s-ot', c.otOn ? 'on' : c.otArmed && c.otE > 0 ? 'can' : '');
    if (touch) for (const [k, id] of [['aero', 's-aero'], ['boost', 's-boost'], ['ot', 's-ot']]) { const e = document.querySelector(`#touch [data-k=${k}]`), s = $(id).className; e.classList.toggle('can', s === 'can' && k !== 'boost'); e.classList.toggle('on', s === 'on'); }
    if (touch) document.querySelector('#touch [data-t=pit]').classList.toggle('set', !!c.pitReq);
    const wt = race.water, sk = race.rain; set($('cond'), wt < 0.05 && sk < 0.05 ? 'Track dry' : `${sk > 0.05 ? 'Rain' : 'Drying'}, track ${Math.round(wt * 100)}% wet`); cls('flag', race.vsc ? 'on vsc' : race.leaderDone && !c.finished ? 'on end' : race.yellow ? 'on' : ''); set($('flag'), race.vsc ? `Virtual safety car ${Math.ceil(race.vsc.t)}` : race.leaderDone ? 'Chequered flag' : 'Yellow flag');
    const b = c.soc / G.PHYS.batt, w = clamp(1 - c.wear, 0, 1); $('b-batt').style.transform = `scaleX(${b})`; $('b-batt').style.background = b < 0.2 ? 'var(--bad)' : c.harvest ? '#5aa9ff' : 'var(--good)';
    $('b-tyre').style.transform = `scaleX(${Math.max(0.02, w)})`; $('b-tyre').style.background = w < 0.25 ? 'var(--bad)' : w < 0.45 ? 'var(--warn)' : 'var(--good)'; set($('l-tyre'), G.COMPOUNDS[c.comp].name);
    let pl = ''; if (race.mode === 'race') pl = c.pit ? (c.pit.phase === 'stop' ? 'Stopped ' + Math.max(0, c.pit.wait).toFixed(1) + ' s' : 'Pit lane') : c.pitReq ? 'Box this lap: ' + G.COMPOUNDS[c.nextTyre || 'H'].name : c.pen ? 'Penalty ' + c.pen + ' s' : race.mixed && G.compoundGrip(race.bestTyre(), race.water) > G.tyreGrip(c, race.water) * 1.05 ? G.COMPOUNDS[race.bestTyre()].name + 's are faster now' : race.needStop && !c.stops ? 'One stop to make' : c.dmg > 0.25 ? 'Wing damage ' + Math.round(c.dmg * 100) + '%' : ''; set($('pitline'), pl);
    set($('t-now'), c.lap < 0 || race.phase === 'lights' ? '0:00.000' : G.fmt(race.t - c.lapStart)); set($('t-last'), G.fmt(c.last)); set($('t-best'), G.fmt(c.best));
    const de = $('delta'); if (delta != null) { set(de, (delta >= 0 ? '+' : '−') + Math.abs(delta).toFixed(2)); de.style.color = delta < 0 ? 'var(--good)' : 'var(--bad)'; } else set(de, '');
    set($('lapno'), race.mode === 'race' && c.out ? '' : race.mode === 'race' ? `P${c.pos}  ·  Lap ${clamp(c.lap + 1, 1, race.laps)} of ${race.laps}` : c.lap < 0 ? 'Out lap' : race.mode === 'quali' ? 'Qualifying lap' : 'Lap ' + (c.lap + 1) + (c.lapValid ? '' : ', not counted'));
    if (rows.length) {
      const o = race.order, tall = innerHeight > 760 && !touch, me = c.pos - 1, short = innerHeight < 520, m3 = clamp(me, 1, 20), few = 4, a = clamp(me - 3, 3, 17), show = (i) => short ? Math.abs(i - m3) < 2 : tall ? i < 22 : i < 3 || (i >= a && i < a + few + 1);
      rows.forEach((r, i) => { const v = show(i); if (r.li.hidden === v) r.li.hidden = !v; if (!v) return; const q = o[i]; r.li.className = (q === c ? 'me' : '') + (!tall && !short && i === a && a > 3 ? ' cut' : ''); set(r.p, String(i + 1)); set(r.n, q.code); r.c.style.background = q.team.c1; r.y.style.borderColor = G.COMPOUNDS[q.comp].color;
        set(r.g, race.phase === 'lights' ? '' : q.dead ? 'Out' : q.pit ? 'Pit' : i === 0 ? 'Leader' : q.ahead > 98 ? '' : '+' + q.ahead.toFixed(1)); });
    }
    const x = $('map').getContext('2d'); x.clearRect(0, 0, 360, 280); x.lineJoin = 'round'; x.strokeStyle = 'rgba(20,21,24,.85)'; x.lineWidth = 15; x.stroke(map); x.strokeStyle = '#f6f4ee'; x.lineWidth = 6; x.stroke(map); x.strokeStyle = '#45d483'; for (const z of UI.zonePaths) x.stroke(z);
    for (let i = race.order.length - 1; i >= 0; i--) { const q = race.order[i]; if (q === c || q.out) continue; const p = mapT(q.x, q.z); x.fillStyle = '#141518'; x.beginPath(); x.arc(p[0], p[1], 8, 0, 7); x.fill(); x.fillStyle = q.team.c1; x.beginPath(); x.arc(p[0], p[1], 6, 0, 7); x.fill(); }
    const p = mapT(c.x, c.z); x.fillStyle = '#141518'; x.beginPath(); x.arc(p[0], p[1], 14, 0, 7); x.fill(); x.fillStyle = c.team.c2; x.beginPath(); x.arc(p[0], p[1], 10, 0, 7); x.fill();
  };

  UI.table = (head, list) => `<table><thead><tr>${head.map(([t, n]) => `<th${n ? ' class="n"' : ''}>${esc(t)}</th>`).join('')}</tr></thead><tbody>${list.map((r) => `<tr${r.me ? ' class="me"' : ''}>${r.cells.map((c, i) => `<td${head[i][1] ? ' class="n"' : ''}>${i === 1 ? `<i style="background:${r.color}"></i>` : ''}${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  UI.sector = (e) => { const el = $('sectors').children[e.i]; if (e.i === 0) UI.clearSectors(); el.className = e.tone; el.textContent = e.time.toFixed(2); };
  UI.clearSectors = () => { for (const el of $('sectors').children) { el.className = ''; el.textContent = ''; } };
  UI.caption = (t, sub) => { $('caption').hidden = !t; if (t) { $('cap-t').textContent = t; $('cap-s').textContent = sub; } };
  UI.intro = (on) => { $('hud').style.visibility = $('touch').style.visibility = on ? 'hidden' : ''; };
  let seeking = false, R = null;
  UI.replay = (o) => { R = o; $('replay').hidden = !o; if (!o) return; $('rp-seek').max = o.len.toFixed(1); $('rp-seek').value = 0; };
  UI.replayTick = (t, c, rate) => { if (!seeking) $('rp-seek').value = t; const n = `${c.name}, ${Math.round(c.v * 3.6)} km/h`; if ($('rp-name').textContent !== n) $('rp-name').textContent = n; const r = rate === 1 ? 'Slow motion' : rate ? 'Pause' : 'Play'; if ($('rp-rate').textContent !== r) $('rp-rate').textContent = r; };
  $('rp-seek').addEventListener('input', (e) => { seeking = true; R.seek(+e.target.value); }); $('rp-seek').addEventListener('change', () => (seeking = false));
  $('rp-prev').onclick = () => R.who(-1); $('rp-next').onclick = () => R.who(1); $('rp-rate').onclick = () => R.rate(); $('rp-close').onclick = () => R.close();
  // season upgrades
  UI.shop = function () {
    const ch = UI.champ, el = $('shop'); if (!el) return; ch.up = ch.up || {};
    el.innerHTML = `<h3>Develop the car <span>${ch.rd} point${ch.rd === 1 ? '' : 's'} to spend</span></h3><div class="ups">${Object.entries(G.UPGRADES).map(([k, u]) => { const n = ch.up[k] || 0; return `<button type="button" class="quiet" id="up-${k}" data-up="${k}"${n >= 5 || !ch.rd ? ' disabled' : ''}><b>${u.name}</b><small>${u.text}</small><i>${'<em class="f"></em>'.repeat(n)}${'<em></em>'.repeat(5 - n)}</i></button>`; }).join('')}</div>`;
    el.onclick = (e) => { const b = e.target.closest('[data-up]'); if (!b || !ch.rd) return; const k = b.dataset.up; if ((ch.up[k] || 0) >= 5) return; ch.up[k] = (ch.up[k] || 0) + 1; ch.rd--; UI.save(); UI.shop(); };
  };
  UI.result = function (title, sub, html, next, cb, extra) {
    $('r-extra').hidden = !extra; UI.extra = extra && extra[1]; if (extra) $('r-extra').textContent = extra[0];
    $('r-title').textContent = title; $('r-sub').textContent = sub; $('r-body').innerHTML = html; $('r-next').textContent = next; $('r-next').onclick = () => { $('result').close(); cb(); };
    if (!$('result').open) $('result').showModal(); $('result').scrollTop = 0; $('r-next').focus({ preventScroll: true });
  };
  UI.load = (t) => { $('loading').hidden = !t; $('load-text').textContent = t || ''; };
})();
