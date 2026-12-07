// ---------------------------------------------------------------------------
// Striker Arena — shared configuration
// Pitch is 105 x 68 m, +X is the user's attacking direction.
// ---------------------------------------------------------------------------

export const PITCH = {
  L: 105,
  W: 68,
  HL: 52.5,
  HW: 34,
  goalW: 7.32,
  goalH: 2.44,
  goalD: 2.2,
  boxD: 16.5,
  boxW: 40.32,
  sixD: 5.5,
  sixW: 18.32,
  circle: 9.15,
  spot: 11,
};

export const MATCH = {
  duration: 180,        // 3-minute arcade match
  kickoffDelay: 2.2,
  goalPause: 4.3,
  outPause: 1.1,
  playerSpeed: 6.2,     // m/s
  sprintSpeed: 7.2,
  keeperSpeed: 5.5,
  ballR: 0.26,
  gravity: 18,
};

export const DIFF = {
  easy: {
    label: 'EASY',
    speed: 0.88,
    react: 0.5,
    pass: 0.70,
    shoot: 0.62,
    tackle: 0.30,
    keeper: 0.55,
    press: 0.55,
    error: 2.6,
    // How readily possession changes hands. Your team is strongly
    // favoured on every 50/50: you win the ball back fast and loose
    // balls almost always end up with one of your players.
    oppSteal: 0.35,    // multiplier on opponent tackle success vs you
    oppKeep: 0.20,     // chance a won challenge gives them clean possession
    userSteal: 2.20,   // multiplier on your team's tackle success
    userPickup: 1.55,  // loose-ball reach/speed bonus for your team
    oppPickup: 0.85,   // loose-ball reach/speed for the opposition
  },
  normal: {
    label: 'NORMAL',
    speed: 1.0,
    react: 0.75,
    pass: 0.84,
    shoot: 0.78,
    tackle: 0.52,
    keeper: 0.75,
    press: 0.8,
    error: 1.7,
    oppSteal: 0.60,
    oppKeep: 0.45,
    userSteal: 1.55,
    userPickup: 1.32,
    oppPickup: 1.0,
  },
  hard: {
    label: 'HARD',
    speed: 1.09,
    react: 0.92,
    pass: 0.92,
    shoot: 0.9,
    tackle: 0.72,
    keeper: 0.92,
    press: 1.0,
    error: 1.0,
    // Hard is only a little harder than normal: the opposition wins a
    // few more 50/50s, but your team still usually comes away with it.
    oppSteal: 0.85,
    oppKeep: 0.65,
    userSteal: 1.3,
    userPickup: 1.2,
    oppPickup: 1.05,
  },
};

// Original fictional clubs — no real-league marks.
export const TEAMS = [
  {
    id: 'northside', name: 'NORTHSIDE', city: 'Northside', short: 'NOR',
    primary: 0xd7263d, secondary: 0xffffff, accent: 0x101820,
    shorts: 0xffffff, socks: 0xd7263d, gk: 0x9cff57,
    css: '#d7263d', css2: '#ffffff', formation: '4-3-3',
  },
  {
    id: 'riverside', name: 'RIVERSIDE', city: 'Riverside', short: 'RIV',
    primary: 0x1f6feb, secondary: 0xffffff, accent: 0x0b2a4a,
    shorts: 0x0b2a4a, socks: 0x1f6feb, gk: 0xffd23f,
    css: '#1f6feb', css2: '#ffffff', formation: '4-3-3',
  },
  {
    id: 'kingsway', name: 'KINGSWAY', city: 'Kingsway', short: 'KIN',
    primary: 0xffd23f, secondary: 0x141414, accent: 0xffffff,
    shorts: 0x141414, socks: 0xffd23f, gk: 0x6ee7ff,
    css: '#ffd23f', css2: '#141414', formation: '4-4-2',
  },
  {
    id: 'harbour', name: 'HARBOUR CITY', city: 'Harbour', short: 'HAR',
    primary: 0x0fb9b1, secondary: 0x0b2545, accent: 0xffffff,
    shorts: 0x0b2545, socks: 0x0fb9b1, gk: 0xff8a5b,
    css: '#0fb9b1', css2: '#0b2545', formation: '4-3-3',
  },
  {
    id: 'ironworks', name: 'IRONWORKS', city: 'Ironworks', short: 'IRO',
    primary: 0xff7a1a, secondary: 0x2b2b2b, accent: 0xffffff,
    shorts: 0x2b2b2b, socks: 0xff7a1a, gk: 0x8ef0b3,
    css: '#ff7a1a', css2: '#2b2b2b', formation: '4-4-2',
  },
  {
    id: 'meadow', name: 'MEADOW ROVERS', city: 'Meadow', short: 'MEA',
    primary: 0x2ecc71, secondary: 0xffffff, accent: 0x14532d,
    shorts: 0xffffff, socks: 0x2ecc71, gk: 0xffd23f,
    css: '#2ecc71', css2: '#ffffff', formation: '4-3-3',
  },
  {
    id: 'summit', name: 'SUMMIT TOWN', city: 'Summit', short: 'SUM',
    primary: 0x8e5cf7, secondary: 0xffd45a, accent: 0x2a1a4a,
    shorts: 0x2a1a4a, socks: 0x8e5cf7, gk: 0x66ffc2,
    css: '#8e5cf7', css2: '#ffd45a', formation: '4-2-3-1',
  },
  {
    id: 'coastal', name: 'COASTAL', city: 'Coastal', short: 'COA',
    primary: 0x56ccf2, secondary: 0xffffff, accent: 0x0a3d62,
    shorts: 0x0a3d62, socks: 0x56ccf2, gk: 0xff6b6b,
    css: '#56ccf2', css2: '#ffffff', formation: '4-4-2',
  },
];

// [x, z] in metres for the home side (attacks +X). GK first.
export const FORMATIONS = {
  '4-3-3': {
    roles: ['GK', 'RB', 'CB', 'CB', 'LB', 'DM', 'CM', 'CM', 'RW', 'ST', 'LW'],
    pos: [
      [-50, 0],
      [-28, 20], [-32, 7], [-32, -7], [-28, -20],
      [-12, 0], [-6, 13], [-6, -13],
      [14, 20], [20, 0], [14, -20],
    ],
  },
  '4-4-2': {
    roles: ['GK', 'RB', 'CB', 'CB', 'LB', 'RM', 'CM', 'CM', 'LM', 'ST', 'ST'],
    pos: [
      [-50, 0],
      [-28, 20], [-32, 7], [-32, -7], [-28, -20],
      [-8, 22], [-12, 8], [-12, -8], [-8, -22],
      [16, 7], [16, -7],
    ],
  },
  '4-2-3-1': {
    roles: ['GK', 'RB', 'CB', 'CB', 'LB', 'DM', 'DM', 'RW', 'AM', 'LW', 'ST'],
    pos: [
      [-50, 0],
      [-26, 20], [-32, 7], [-32, -7], [-26, -20],
      [-18, 5], [-18, -5],
      [0, 20], [2, 0], [0, -20],
      [18, 0],
    ],
  },
};

export const ROLE_GROUP = {
  GK: 'GK',
  RB: 'DEF', CB: 'DEF', LB: 'DEF', WB: 'DEF',
  DM: 'MID', CM: 'MID', RM: 'MID', LM: 'MID', AM: 'MID', CH: 'MID', DH: 'MID',
  RW: 'ATT', LW: 'ATT', ST: 'ATT', CF: 'ATT', WG: 'ATT', OH: 'ATT',
};

// ---------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const smoothstep = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const angleLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
export const formatTime = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Mirror a formation for the away side (attacks -X).
export function mirrorFormation(name) {
  const f = FORMATIONS[name] || FORMATIONS['4-3-3'];
  return {
    roles: f.roles,
    pos: f.pos.map(([x, z]) => [-x, -z]),
  };
}

export function getFormation(name) {
  const f = FORMATIONS[name] || FORMATIONS['4-3-3'];
  return { roles: f.roles.slice(), pos: f.pos.map((p) => p.slice()) };
}
