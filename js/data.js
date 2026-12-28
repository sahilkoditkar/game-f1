// Everything that names or tunes the game world. All teams, drivers, circuits and brands are invented.
(function (root) {
  const G = (root.G = root.G || {});

  // c1 body, c2 second colour, c3 accent. pace: small performance offset of the car.
  G.TEAMS = [
    { id: 'corvane',  name: 'Corvane Racing',   c1: '#0f7c7a', c2: '#ff7a1a', c3: '#f4efe2', pace: 1.000 },
    { id: 'halden',   name: 'Halden Works',     c1: '#e2a90f', c2: '#23252b', c3: '#ffffff', pace: 0.998 },
    { id: 'ostrel',   name: 'Ostrel Nine',      c1: '#e9ebee', c2: '#1a49c9', c3: '#ff4f3a', pace: 0.997 },
    { id: 'marisma',  name: 'Marisma GP',       c1: '#c8186b', c2: '#1b1c40', c3: '#ffd6e6', pace: 0.995 },
    { id: 'tanager',  name: 'Tanager',          c1: '#e0452b', c2: '#f7ead0', c3: '#26221f', pace: 0.993 },
    { id: 'kessrin',  name: 'Kessrin Motors',   c1: '#59636f', c2: '#c6ee3a', c3: '#14171b', pace: 0.991 },
    { id: 'solenne',  name: 'Solenne Ito',      c1: '#5a36b0', c2: '#93f0cf', c3: '#ffffff', pace: 0.989 },
    { id: 'pampero',  name: 'Pampero',          c1: '#49a6df', c2: '#7a1730', c3: '#ffffff', pace: 0.987 },
    { id: 'juniper',  name: 'Juniper Dynamics', c1: '#1c5a36', c2: '#d98a4e', c3: '#f3e6d3', pace: 0.985 },
    { id: 'redwater', name: 'Redwater Union',   c1: '#6d1428', c2: '#e0bb62', c3: '#f6efe0', pace: 0.983 },
    { id: 'zephyra',  name: 'Zephyra Lab',      c1: '#1d2f6b', c2: '#5fe1f2', c3: '#ffffff', pace: 0.981 }
  ];

  // [name, code, number, team index, skill]
  G.DRIVERS = [
    ['Idris Vael', 'VAE', 7, 0, 1.000],     ['Noor Castellan', 'CAS', 28, 0, 0.994],
    ['Mateo Quillon', 'QUI', 3, 1, 0.999],  ['Britt Halvorne', 'HAL', 52, 1, 0.992],
    ['Aiko Harrowe', 'HAR', 9, 2, 0.998],   ['Dario Fenn', 'FEN', 61, 2, 0.990],
    ['Lena Sorkine', 'SOR', 17, 3, 0.996],  ['Tobi Adeyrin', 'ADE', 40, 3, 0.991],
    ['Rui Montalvar', 'MON', 21, 4, 0.997], ['Petra Lindqual', 'LIN', 72, 4, 0.989],
    ['Caspian Rourke', 'ROU', 15, 5, 0.995],['Mei Tanzawa', 'TAN', 36, 5, 0.988],
    ['Emeka Strand', 'STR', 48, 6, 0.994],  ['Yuna Ferreld', 'FER', 5, 6, 0.990],
    ['Nico Barrantes', 'BAR', 83, 7, 0.993],['Ines Okparo', 'OKP', 19, 7, 0.986],
    ['Sven Marlowick', 'MAR', 66, 8, 0.992],['Tala Verridge', 'VER', 33, 8, 0.987],
    ['Anton Dvorin', 'DVO', 90, 9, 0.989],  ['Zuri Pellam', 'PEL', 12, 9, 0.985],
    ['Hugo Ashgrove', 'ASH', 57, 10, 0.988],['Kiri Nakaleva', 'NAK', 24, 10, 0.984]
  ];

  // Corners are polygon vertices: [x, z, radius]. elev: [lap fraction, metres].
  G.TRACKS = [
    {
      id: 'sereia', name: 'Porto Sereia', place: 'Cliff road above a warm sea', theme: 'coast',
      hw: 7, runoff: 17, pitSide: 1, start: 0.60,
      verts: [
        [-520, 0, 62], [470, 0, 24], [430, 150, 40], [600, 270, 48], [590, 590, 62], [170, 660, 50],
        [140, 430, 42], [10, 392, 60], [-60, 570, 60], [-300, 620, 85], [-360, 420, 20], [-180, 270, 46],
        [-300, 160, 58], [-600, 230, 40]
      ],
      elev: [[0, 4], [0.14, 5], [0.27, 16], [0.42, 24], [0.55, 17], [0.68, 21], [0.82, 11], [0.93, 5]]
    },
    {
      id: 'kaldmoor', name: 'Kaldmoor', place: 'Fast sweeps through a northern forest', theme: 'forest',
      hw: 7, runoff: 19, pitSide: -1, start: 0.62,
      verts: [
        [-420, -60, 90], [420, -60, 60], [610, 120, 85], [520, 330, 60], [700, 520, 70], [560, 830, 80],
        [110, 770, 70], [90, 500, 80], [-70, 540, 80], [-220, 800, 60], [-440, 760, 42], [-400, 500, 90],
        [-600, 330, 80], [-660, 60, 85]
      ],
      elev: [[0, 10], [0.12, 6], [0.26, 24], [0.4, 40], [0.52, 30], [0.64, 44], [0.78, 34], [0.9, 16]]
    },
    {
      id: 'halcyon', name: 'Halcyon Quay', place: 'Harbour streets under floodlights', theme: 'city',
      hw: 6.6, runoff: 4.2, pitSide: 1, start: 0.58,
      verts: [
        [-430, 0, 30], [430, 0, 26], [430, 190, 26], [600, 190, 34], [600, 590, 28], [330, 590, 46],
        [250, 370, 60], [70, 350, 26], [70, 580, 24], [-250, 580, 60], [-330, 430, 60], [-560, 400, 26],
        [-560, 190, 24], [-430, 190, 24]
      ],
      elev: [[0, 2], [0.3, 3], [0.5, 7], [0.7, 6], [0.88, 2]]
    },
    {
      id: 'qasr', name: 'Qasr Veyl', place: 'Long straights through desert dusk', theme: 'desert',
      hw: 7.6, runoff: 21, pitSide: -1, start: 0.60,
      verts: [
        [-560, 0, 60], [540, 0, 32], [560, 200, 44], [340, 260, 30], [360, 430, 50], [700, 480, 45], [690, 780, 60],
        [330, 820, 70], [200, 580, 60], [20, 650, 80], [-60, 870, 50], [-420, 840, 60], [-460, 560, 28], [-220, 440, 60],
        [-280, 230, 55], [-600, 250, 45]
      ],
      elev: [[0, 4], [0.2, 6], [0.38, 14], [0.55, 9], [0.7, 18], [0.86, 6]]
    },
    {
      id: 'vetrano', name: 'Passo Vetrano', place: 'Hairpins climbing an alpine pass', theme: 'alpine',
      hw: 6.8, runoff: 13, pitSide: -1, start: 0.60,
      verts: [
        [-440, 0, 60], [430, 0, 45], [570, 200, 24], [350, 320, 26], [570, 500, 26], [420, 700, 60], [180, 650, 50],
        [130, 440, 40], [-60, 420, 40], [-90, 700, 60], [-340, 760, 50], [-430, 560, 24], [-220, 430, 28], [-300, 220, 50],
        [-570, 190, 50]
      ],
      elev: [[0, 8], [0.1, 12], [0.24, 38], [0.38, 62], [0.5, 70], [0.63, 54], [0.76, 36], [0.9, 12]]
    },
    {
      id: 'luma', name: 'Costa Luma', place: 'Flat-out curves by a tropical lagoon', theme: 'tropic',
      hw: 7.2, runoff: 18, pitSide: 1, start: 0.60,
      verts: [
        [-480, 0, 80], [500, 0, 52], [690, 170, 60], [620, 430, 90], [380, 480, 40], [400, 720, 60], [100, 830, 90],
        [-90, 640, 60], [0, 440, 38], [-210, 330, 45], [-330, 560, 80], [-620, 600, 60], [-650, 260, 90]
      ],
      elev: [[0, 3], [0.2, 5], [0.4, 14], [0.55, 20], [0.7, 12], [0.88, 4]]
    }
  ];

  // life is a share of race distance (never under 2.5 laps)
  G.COMPOUNDS = {
    S: { name: 'Soft', color: '#f0384a', grip: 1.022, life: 0.5 },
    M: { name: 'Medium', color: '#f7c325', grip: 1.0, life: 0.8 },
    H: { name: 'Hard', color: '#f2f2f2', grip: 0.982, life: 1.35 },
    I: { name: 'Inter', color: '#35c46a', grip: 1.0, life: 1.1 },
    W: { name: 'Wet', color: '#2f7bf0', grip: 1.0, life: 1.6 }
  };

  G.LEVELS = {
    rookie: { name: 'Rookie', pace: 0.875 },
    pro: { name: 'Pro', pace: 0.935 },
    elite: { name: 'Elite', pace: 0.985 },
    auto: { name: 'Auto', pace: 0.9 }
  };

  // Season upgrades, five steps each. Effects are applied in race.js.
  G.UPGRADES = {
    power: { name: 'Engine', text: '+0.9% power a step' },
    aero: { name: 'Downforce', text: '+1.2% cornering load a step' },
    hybrid: { name: 'Hybrid', text: '+7% charge recovered a step' },
    tyres: { name: 'Tyre care', text: '6% less wear a step' }
  };
  G.WINGS = { low: { name: 'Low drag', w: -1 }, mid: { name: 'Balanced', w: 0 }, high: { name: 'High grip', w: 1 } };

  G.POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  G.BRANDS = ['VOLTIQ', 'Nimbra Air', 'HEXALUBE', 'Koruna', 'PILOTE 9', 'Osmia', 'TERRAVOLT', 'Quay & Co', 'LUMENGO', 'Brisa'];

  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.smooth = (a, b, v) => { const t = G.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.fmt = function (t) {
    if (t == null || !isFinite(t)) return '–:––.–––';
    const ms = Math.round(t * 1000), m = Math.floor(ms / 60000);
    return m + ':' + String(Math.floor((ms % 60000) / 1000)).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
  };
})(typeof window !== 'undefined' ? window : globalThis);
