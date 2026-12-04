import * as THREE from '../vendor/three.module.js';
import {
  PITCH, MATCH, DIFF, TEAMS, getFormation, mirrorFormation,
  clamp, lerp, rand, dist2D,
} from './config.js?v=31';
import { buildWorld } from './world.js?v=31';
import { createTeam } from './player.js?v=31';
import { Ball } from './ball.js?v=31';
import { AI } from './ai.js?v=31';
import { Input } from './input.js?v=31';
import { HUD } from './hud.js?v=31';
import { GameAudio } from './audio.js?v=31';

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const IS_TOUCH = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.25 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd0ff);
scene.fog = new THREE.Fog(0xbfe3ff, 170, 380);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 700);
camera.position.set(0, 42, 96);
camera.lookAt(0, 0, 0);

const world = buildWorld(scene, renderer);

const audio = new GameAudio();
const ball = new Ball(scene);
const ai = new AI(DIFF.normal);

// Aim visuals.
const aimArrow = new THREE.ArrowHelper(
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 5, 0xc8ff4d, 1.15, 0.6
);
aimArrow.position.y = 0.14;
aimArrow.visible = false;
scene.add(aimArrow);
const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.38, 0.55, 26),
  new THREE.MeshBasicMaterial({
    color: 0xc8ff4d, transparent: true, opacity: 0.85,
    side: THREE.DoubleSide, depthWrite: false,
  })
);
aimRing.rotation.x = -Math.PI / 2;
aimRing.visible = false;
scene.add(aimRing);

const passArrow = new THREE.ArrowHelper(
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 5, 0x7fe7ff, 0.85, 0.42
);
passArrow.position.y = 0.13;
passArrow.visible = false;
scene.add(passArrow);
const passRing = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.42, 22),
  new THREE.MeshBasicMaterial({
    color: 0x7fe7ff, transparent: true, opacity: 0.8,
    side: THREE.DoubleSide, depthWrite: false,
  })
);
passRing.rotation.x = -Math.PI / 2;
passRing.visible = false;
scene.add(passRing);

// Ring under the player who currently has the ball (either team).
const possessionRing = new THREE.Mesh(
  new THREE.RingGeometry(0.78, 0.94, 28),
  new THREE.MeshBasicMaterial({
    color: 0x7fe7ff, transparent: true, opacity: 0.72,
    side: THREE.DoubleSide, depthWrite: false,
  })
);
possessionRing.rotation.x = -Math.PI / 2;
possessionRing.visible = false;
scene.add(possessionRing);

// Penalty aim marker, placed on the goal plane.
const penaltyTarget = new THREE.Mesh(
  new THREE.RingGeometry(0.16, 0.3, 24),
  new THREE.MeshBasicMaterial({
    color: 0xc8ff4d, transparent: true, opacity: 0.9,
    side: THREE.DoubleSide, depthWrite: false,
  })
);
penaltyTarget.rotation.y = Math.PI / 2;
penaltyTarget.visible = false;
scene.add(penaltyTarget);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const S = {
  mode: 'menu',          // menu | kickoff | play | goal | out | fulltime
  paused: false,
  homeTeam: TEAMS[0],
  awayTeam: TEAMS[1],
  diffKey: 'normal',
  diff: DIFF.normal,
  condition: 'day',
  teams: [],
  active: null,
  score: [0, 0],
  shots: [0, 0],
  poss: [0, 0],
  time: MATCH.duration,
  kickoffTeam: 0,
  kickoffTimer: 0,
  kickoffCount: 99,
  goalTimer: 0,
  outTimer: 0,
  outInfo: null,
  shake: 0,
  switchLock: 0,
  userPass: { active: false, time: 0, target: null },
  aimLock: false,
  aimLockT: 0,
  attackPending: 0,
  attackPendingType: '',
  hoverMate: null,
  hoverPassT: 0,
  elapsed: 0,
  lastResult: null,
  scorer: null,
  gameMode: 'quick',
  pen: {
    turn: 0, round: 1, kicks: [0, 0], score: [0, 0], saves: [0, 0],
    phase: 'idle', timer: 0, shotTimer: 0, aiTimer: 0,
    taker: null, keeper: null, gkDir: 0,
  },
};

const camLook = new THREE.Vector3(0, 0, 0);
let orbit = 0;

// ---------------------------------------------------------------------------
// HUD + input
// ---------------------------------------------------------------------------
const hud = new HUD({
  onStart: (teamId, diffKey, condition, gameMode) => startMatch(teamId, diffKey, condition, gameMode),
  onPause: () => togglePause(),
  onResume: () => togglePause(),
  onRestart: () => startMatch(S.homeTeam.id, S.diffKey, S.condition, S.gameMode),
  onMenu: () => returnToMenu(),
  onAgain: () => startMatch(S.homeTeam.id, S.diffKey, S.condition, S.gameMode),
  onPass: () => userPass(false),
  onSwitch: () => switchActive(),
  onGkLeft: () => penaltyGkMove(-1),
  onGkDive: () => penaltyDive(null),
  onGkRight: () => penaltyGkMove(1),
  onUi: () => audio.ui(),
});

const input = new Input(canvas, camera, {
  onAnyInput: () => audio.init(),
  onAimStart: () => {
    if (S.mode === 'play' && S.active && ball.owner === S.active) {
      S.aimLock = true;
      S.aimLockT = 1.5;
    }
  },
  onAimEnd: () => {
    S.aimLock = false;
    S.aimLockT = 0;
  },
  onTap: (p) => {
    if (S.mode === 'penalty') penaltyTap(p);
    else onTap(p);
  },
  onShoot: (a) => {
    if (S.mode === 'penalty') {
      if (S.pen.turn === 0 && S.pen.phase === 'aim') penaltyUserShoot(a);
      else penaltyDive(a);
    } else {
      userDragAction(a);
    }
  },
  onPass: () => {
    if (S.mode === 'penalty') {
      if (S.pen.turn === 1) penaltyDive(null);
    } else {
      userPass(false);
    }
  },
  onLobPass: () => {
    if (S.mode !== 'penalty') userPass(true);
  },
  onSwitch: () => {
    if (S.mode !== 'penalty') switchActive();
  },
  onPause: () => togglePause(),
});

// ---------------------------------------------------------------------------
// Team setup
// ---------------------------------------------------------------------------
function makeTeam(teamData, index, formationName) {
  const formation = index === 0 ? getFormation(formationName) : mirrorFormation(formationName);
  const players = createTeam(scene, teamData, index, formation);
  players.forEach((p, i) => {
    p.baseX = formation.pos[i][0];
    p.baseZ = formation.pos[i][1];
    p.reset(p.baseX, p.baseZ, index === 0 ? 0 : Math.PI);
  });
  return {
    index,
    data: teamData,
    players,
    formation,
    attackDir: index === 0 ? 1 : -1,
    goalX: index === 0 ? PITCH.HL : -PITCH.HL,
    ownGoalX: index === 0 ? -PITCH.HL : PITCH.HL,
  };
}

function clearTeams() {
  for (const t of S.teams) for (const p of t.players) p.dispose();
  S.teams = [];
  S.active = null;
}

function buildTeams() {
  clearTeams();
  if (S.gameMode === 'attack') {
    // Real 11v11, but the opponent sits deeper and only defends.
    S.teams = [
      makeTeam(S.homeTeam, 0, S.homeTeam.formation),
      makeTeam(S.awayTeam, 1, S.awayTeam.formation),
    ];
    const opp = S.teams[1];
    for (const p of opp.players) {
      if (p.isGK) continue;
      // Compact defensive block in front of their own goal (+X end).
      const depth = p.group === 'DEF' ? 13 : p.group === 'MID' ? 21 : 29;
      p.baseX = PITCH.HL - depth;
      p.baseZ = clamp(p.baseZ, -PITCH.HW + 4, PITCH.HW - 4);
      p.reset(p.baseX, p.baseZ, Math.PI);
    }
  } else {
    S.teams = [
      makeTeam(S.homeTeam, 0, S.homeTeam.formation),
      makeTeam(S.awayTeam, 1, S.awayTeam.formation),
    ];
  }
}

function allPlayers() {
  if (!S.teams.length) return [];
  return S.teams[0].players.concat(S.teams[1].players);
}

function pickOpponent(home) {
  const pool = TEAMS.filter((t) => t.id !== home.id);
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---------------------------------------------------------------------------
// Match lifecycle
// ---------------------------------------------------------------------------
function startMatch(teamId, diffKey, condition, gameMode) {
  audio.init();
  S.homeTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
  S.awayTeam = pickOpponent(S.homeTeam);
  S.diffKey = diffKey || 'normal';
  S.diff = DIFF[S.diffKey] || DIFF.normal;
  S.condition = condition || S.condition || 'day';
  S.gameMode = gameMode || 'attack';
  ai.setDifficulty(S.diff);
  applyCondition(S.condition);

  S.score = [0, 0];
  S.shots = [0, 0];
  S.poss = [0, 0];
  S.time = MATCH.duration;
  S.paused = false;
  S.goalTimer = 0;
  S.outTimer = 0;
  S.outInfo = null;
  S.shake = 0;
  S.switchLock = 0;

  buildTeams();
  possessionRing.visible = false;
  hud.hideMenu();
  hud.hideResult();
  hud.showPause(false);
  hud.showHUD();
  hud.setTeams(S.homeTeam, S.awayTeam);
  hud.setScore(0, 0);
  hud.setTime(S.time);
  hud.setPossession(0.5);
  hud.setPauseLine('Take a breath. The match is waiting.');
  hud.setPenaltyMode(S.gameMode === 'penalty');
  hud.setPenaltyButtons(false);
  hud.setButtonsVisible(S.gameMode === 'quick');

  if (S.gameMode === 'attack') {
    startAttack();
  } else if (S.gameMode === 'penalty') {
    hud.setHint('DRAG TO SHOOT · MOVE THE KEEPER WITH THE BUTTONS');
    startPenalties();
  } else {
    hud.setHint('AUTO RUN · ARROWS / WASD TO RUN · POINT AT A MATE TO PASS');
    kickoff(0);
  }
}

function applyCondition(mode) {
  world.setCondition(mode);
  audio.setRain(mode === 'rain');
}

function kickoff(teamIndex) {
  S.mode = 'kickoff';
  possessionRing.visible = false;
  S.paused = false;
  S.kickoffTeam = teamIndex;
  S.kickoffTimer = 2.6;
  S.kickoffCount = 99;
  S.outInfo = null;
  S.scorer = null;
  hud.showPause(false);
  hud.hideResult();
  hud.hideAim();
  input.setEnabled(false);
  input.moveTarget = null;

  for (const team of S.teams) {
    team.players.forEach((p) => {
      p.reset(p.baseX, p.baseZ, team.index === 0 ? 0 : Math.PI);
      p.setActive(false);
    });
  }

  const team = S.teams[teamIndex];
  const taker = team.players[9] || team.players[10] || team.players[1];
  const tx = teamIndex === 0 ? -1.1 : 1.1;
  taker.reset(tx, 0, teamIndex === 0 ? 0 : Math.PI);
  taker.kickCd = 0;
  taker.tackleCd = 0;

  ball.reset(0, 0);
  ball.attach(taker);
  ball.lastTouch = taker;

  setActive(teamIndex === 0 ? taker : null);
  if (teamIndex !== 0) updateActiveSelection();

  audio.whistle(false);
  hud.countdown(3, 'KICK OFF');
  hud.setScore(S.score[0], S.score[1]);
  hud.setTime(S.time);
}

function returnToMenu() {
  S.mode = 'menu';
  S.paused = false;
  S.goalTimer = 0;
  S.outTimer = 0;
  input.setEnabled(false);
  hud.hideCountdown();
  hud.showPause(false);
  hud.hideResult();
  hud.setPenaltyButtons(false);
  hud.setPenaltyMode(false);
  hud.setButtonsVisible(false);
  hud.showMenu();
  audio.setRain(false);
  clearTeams();
  ball.reset(0, 0);
  ball.live = false;
  hideAimVisuals();
}

function togglePause() {
  if (S.mode === 'menu' || S.mode === 'fulltime') return;
  S.paused = !S.paused;
  hud.showPause(S.paused);
  hud.setButtonsVisible(!S.paused);
  input.setEnabled(!S.paused && (S.mode === 'play' || S.mode === 'penalty'));
  if (S.paused) hud.setPenaltyButtons(false);
  if (S.paused) {
    hud.setPauseLine(S.mode === 'play' ? 'Take a breath. The match is waiting.' : 'Match paused.');
  } else if (S.mode === 'penalty' && S.pen.turn === 1 &&
             (S.pen.phase === 'save' || S.pen.phase === 'shot')) {
    hud.setPenaltyButtons(true);
  }
}

function fullTime() {
  S.mode = 'fulltime';
  possessionRing.visible = false;
  input.setEnabled(false);
  hideAimVisuals();
  hud.hideCountdown();
  hud.setTime(0);
  hud.setButtonsVisible(false);
  audio.whistle(true);
  if (S.active) S.active.setActive(false);

  const h = S.score[0];
  const a = S.score[1];
  const total = S.poss[0] + S.poss[1] || 1;
  const ph = Math.round((S.poss[0] / total) * 100);
  const title = h > a ? 'YOU WIN' : h < a ? 'YOU LOSE' : 'DRAW';
  let line = 'A tight match. Fine margins decide games like this.';
  if (h > a + 1) line = 'Dominant performance. The crowd loved every minute.';
  else if (h > a) line = 'A hard-fought win. That is how you close out a match.';
  else if (h < a - 1) line = 'Tough one. Reset, adjust, and go again.';
  else if (h < a) line = 'So close. One more goal was all it needed.';
  else line = 'Honours even. Neither side could find the winner.';

  S.lastResult = { title, home: h, away: a, ph };
  hud.showResult({
    title, home: h, away: a,
    possHome: ph, possAway: 100 - ph,
    shotsHome: S.shots[0], shotsAway: S.shots[1],
    line,
  });
}

// ---------------------------------------------------------------------------
// Active player
// ---------------------------------------------------------------------------
function setActive(p) {
  if (S.active === p) return;
  if (S.active) S.active.setActive(false);
  S.active = p;
  if (p) p.setActive(true);
}

function updateActiveSelection() {
  if (!S.teams.length) return;
  const home = S.teams[0].players;

  if (ball.owner && ball.owner.teamIndex === 0 && !ball.owner.isGK) {
    if (S.active !== ball.owner) setActive(ball.owner);
    return;
  }

  if (S.switchLock > 0) return;

  let best = null;
  let bd = Infinity;
  for (const p of home) {
    if (p.isGK) continue;
    const d = dist2D(p.pos.x, p.pos.z, ball.pos.x, ball.pos.z);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best) return;

  if (S.active && S.active.teamIndex === 0 && !S.active.isGK) {
    const d = dist2D(S.active.pos.x, S.active.pos.z, ball.pos.x, ball.pos.z);
    if (d < 4.5 && d <= bd + 2.2) return;
  }
  setActive(best);
}

function switchActive() {
  if (!S.teams.length || S.mode !== 'play') return;
  if (ball.owner && ball.owner.teamIndex === 0 && !ball.owner.isGK) return;
  const home = S.teams[0].players.filter((p) => !p.isGK);
  const sorted = home.slice().sort((a, b) =>
    dist2D(a.pos.x, a.pos.z, ball.pos.x, ball.pos.z) -
    dist2D(b.pos.x, b.pos.z, ball.pos.x, ball.pos.z)
  );
  if (!sorted.length) return;
  const cur = sorted.indexOf(S.active);
  const next = sorted[(cur + 1) % sorted.length];
  setActive(next);
  S.switchLock = 1.4;
  input.moveTarget = null;
  audio.ui();
}

// ---------------------------------------------------------------------------
// Automatic active-player movement
// ---------------------------------------------------------------------------
function updateAutoActive(p, dt) {
  if (!p) return;

  // Manual over-ride: arrow keys / WASD run the active player directly.
  // When no key is held, the automatic movement below takes over again.
  if (input.hasKeys()) {
    const dir = input.keyVector();
    if (dir.lengthSq() > 0.001) {
      p.setTarget(p.pos.x + dir.x * 9, p.pos.z + dir.z * 9);
      return;
    }
  }

  const team = S.teams[0];
  const owner = ball.owner;

  if (owner && owner.teamIndex === 0) {
    if (owner === p) {
      // Dribble toward the opposition goal; steer around the nearest defender.
      // While aiming, the carrier slows down (see updatePlay) but keeps moving.
      const goalX = team.goalX;
      let tx = goalX - 9;
      let tz = clamp(p.pos.z * 0.45, -14, 14);
      let nearest = null;
      let nd = 5.5;
      for (const o of S.teams[1].players) {
        if (o.isGK) continue;
        const d = dist2D(p.pos.x, p.pos.z, o.pos.x, o.pos.z);
        if (d < nd) { nd = d; nearest = o; }
      }
      if (nearest) {
        const away = p.pos.z - nearest.pos.z;
        tz += Math.sign(away || (Math.random() - 0.5)) * 7;
      }
      p.setTarget(tx, tz);
    } else {
      // Support a teammate (usually the goalkeeper) who has the ball.
      p.setTarget(ball.pos.x + team.attackDir * 12, clamp(p.pos.z, -18, 18));
    }
    return;
  }

  if (!owner) {
    p.setTarget(ball.pos.x, ball.pos.z);
    return;
  }

  // Opponent has the ball: auto-defend, stay goal-side.
  const gx = team.ownGoalX;
  const dx = gx - owner.pos.x;
  const dz = 0 - owner.pos.z;
  const len = Math.hypot(dx, dz) || 1;
  p.setTarget(owner.pos.x + (dx / len) * 1.4, owner.pos.z + (dz / len) * 1.4);
}

function showFailed() {
  if (!S.userPass.active) return;
  S.userPass.active = false;
  hud.message('FAILED', 'PASS INTERCEPTED', 'fail');
  audio.whistle(false);
}

// ---------------------------------------------------------------------------
// User actions
// ---------------------------------------------------------------------------
function onTap(p) {
  if (S.mode !== 'play' || !S.active) return;
  audio.init();

  if (ball.owner === S.active) {
    // Tap a nearby teammate to pass.
    let mate = null;
    let md = 2.6;
    for (const t of S.teams[0].players) {
      if (t === S.active || t.isGK) continue;
      const d = dist2D(t.pos.x, t.pos.z, p.x, p.z);
      if (d < md) { md = d; mate = t; }
    }
    if (mate) {
      userPassTo(mate);
      return;
    }
  }

  S.active.setTarget(p.x, p.z);
  input.moveTarget = new THREE.Vector3(p.x, 0, p.z);
}


function worldToScreen(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return {
    x: (v.x + 1) * 0.5 * window.innerWidth,
    y: (-v.y + 1) * 0.5 * window.innerHeight,
    z: v.z,
  };
}

function matchAimTarget(screenX, screenY) {
  if (!S.active) return null;
  const goalX = S.teams[0].goalX;
  const hw = PITCH.goalW / 2;
  const gh = PITCH.goalH;

  // 1) Goal frame on screen. If the pointer is in/around the frame, it is a shot.
  const corners = [
    worldToScreen(goalX, 0, -hw), worldToScreen(goalX, gh, -hw),
    worldToScreen(goalX, gh, hw), worldToScreen(goalX, 0, hw),
  ];
  const minX = Math.min(...corners.map((c) => c.x));
  const maxX = Math.max(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  const maxY = Math.max(...corners.map((c) => c.y));
  const margin = 34;
  if (screenX > minX - margin && screenX < maxX + margin &&
      screenY > minY - margin && screenY < maxY + margin) {
    const gp = input.raycastGoal(screenX, screenY, goalX);
    const ty = gp ? clamp(gp.y, 0.12, gh - 0.05) : gh * 0.5;
    const tz = gp ? clamp(gp.z, -3.55, 3.55) : 0;
    return { type: 'goal', x: goalX, y: ty, z: tz };
  }

  // 2) Teammate near the pointer. If the pointer is on a player, it is a pass.
  let bestMate = null;
  let bestScreen = 90;
  for (const mate of S.teams[0].players) {
    if (mate === S.active) continue;
    const sc = worldToScreen(mate.pos.x, 1.0, mate.pos.z);
    const d = Math.hypot(sc.x - screenX, sc.y - screenY);
    if (d < bestScreen) {
      bestScreen = d;
      bestMate = mate;
    }
  }
  if (bestMate) return { type: 'pass', player: bestMate, x: bestMate.pos.x, z: bestMate.pos.z };

  // 3) Teammate in the aim cone, using the ground point under the pointer.
  const ground = input.raycast(screenX, screenY);
  if (ground) {
    const ax = ground.x - ball.pos.x;
    const az = ground.z - ball.pos.z;
    const alen = Math.hypot(ax, az);
    if (alen > 0.2) {
      let coneMate = null;
      let coneScore = Infinity;
      for (const mate of S.teams[0].players) {
        if (mate === S.active) continue;
        const dx = mate.pos.x - ball.pos.x;
        const dz = mate.pos.z - ball.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 3 || d > 50) continue;
        const dot = (dx / d) * (ax / alen) + (dz / d) * (az / alen);
        if (dot < 0.82) continue;
        const score = (1 - dot) * 40 + Math.abs(d - alen) * 0.15;
        if (score < coneScore) {
          coneScore = score;
          coneMate = mate;
        }
      }
      if (coneMate) return { type: 'pass', player: coneMate, x: coneMate.pos.x, z: coneMate.pos.z };
    }
    // 4) Otherwise play a through ball into the open space at the pointer.
    return { type: 'through', x: clamp(ground.x, -PITCH.HL + 2, PITCH.HL - 2),
      z: clamp(ground.z, -PITCH.HW + 2, PITCH.HW - 2) };
  }
  return null;
}

function userDragAction(a) {
  if (S.mode !== 'play' || !S.active || ball.owner !== S.active || S.active.kickCd > 0) return;
  audio.init();
  const target = matchAimTarget(a.screenX, a.screenY);
  if (!target) return;

  const p = S.active;

  if (target.type === 'goal') {
    const dx = target.x - ball.pos.x;
    const dz = target.z - ball.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const speed = 20 + a.power * 11;
    const time = Math.max(0.08, dist / speed);
    let loft = (target.y - ball.pos.y + 0.5 * MATCH.gravity * time * time) / time;
    loft = clamp(loft, 0.2, 8);
    p.faceKick(dx, dz);
    ball.kick(dx, dz, speed, loft, (Math.random() - 0.5) * 0.16, p);
    p.kick(1);
    p.kickCd = 0.65;
    S.shots[0]++;
    S.shake = 0.22;
    S.userPass.active = false;
    audio.kick(a.power);
    hideAimVisuals();
    return;
  }

  let tx;
  let tz;
  let passPlayer = null;
  let flight = 0.6;
  if (target.type === 'pass') {
    passPlayer = target.player;
    // Aim at where the receiver will actually be when the ball arrives.
    const approx = Math.hypot(passPlayer.pos.x - ball.pos.x, passPlayer.pos.z - ball.pos.z);
    flight = clamp(approx / (14 + a.power * 9), 0.3, 1.15);
    tx = passPlayer.pos.x + passPlayer.vel.x * flight;
    tz = passPlayer.pos.z + passPlayer.vel.z * flight;
  } else {
    tx = target.x;
    tz = target.z;
  }

  const dx = tx - ball.pos.x;
  const dz = tz - ball.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.7) return;
  const speed = clamp(dist / flight, 11, 26);
  const time = dist / speed;
  let loft = (0.3 - ball.pos.y + 0.5 * MATCH.gravity * time * time) / time;
  loft = clamp(loft, 0.1, 2.4);

  p.faceKick(dx, dz);
  ball.kick(dx, dz, speed, loft, 0, p);
  ball.passTarget = passPlayer;
  if (passPlayer) passPlayer.setTarget(tx, tz);
  S.userPass = { active: true, time: S.elapsed, target: passPlayer };
  p.kick(0.55);
  p.kickCd = 0.5;
  audio.pass();
  hideAimVisuals();
}

function userShoot(a) {
  if (S.mode !== 'play' || !S.active) return;

  // Defending: a drag is a slide-tackle attempt.
  if (ball.owner !== S.active) {
    if (S.active.tackleCd <= 0 && ball.owner && ball.owner.teamIndex !== 0) {
      const owner = ball.owner;
      const d = dist2D(S.active.pos.x, S.active.pos.z, owner.pos.x, owner.pos.z);
      if (d < 3.2) {
        S.active.slide();
        S.active.tackleCd = 1.0;
        audio.tackle();
        S.shake = Math.max(S.shake, 0.08);
        if (d < 1.5 && Math.random() < 0.55 + S.diff.tackle * 0.15) {
          ball.attach(S.active);
          owner.stumble();
          S.active.tackleCd = 1.2;
          S.shake = Math.max(S.shake, 0.14);
        }
      }
    }
    return;
  }
  if (S.active.kickCd > 0) return;
  audio.init();

  let dx = a.x - ball.pos.x;
  let dz = a.z - ball.pos.z;
  let d = Math.hypot(dx, dz);
  if (d < 0.8) {
    const f = S.active.forward();
    dx = f.x;
    dz = f.z;
    d = 1;
  }

  const power = 16 + a.power * 14;
  const loft = 0.8 + a.power * 2.4;
  S.active.faceKick(dx, dz);
  ball.kick(dx, dz, power, loft, (Math.random() - 0.5) * 0.22, S.active);
  S.active.kick(1);
  S.active.kickCd = 0.65;
  S.shots[0]++;
  S.shake = 0.22;
  audio.kick(a.power);
  hideAimVisuals();
}

// Pointing the cursor at a teammate passes to them — nothing passes on its own.
function hoverPassMate() {
  if (!input.hoverValid || input.aim.active || !S.active) return null;
  let best = null;
  let bestD = 60;
  for (const mate of S.teams[0].players) {
    if (mate === S.active) continue;
    const sc = worldToScreen(mate.pos.x, 1.0, mate.pos.z);
    if (sc.z > 1) continue;
    const d = Math.hypot(sc.x - input.x, sc.y - input.y);
    if (d < bestD) { bestD = d; best = mate; }
  }
  return best;
}

function aimPoint() {
  if (input.aim.active) return input.aim.world.clone();
  if (input.hoverValid) return input.hoverWorld.clone();
  if (S.active) {
    const f = S.active.forward();
    return new THREE.Vector3(S.active.pos.x + f.x * 22, 0, S.active.pos.z + f.z * 22);
  }
  return null;
}

function getPassTarget(point) {
  const p = S.active;
  if (!p || !point) return null;
  const ax = point.x - p.pos.x;
  const az = point.z - p.pos.z;
  const alen = Math.hypot(ax, az);
  if (alen < 0.2) return null;
  const adx = ax / alen;
  const adz = az / alen;

  let best = null;
  let bestScore = Infinity;
  let near = null;
  let nearDist = 5;
  for (const mate of S.teams[0].players) {
    if (mate === p || mate.isGK) continue;
    const dx = mate.pos.x - p.pos.x;
    const dz = mate.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 3 || d > 45) continue;
    const dot = (dx / d) * adx + (dz / d) * adz;
    if (dot < 0.8) continue; // ~37 degree cone
    const pd = dist2D(mate.pos.x, mate.pos.z, point.x, point.z);
    if (pd < nearDist) {
      nearDist = pd;
      near = mate;
    }
    const score = pd + (1 - dot) * 14 + d * 0.03;
    if (score < bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return near || best;
}

function passToward(point, lob) {
  const p = S.active;
  if (!p || !point) return false;
  const target = getPassTarget(point);
  let tx;
  let tz;
  if (target) {
    const lead = 0.26;
    tx = target.pos.x + target.vel.x * lead;
    tz = target.pos.z + target.vel.z * lead;
  } else {
    tx = point.x;
    tz = point.z;
  }
  let dx = tx - p.pos.x;
  let dz = tz - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.8) return false;

  p.faceKick(dx, dz);
  const power = clamp(d * 1.22, 10, 26);
  const loft = lob ? 4.2 : d > 24 ? 1.5 : 0.1;
  ball.kick(dx, dz, power, loft, 0, p);
  ball.passTarget = target;
  if (target) target.setTarget(tx, tz);
  S.userPass = { active: true, time: S.elapsed, target };
  p.kick(lob ? 0.7 : 0.55);
  p.kickCd = 0.5;
  audio.pass();
  return true;
}

function userPass(lob) {
  if (S.mode !== 'play' || !S.active) return;
  if (ball.owner !== S.active) {
    switchActive();
    return;
  }
  audio.init();
  const point = aimPoint();
  if (!point) return;
  passToward(point, lob);
}

function userPassTo(target) {
  if (!target || S.mode !== 'play' || !S.active) return;
  const lead = 0.25;
  const tx = target.pos.x + target.vel.x * lead;
  const tz = target.pos.z + target.vel.z * lead;
  const dx = tx - S.active.pos.x;
  const dz = tz - S.active.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return;
  S.active.faceKick(dx, dz);
  const power = clamp(d * 1.22, 10, 25);
  const loft = d > 22 ? 1.5 : 0.1;
  ball.kick(dx, dz, power, loft, 0, S.active);
  ball.passTarget = target;
  target.setTarget(tx, tz);
  S.userPass = { active: true, time: S.elapsed, target };
  S.active.kick(0.55);
  S.active.kickCd = 0.5;
  audio.pass();
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------
function update(dt) {
  S.elapsed += dt;

  if (S.mode === 'menu') {
    updateCamera(dt);
    return;
  }

  if (S.paused) {
    for (const p of allPlayers()) p.update(dt);
    updateCamera(dt);
    return;
  }

  if (S.mode === 'penalty') {
    updatePenalty(dt);
    return;
  }

  if (S.mode === 'kickoff') {
    updateKickoff(dt);
    return;
  }

  if (S.mode === 'play') {
    updatePlay(dt);
    return;
  }

  if (S.mode === 'goal') {
    updateGoal(dt);
    return;
  }

  if (S.mode === 'out') {
    updateOut(dt);
    return;
  }

  // Full time: gentle idle + camera orbit.
  for (const p of allPlayers()) p.update(dt);
  updateCamera(dt);
}

function updateKickoff(dt) {
  S.kickoffTimer -= dt;
  const n = S.kickoffTimer > 1.75 ? 3 : S.kickoffTimer > 0.95 ? 2 : S.kickoffTimer > 0.45 ? 1 : 0;
  if (n !== S.kickoffCount) {
    S.kickoffCount = n;
    if (n >= 1) {
      hud.countdown(n, n === 1 ? 'FINAL SECOND' : 'GET READY');
      audio.countdown(false);
    } else {
      hud.countdown('GO!', 'PLAY');
      audio.countdown(true);
    }
  }
  if (S.kickoffTimer <= 0) {
    S.mode = 'play';
    hud.hideCountdown();
    input.setEnabled(true);
    hud.setButtonsVisible(true);
    updateActiveSelection();
    return;
  }

  for (const p of allPlayers()) p.update(dt);
  ball.update(dt, allPlayers(), ballEvents);
  updateCamera(dt);
}


// ---------------------------------------------------------------------------
// ATTACK mode: keeper restart, auto-run attack, opponent only defends.
// ---------------------------------------------------------------------------
function startAttack() {
  S.mode = 'play';
  S.gameMode = 'attack';
  S.paused = false;
  S.score = [0, 0];
  S.poss = [0, 0];
  S.shots = [0, 0];
  S.time = MATCH.duration;
  S.attackPending = 0;
  S.attackPendingType = '';
  S.userPass.active = false;
  hud.setScore(0, 0);
  hud.setTime(S.time);
  hud.setPossession(0.5);
  hud.setHint('AUTO RUN · ARROWS / WASD TO RUN · POINT AT A MATE TO PASS');
  hud.setPenaltyMode(false);
  hud.setButtonsVisible(false);
  hud.setPenaltyButtons(false);
  input.setEnabled(true);
  resetAttack('KICK OFF');
}

function resetAttack(label) {
  if (!S.teams.length) return;
  S.mode = 'play';
  S.paused = false;
  S.attackPending = 0;
  S.attackPendingType = '';
  S.userPass.active = false;

  for (const team of S.teams) {
    for (const p of team.players) {
      p.reset(p.baseX, p.baseZ, team.index === 0 ? 0 : Math.PI);
      p.setActive(false);
      p.root.visible = true;
      p.shadow.visible = true;
      p.kickCd = 0;
      p.tackleCd = 0;
      p.kickT = 0;
      p.slideT = 0;
      p.diveT = 0;
      p.trapT = 0;
      p.celebrateT = 0;
      p.stunT = 0;
      p.saveReach = 0.95;
    }
  }

  const gk = S.teams[0].players[0];
  gk.reset(-PITCH.HL + 5.5, 0, 0);
  gk.saveReach = 1.2;
  gk.kickCd = 0.55;
  const oppGk = S.teams[1].players[0];
  oppGk.saveReach = 0.3;

  ball.reset(gk.pos.x + 0.6, 0);
  ball.attach(gk);
  ball.lastTouch = gk;
  ball.passTarget = null;
  ball.live = true;
  ball.ignore = null;
  ball.ignoreT = 0;

  setActive(null);
  input.setEnabled(true);
  input.moveTarget = null;
  hud.setScore(S.score[0], 0);
  hud.setTime(S.time);
  hud.setHint('AUTO RUN · ARROWS / WASD TO RUN · POINT AT A MATE TO PASS');
  hideAimVisuals();
  if (label) hud.message(label, 'KEEPER STARTS THE ATTACK', '');
}

function attackGoal(teamIndex) {
  if (S.mode !== 'play' || S.gameMode !== 'attack' || S.attackPending > 0) return;
  if (teamIndex !== 0) {
    attackFailed('OWN GOAL');
    return;
  }
  S.score[0]++;
  hud.setScore(S.score[0], 0);
  hud.message('GOAL!', 'GREAT FINISH', 'goal');
  audio.goal();
  S.attackPending = 1.6;
  S.attackPendingType = 'goal';
  S.userPass.active = false;
  input.setEnabled(false);
  hideAimVisuals();
}

function attackFailed(reason) {
  if (S.mode !== 'play' || S.gameMode !== 'attack' || S.attackPending > 0) return;
  hud.message('FAILED', reason || 'OPPONENT TOUCH', 'fail');
  audio.whistle(false);
  S.attackPending = 1.15;
  S.attackPendingType = 'fail';
  S.userPass.active = false;
  input.setEnabled(false);
  hideAimVisuals();
}

function attackOut() {
  if (S.mode !== 'play' || S.gameMode !== 'attack' || S.attackPending > 0) return;
  hud.message('MISSED', 'BALL OUT', '');
  audio.whistle(false);
  S.attackPending = 1.15;
  S.attackPendingType = 'fail';
  S.userPass.active = false;
  input.setEnabled(false);
  hideAimVisuals();
}

function updatePlay(dt) {
  S.time -= dt;
  S.switchLock = Math.max(0, S.switchLock - dt);
  if (S.time <= 0) {
    S.time = 0;
    fullTime();
    return;
  }

  if (S.gameMode === 'attack' && S.attackPending > 0) {
    S.attackPending -= dt;
    for (const pl of allPlayers()) pl.update(dt);
    ball.updateVisual();
    updateCamera(dt);
    if (S.attackPending <= 0) {
      const wasGoal = S.attackPendingType === 'goal';
      S.attackPending = 0;
      S.attackPendingType = '';
      resetAttack(wasGoal ? 'GOAL' : 'KEEPER RESTART');
    }
    return;
  }

  updateActiveSelection();

  if (S.aimLockT > 0) {
    S.aimLockT = Math.max(0, S.aimLockT - dt);
    if (S.aimLockT === 0) S.aimLock = false;
  }

  const ctx = {
    ball,
    teams: S.teams,
    active: S.active,
    time: S.elapsed,
    diff: S.diff,
    aimLock: S.aimLock,
    attack: S.gameMode === 'attack',
    cb: {
      onPass: () => audio.pass(),
      onShoot: (p, team) => {
        S.shots[team.index]++;
        if (team.index === 0) S.shake = Math.max(S.shake, 0.12);
      },
      onTackle: () => { audio.tackle(); S.shake = Math.max(S.shake, 0.12); },
      onSave: () => {},
    },
  };

  ai.update(dt, ctx);

  // Automatic active-player movement. The user only drags to pass/shoot.
  const p = S.active;
  if (p) {
    updateAutoActive(p, dt);
    p.move(dt, input.aim.active ? 0.35 : 1);
  }

  for (const team of S.teams) {
    for (const pl of team.players) {
      if (pl === S.active) continue;
      const scale = team.index === 1
        ? S.diff.speed * (S.gameMode === 'attack' ? 0.52 : 1)
        : 1.0;
      pl.move(dt, scale);
    }
  }

  separatePlayers();

  // Pass only when the player points at a teammate (short dwell to avoid
  // accidental passes while moving the cursor).
  if (p && ball.owner === p && p.kickCd <= 0) {
    const mate = hoverPassMate();
    if (mate && mate === S.hoverMate) {
      S.hoverPassT += dt;
      if (S.hoverPassT >= 0.3) {
        S.hoverMate = null;
        S.hoverPassT = 0;
        userPassTo(mate);
      }
    } else {
      S.hoverMate = mate;
      S.hoverPassT = 0;
    }
  } else {
    S.hoverMate = null;
    S.hoverPassT = 0;
  }

  ball.update(dt, allPlayers(), ballEvents);
  updatePossession();

  // ATTACK mode: any opponent touch ends the attack immediately.
  if (S.gameMode === 'attack' && S.attackPending === 0) {
    if (ball.owner && ball.owner.teamIndex === 1) {
      attackFailed('INTERCEPTED');
      return;
    }
    if (ball.lastTouch && ball.lastTouch.teamIndex === 1 && ball.live) {
      attackFailed('OPPONENT TOUCH');
      return;
    }
  }

  // Real pass-interception detection. FAILED only fires when an opponent
  // actually touches or wins the ball after one of our passes.
  if (S.userPass.active) {
    if (ball.owner && ball.owner.teamIndex === 0) {
      S.userPass.active = false;
    } else if (ball.owner && ball.owner.teamIndex === 1) {
      showFailed();
    } else if (ball.lastTouch && ball.lastTouch.teamIndex === 1) {
      showFailed();
    } else if (S.elapsed - S.userPass.time > 2.5) {
      S.userPass.active = false;
    }
  }

  if (ball.owner) {
    possessionRing.visible = true;
    possessionRing.position.set(ball.owner.pos.x, 0.035, ball.owner.pos.z);
    possessionRing.material.color.setHex(ball.owner.teamIndex === 0 ? 0x7fe7ff : 0xff6b6b);
  } else {
    possessionRing.visible = false;
  }

  if (ball.owner) S.poss[ball.owner.teamIndex] += dt;
  const total = S.poss[0] + S.poss[1];
  if (total > 0.2) hud.setPossession(S.poss[0] / total);

  for (const pl of allPlayers()) {
    const d = pl.pos.distanceTo(camera.position);
    pl.setDetail(pl === S.active || d < 38);
    pl.update(dt);
  }

  hud.setTime(S.time);
  hud.setScore(S.score[0], S.score[1]);
  updateAim();
  updateCamera(dt);

  S.shake *= Math.exp(-5.5 * dt);
  if (S.shake < 0.002) S.shake = 0;
}

function updateGoal(dt) {
  S.goalTimer -= dt;
  const slow = S.goalTimer > 1.7 ? 0.38 : 1;
  const sdt = dt * slow;

  for (const p of allPlayers()) {
    p.update(sdt);
  }
  ball.updateVisual();
  updateCamera(dt);

  if (S.goalTimer <= 0) {
    S.goalTimer = 0;
    kickoff(1 - S.lastGoalTeam);
  }
}

function updateOut(dt) {
  S.outTimer -= dt;
  for (const p of allPlayers()) p.update(dt);
  ball.update(dt, allPlayers(), ballEvents);
  updateCamera(dt);

  if (S.outTimer <= 0) {
    S.mode = 'play';
    S.outInfo = null;
    input.setEnabled(true);
    hud.setButtonsVisible(true);
    updateActiveSelection();
  }
}


// ---------------------------------------------------------------------------
// Penalty shootout
// ---------------------------------------------------------------------------
function startPenalties() {
  S.mode = 'penalty';
  hud.setHint('DRAG TO SHOOT · MOVE THE KEEPER WITH THE BUTTONS');
  S.paused = false;
  S.pen.round = 1;
  S.pen.turn = 0;
  S.pen.kicks = [0, 0];
  S.pen.score = [0, 0];
  S.pen.saves = [0, 0];
  S.pen.phase = 'setup';
  S.pen.timer = 0;
  S.pen.shotTimer = 0;
  S.pen.aiTimer = 0;
  S.pen.taker = null;
  S.pen.keeper = null;
  S.pen.gkDir = 0;
  S.score = [0, 0];
  hud.setScore(0, 0);
  hud.setPenaltyMode(true);
  hud.setButtonsVisible(false);
  hud.setPenaltyButtons(false);
  hud.setTimerText('ROUND 1/5');
  hud.setPauseLine('Five penalties each. No extra time.');
  setupPenaltyKick();
}

function setupPenaltyKick() {
  if (!S.teams.length) return;
  S.mode = 'penalty';
  S.paused = false;
  const turn = S.pen.turn;
  S.pen.phase = turn === 0 ? 'aim' : 'save';
  S.pen.aiTimer = turn === 1 ? 1.8 : 0;
  S.pen.shotTimer = 0;
  S.pen.timer = 0;
  S.pen.gkDir = 0;
  S.pen.taker = null;
  S.pen.keeper = null;

  for (const team of S.teams) {
    for (const p of team.players) {
      p.root.visible = false;
      p.shadow.visible = false;
      p.setActive(false);
      p.indicator.visible = false;
      p.marker.visible = false;
      p.saveReach = 0.95;
      p.showMarker = false;
      p.celebrateT = 0;
      p.stunT = 0;
      p.slideT = 0;
      p.diveT = 0;
      p.kickT = 0;
      p.trapT = 0;
    }
  }

  const takerTeam = turn === 0 ? 0 : 1;
  const keeperTeam = turn === 0 ? 1 : 0;
  const taker = S.teams[takerTeam].players[9] || S.teams[takerTeam].players[10];
  const keeper = S.teams[keeperTeam].players[0];

  taker.reset(40.2, 0, 0);
  keeper.reset(51.7, 0, Math.PI);
  taker.root.visible = true;
  taker.shadow.visible = true;
  keeper.root.visible = true;
  keeper.shadow.visible = true;
  keeper.saveReach = 1.35;
  keeper.kickCd = 0;
  keeper.tackleCd = 0;
  taker.kickCd = 0;

  S.pen.taker = taker;
  S.pen.keeper = keeper;

  ball.reset(41.5, 0);
  ball.owner = null;
  ball.live = true;
  ball.ignore = null;
  ball.ignoreT = 0;

  setActive(turn === 0 ? taker : keeper);
  input.setEnabled(true);
  input.moveTarget = null;
  hud.setScore(S.pen.score[0], S.pen.score[1]);
  hud.setTimerText('ROUND ' + S.pen.round + '/5');
  hud.setPenaltyMode(true);
  hud.setButtonsVisible(false);
  hud.setPenaltyButtons(turn === 1);
  hideAimVisuals();
  hud.message(
    turn === 0 ? 'YOUR PENALTY' : 'AI PENALTY',
    turn === 0 ? 'AIM AND SHOOT' : 'MOVE THE KEEPER - DIVE',
    ''
  );
  audio.whistle(false);
}

function updatePenalty(dt) {
  const pen = S.pen;
  if (!pen.taker || !pen.keeper) return;

  if (pen.phase === 'save' || pen.phase === 'shot') {
    if (pen.turn === 1) updateUserKeeper();
  }

  if (pen.phase === 'save') {
    pen.aiTimer -= dt;
    if (pen.aiTimer <= 0) aiPenaltyShot();
  }

  if (pen.phase === 'shot') {
    pen.shotTimer -= dt;
    if (pen.shotTimer <= 0) penaltyMiss();
  }

  if (pen.phase === 'result') {
    pen.timer -= dt;
    if (pen.timer <= 0) nextPenaltyKick();
  }

  pen.taker.update(dt);
  pen.keeper.move(dt, 1);
  pen.keeper.update(dt);
  ball.update(dt, [pen.taker, pen.keeper], ballEvents);
  updateCamera(dt);
  updateAim();
}

function updateUserKeeper() {
  const pen = S.pen;
  if (pen.turn !== 1 || !pen.keeper) return;
  const k = pen.keeper;
  const left = input.keys.has('KeyA') || input.keys.has('ArrowLeft');
  const right = input.keys.has('KeyD') || input.keys.has('ArrowRight');
  if (left) {
    pen.gkDir = -1;
    k.setTarget(51.7, clamp(k.pos.z - 3, -3.2, 3.2));
  } else if (right) {
    pen.gkDir = 1;
    k.setTarget(51.7, clamp(k.pos.z + 3, -3.2, 3.2));
  }
}

function penaltyGkMove(dir) {
  const pen = S.pen;
  if (S.mode !== 'penalty' || !pen.keeper) return;
  if (pen.turn !== 1 || (pen.phase !== 'save' && pen.phase !== 'shot')) return;
  pen.gkDir = dir;
  pen.keeper.setTarget(51.7, clamp(pen.keeper.pos.z + dir * 2.6, -3.2, 3.2));
}

function penaltyDive(a) {
  const pen = S.pen;
  if (S.mode !== 'penalty' || !pen.keeper) return;
  if (pen.turn !== 1 || (pen.phase !== 'save' && pen.phase !== 'shot')) return;
  const k = pen.keeper;
  let dir = 0;
  if (a && Number.isFinite(a.z)) dir = Math.sign(a.z - k.pos.z) || 0;
  if (!dir) dir = pen.gkDir || (Math.random() < 0.5 ? -1 : 1);
  pen.gkDir = dir;
  k.dive(dir);
  k.saveReach = 1.35;
  audio.save();
}

function penaltyTap(p) {
  const pen = S.pen;
  if (S.mode !== 'penalty' || !pen.keeper) return;
  if (pen.turn !== 1 || (pen.phase !== 'save' && pen.phase !== 'shot')) return;
  const dz = clamp(p.z - pen.keeper.pos.z, -3, 3);
  if (Math.abs(dz) > 0.4) {
    pen.gkDir = Math.sign(dz);
    pen.keeper.setTarget(51.7, clamp(pen.keeper.pos.z + pen.gkDir * 2.5, -3.2, 3.2));
  }
}

function penaltyUserShoot(a) {
  const pen = S.pen;
  if (S.mode !== 'penalty' || pen.turn !== 0 || pen.phase !== 'aim' || !pen.taker) return;
  const t = pen.taker;
  const gp = (a.screenX != null)
    ? input.raycastGoal(a.screenX, a.screenY, PITCH.HL)
    : null;
  const tz = gp ? clamp(gp.z, -3.5, 3.5) : clamp(a.z, -3.5, 3.5);
  const ty = gp ? clamp(gp.y, 0.12, 2.35) : 0.6;
  const dx = PITCH.HL - ball.pos.x;
  const dz = tz - ball.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const speed = 27 + a.power * 6;
  const time = Math.max(0.08, dist / speed);
  let loft = (ty - ball.pos.y + 0.5 * MATCH.gravity * time * time) / time;
  loft = clamp(loft, 0.2, 8);
  t.faceKick(dx, dz);
  ball.kick(dx, dz, speed, loft, (Math.random() - 0.5) * 0.12, t);
  t.kick(1);
  pen.phase = 'shot';
  pen.shotTimer = 3.2;
  input.setEnabled(false);
  hud.setPenaltyButtons(false);
  hideAimVisuals();
  penaltyKeeperDive(pen.keeper, ball, S.diff);
}

function penaltyKeeperDive(keeper, shotBall, diff) {
  if (!keeper || shotBall.vel.x <= 0.1) return;
  const t = (PITCH.HL - shotBall.pos.x) / shotBall.vel.x;
  const zPred = t > 0 ? shotBall.pos.z + shotBall.vel.z * t : 0;
  const correct = Math.random() < (0.42 + diff.keeper * 0.48);
  const dir = correct
    ? (Math.sign(zPred) || (Math.random() < 0.5 ? -1 : 1))
    : (Math.random() < 0.5 ? -1 : 1);
  keeper.dive(dir);
  keeper.saveReach = 1.35;
  keeper.setTarget(51.7, clamp(zPred, -3.2, 3.2));
}

function aiPenaltyShot() {
  const pen = S.pen;
  if (S.mode !== 'penalty' || pen.turn !== 1 || pen.phase !== 'save') return;
  const t = pen.taker;
  const k = pen.keeper;
  let aimZ = rand(-3.1, 3.1);
  if (S.diffKey === 'hard' && Math.abs(aimZ - k.pos.z) < 1.2) {
    aimZ = k.pos.z > 0 ? -3.0 : 3.0;
  }
  const dx = PITCH.HL - ball.pos.x;
  const dz = aimZ - ball.pos.z;
  t.faceKick(dx, dz);
  const power = 26 + Math.random() * 6;
  const loft = 1.0 + Math.random() * 1.2;
  ball.kick(dx, dz, power, loft, (Math.random() - 0.5) * 0.15, t);
  t.kick(1);
  pen.phase = 'shot';
  pen.shotTimer = 3.2;
  pen.aiTimer = 0;
  hud.setPenaltyButtons(true);
}

function penaltyGoal() {
  const pen = S.pen;
  if (S.mode !== 'penalty' || pen.phase !== 'shot') return;
  pen.score[pen.turn]++;
  pen.kicks[pen.turn]++;
  pen.phase = 'result';
  pen.timer = 2.0;
  hud.setScore(pen.score[0], pen.score[1]);
  hud.message('GOAL!', pen.turn === 0 ? 'YOU SCORE' : 'AI SCORES', 'goal');
  audio.goal();
  input.setEnabled(false);
  hud.setPenaltyButtons(false);
  hideAimVisuals();
  if (pen.taker) pen.taker.celebrate();
}

function penaltySave() {
  const pen = S.pen;
  if (S.mode !== 'penalty' || pen.phase !== 'shot') return;
  pen.kicks[pen.turn]++;
  pen.saves[1 - pen.turn]++;
  pen.phase = 'result';
  pen.timer = 2.0;
  hud.message('SAVED!', pen.turn === 0 ? 'AI KEEPER SAVES' : 'YOU SAVE', '');
  audio.save();
  input.setEnabled(false);
  hud.setPenaltyButtons(false);
  hideAimVisuals();
}

function penaltyMiss() {
  const pen = S.pen;
  if (S.mode !== 'penalty' || pen.phase !== 'shot') return;
  pen.kicks[pen.turn]++;
  pen.phase = 'result';
  pen.timer = 2.0;
  hud.message('MISSED!', pen.turn === 0 ? 'WIDE' : 'AI MISSES', '');
  audio.whistle(false);
  input.setEnabled(false);
  hud.setPenaltyButtons(false);
  hideAimVisuals();
}

function nextPenaltyKick() {
  const pen = S.pen;
  if (pen.kicks[0] >= 5 && pen.kicks[1] >= 5) {
    endPenaltyShootout();
    return;
  }
  pen.turn = 1 - pen.turn;
  const minK = Math.min(pen.kicks[0], pen.kicks[1]);
  pen.round = clamp(minK + 1, 1, 5);
  if (pen.kicks[0] >= 5 || pen.kicks[1] >= 5) pen.round = 5;
  setupPenaltyKick();
}

function endPenaltyShootout() {
  S.mode = 'fulltime';
  input.setEnabled(false);
  hud.setPenaltyButtons(false);
  hud.setButtonsVisible(false);
  hideAimVisuals();
  audio.whistle(true);
  const h = S.pen.score[0];
  const a = S.pen.score[1];
  const title = h > a ? 'YOU WIN' : h < a ? 'YOU LOSE' : 'DRAW';
  let line = 'Five penalties each. Fine margins.';
  if (h > a + 1) line = 'Clinical from the spot. The keeper had no answer.';
  else if (h > a) line = 'A shootout win. Nerves of steel.';
  else if (h < a - 1) line = 'The shootout got away. Reset and go again.';
  else if (h < a) line = 'One kick short in the shootout.';
  else line = 'Five each and still level. A draw.';
  hud.setTimerText('FULL TIME');
  hud.showResult({
    title, home: h, away: a,
    labelA: 'PENALTIES', valueA: h + '/5 · ' + a + '/5',
    labelB: 'SAVES', valueB: S.pen.saves[0] + ' · ' + S.pen.saves[1],
    line,
  });
}

function separatePlayers() {
  const all = allPlayers();
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const min = 0.72;
      if (d > 0.0001 && d < min) {
        const push = (min - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
      }
    }
  }
}

function updatePossession() {
  if (ball.owner || ball.pos.y > 1.75) return;
  const sp = ball.speed();
  let best = null;
  let bd = Infinity;

  for (const team of S.teams) {
    for (const p of team.players) {
      const d = dist2D(p.pos.x, p.pos.z, ball.pos.x, ball.pos.z);
      const reach = p.isGK ? 1.45 : 1.05;
      if (d < reach && d < bd) {
        if (p.isGK) {
          if (sp < 14) { bd = d; best = p; }
        } else if (sp < 9.5 || (ball.passTarget === p && sp < 24)) {
          bd = d;
          best = p;
        }
      }
    }
  }
  if (best) {
    if (sp > 4.5) best.trap();
    ball.attach(best);
  }
}

const ballEvents = {
  onGoal: (teamIndex) => {
    if (S.gameMode === 'attack' && S.mode === 'play') attackGoal(teamIndex);
    else if (S.mode === 'penalty') penaltyGoal();
    else onGoal(teamIndex);
  },
  onOut: (type, pos, lastTouch) => {
    if (S.gameMode === 'attack' && S.mode === 'play') attackOut();
    else if (S.mode === 'penalty') penaltyMiss();
    else onOut(type, pos, lastTouch);
  },
  onSave: () => {
    if (S.gameMode === 'attack' && S.mode === 'play') {
      attackFailed('KEEPER SAVE');
      return;
    }
    if (S.mode === 'penalty') {
      penaltySave();
      return;
    }
    audio.save();
    S.shake = Math.max(S.shake, 0.12);
  },
  onPost: () => {
    audio.post();
    S.shake = Math.max(S.shake, 0.2);
  },
};

function onGoal(teamIndex) {
  if (S.mode !== 'play') return;
  possessionRing.visible = false;
  S.lastGoalTeam = teamIndex;
  S.score[teamIndex]++;
  S.mode = 'goal';
  S.goalTimer = MATCH.goalPause;
  S.shake = 0.55;
  ball.live = false;
  ball.owner = null;
  ball.vel.set(0, 0, 0);

  const team = S.teams[teamIndex];
  let scorer = null;
  let sd = Infinity;
  for (const p of team.players) {
    if (p.isGK) continue;
    const d = dist2D(p.pos.x, p.pos.z, ball.pos.x, ball.pos.z);
    if (d < sd) { sd = d; scorer = p; }
  }
  if (scorer) scorer.celebrate();
  S.scorer = scorer;

  hud.setScore(S.score[0], S.score[1]);
  hud.message('GOAL!', `${team.data.name} SCORE`, 'goal');
  audio.goal();
  audio.crowdUp(0.2);
  input.setEnabled(false);
  hud.setButtonsVisible(false);
  hideAimVisuals();
}

function onOut(type, pos, lastTouch) {
  if (S.mode !== 'play') return;
  possessionRing.visible = false;
  S.mode = 'out';
  S.outTimer = MATCH.outPause;
  ball.live = false;
  input.setEnabled(false);
  hud.setButtonsVisible(false);
  hideAimVisuals();

  const touchTeam = lastTouch ? lastTouch.teamIndex : 0;
  let awarded;
  let label;
  let bx;
  let bz;

  if (type === 'sideline') {
    awarded = 1 - touchTeam;
    label = 'THROW-IN';
    bx = clamp(pos.x, -PITCH.HL + 2, PITCH.HL - 2);
    bz = (pos.z > 0 ? 1 : -1) * (PITCH.HW - 0.7);
  } else {
    const homeGoalSide = pos.x < 0; // ball went out at the home end
    const attackingTeam = homeGoalSide ? 1 : 0; // team attacking that goal
    if (touchTeam === attackingTeam) {
      awarded = 1 - attackingTeam;
      label = 'GOAL KICK';
      bx = homeGoalSide ? -PITCH.HL + 5.5 : PITCH.HL - 5.5;
      bz = 0;
    } else {
      awarded = attackingTeam;
      label = 'CORNER';
      bx = homeGoalSide ? -PITCH.HL + 0.9 : PITCH.HL - 0.9;
      bz = (pos.z > 0 ? 1 : -1) * (PITCH.HW - 0.9);
    }
  }

  const team = S.teams[awarded];
  let taker = null;
  let td = Infinity;
  for (const p of team.players) {
    if (label === 'GOAL KICK' && !p.isGK) continue;
    if (label !== 'GOAL KICK' && p.isGK) continue;
    const d = dist2D(p.pos.x, p.pos.z, bx, bz);
    if (d < td) { td = d; taker = p; }
  }
  if (!taker) taker = team.players[0];

  taker.reset(bx, bz, awarded === 0 ? 0 : Math.PI);
  taker.kickCd = 0;
  taker.tackleCd = 0;
  ball.reset(bx, bz);
  ball.attach(taker);
  ball.lastTouch = taker;

  if (awarded === 0) {
    setActive(taker);
    input.moveTarget = null;
  } else {
    updateActiveSelection();
  }

  hud.message(label, team.data.name, '');
  audio.whistle(false);
}

// ---------------------------------------------------------------------------
// Aim + camera
// ---------------------------------------------------------------------------
function hideAimVisuals() {
  aimArrow.visible = false;
  aimRing.visible = false;
  passArrow.visible = false;
  passRing.visible = false;
  penaltyTarget.visible = false;
  hud.hideAim();
}

function updateAim() {
  const penaltyAim = S.mode === 'penalty' && S.pen.turn === 0 && S.pen.phase === 'aim';
  const canKick = (S.mode === 'play' && S.active && ball.owner === S.active) || penaltyAim;
  const shot = canKick && input.aim.active;
  const pass = S.mode === 'play' && canKick && !input.aim.active && input.hoverValid;

  aimArrow.visible = shot;
  aimRing.visible = shot && !penaltyAim;
  passArrow.visible = pass;
  passRing.visible = pass;
  penaltyTarget.visible = false;

  if (shot) {
    if (penaltyAim) {
      const gp = input.raycastGoal(input.aim.x, input.aim.y, PITCH.HL);
      if (gp) {
        const tz = clamp(gp.z, -3.5, 3.5);
        const ty = clamp(gp.y, 0.12, 2.35);
        const dx = PITCH.HL - ball.pos.x;
        const dy = ty - ball.pos.y;
        const dz = tz - ball.pos.z;
        const dist = Math.hypot(dx, dy, dz) || 1;
        const dir = new THREE.Vector3(dx, dy, dz).normalize();
        aimArrow.position.set(ball.pos.x, ball.pos.y + 0.05, ball.pos.z);
        aimArrow.setDirection(dir);
        aimArrow.setLength(Math.min(18, dist), 1.0, 0.5);
        penaltyTarget.position.set(PITCH.HL + 0.06, ty, tz);
        penaltyTarget.visible = true;
        hud.showAim(input.aim.power);
        return;
      }
    }
    if (S.mode === 'play') {
      const t = matchAimTarget(input.aim.x, input.aim.y);
      if (t) {
        if (t.type === 'goal') {
          const dx = t.x - ball.pos.x;
          const dy = t.y - ball.pos.y;
          const dz = t.z - ball.pos.z;
          const dist = Math.hypot(dx, dy, dz) || 1;
          const dir = new THREE.Vector3(dx, dy, dz).normalize();
          aimArrow.position.set(ball.pos.x, ball.pos.y + 0.05, ball.pos.z);
          aimArrow.setDirection(dir);
          aimArrow.setLength(Math.min(30, dist), 1.0, 0.5);
          aimRing.visible = false;
          penaltyTarget.visible = true;
          penaltyTarget.position.set(t.x + 0.06, t.y, t.z);
          passArrow.visible = false;
          passRing.visible = false;
          hud.showAim(input.aim.power);
          return;
        }
        const tx = t.type === 'pass'
          ? t.player.pos.x + t.player.vel.x * 0.28
          : t.x;
        const tz = t.type === 'pass'
          ? t.player.pos.z + t.player.vel.z * 0.28
          : t.z;
        const dx = tx - ball.pos.x;
        const dz = tz - ball.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.15) {
          const dir = new THREE.Vector3(dx, 0, dz).normalize();
          passArrow.visible = true;
          passArrow.position.set(ball.pos.x, 0.13, ball.pos.z);
          passArrow.setDirection(dir);
          passArrow.setLength(Math.min(32, Math.max(3, dist)), 0.9, 0.45);
          passRing.visible = true;
          passRing.position.set(tx, 0.05, tz);
          aimArrow.visible = false;
          aimRing.visible = false;
          penaltyTarget.visible = false;
          hud.showAim(input.aim.power);
          return;
        }
      }
    }
    let dx = input.aim.world.x - ball.pos.x;
    let dz = input.aim.world.z - ball.pos.z;
    if (Math.hypot(dx, dz) < 0.1) { dx = 1; dz = 0; }
    const dir = new THREE.Vector3(dx, 0, dz).normalize();
    const len = 4 + input.aim.power * 12;
    aimArrow.position.set(ball.pos.x, 0.15, ball.pos.z);
    aimArrow.setDirection(dir);
    aimArrow.setLength(len, 1.1, 0.55);
    aimRing.position.set(ball.pos.x + dir.x * len, 0.06, ball.pos.z + dir.z * len);
    hud.showAim(input.aim.power);
    return;
  }

  hud.hideAim();
  if (!pass) return;

  const point = input.hoverWorld;
  const target = getPassTarget(point);
  let tx = point.x;
  let tz = point.z;
  if (target) {
    tx = target.pos.x + target.vel.x * 0.26;
    tz = target.pos.z + target.vel.z * 0.26;
  }
  let dx = tx - ball.pos.x;
  let dz = tz - ball.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.15) return;
  const dir = new THREE.Vector3(dx, 0, dz).normalize();
  const len = Math.min(28, Math.max(3, dist));
  passArrow.position.set(ball.pos.x, 0.13, ball.pos.z);
  passArrow.setDirection(dir);
  passArrow.setLength(len, 0.9, 0.45);
  passRing.position.set(tx, 0.05, tz);
}

function updateCamera(dt) {
  if (window.__footballFreezeCam) return;

  if (S.mode === 'penalty') {
    const turn = S.pen.turn;
    const pos = turn === 0
      ? new THREE.Vector3(35.6, 2.9, 0.6)
      : new THREE.Vector3(51.5, 4.8, 10.5);
    const look = turn === 0
      ? new THREE.Vector3(49.5, 1.1, 0)
      : new THREE.Vector3(46.0, 1.0, 0);
    const k = 1 - Math.exp(-3.5 * dt);
    camera.position.lerp(pos, k);
    camLook.lerp(look, k);
    camera.lookAt(camLook);
    return;
  }

  const t = 1 - Math.exp(-3.3 * dt);

  if (S.mode === 'menu' || S.mode === 'fulltime') {
    orbit += dt * 0.07;
    const r = S.mode === 'menu' ? 82 : 70;
    const h = S.mode === 'menu' ? 34 : 28;
    camera.position.lerp(new THREE.Vector3(Math.cos(orbit) * r, h, Math.sin(orbit) * r), t * 0.8);
    camLook.lerp(new THREE.Vector3(0, 0, 0), t);
    camera.lookAt(camLook);
    return;
  }

  if (S.mode === 'goal') {
    const b = ball.pos;
    const side = Math.sign(b.x) || 1;
    const focus = b.clone();
    if (S.scorer) focus.lerp(S.scorer.pos, 0.3);
    camera.position.lerp(new THREE.Vector3(focus.x - side * 9.5, 5.2, focus.z + 5.5), 1 - Math.exp(-2.2 * dt));
    camLook.lerp(new THREE.Vector3(focus.x * 0.35 + side * PITCH.HL * 0.65, 1.3, focus.z * 0.7), 1 - Math.exp(-3 * dt));
    camera.lookAt(camLook);
    return;
  }

  const b = ball.pos;
  const focus = new THREE.Vector3(b.x, 0, b.z);
  if (S.active) {
    focus.lerp(new THREE.Vector3(S.active.pos.x, 0, S.active.pos.z), 0.22);
  }
  // Close elevated third-person view: behind the play, a few metres up, so
  // the pitch reads clearly but the players still fill the frame.
  const near = clamp((focus.x + PITCH.HL) / PITCH.L, 0, 1);
  const defensive = clamp((-focus.x - 18) / 32, 0, 1);
  const dist = lerp(14, 12, near);
  // Keep the low camera on the pitch: at our own end it stops just inside the
  // goal line instead of passing through the net and the stand.
  const idealX = focus.x - dist;
  const camX = clamp(idealX, -PITCH.HL + 0.6, PITCH.HL - 0.6);
  const squeeze = Math.abs(camX - idealX);
  const height = lerp(7.0, 6.2, near) + defensive * 0.6;
  const target = new THREE.Vector3(
    camX,
    height + Math.abs(focus.z) * 0.02,
    focus.z * 0.3 + 1.4
  );
  camera.position.lerp(target, t);
  // When squeezed close behind the ball, swing the aim onto the ball so it
  // stays in frame instead of slipping out of the bottom of the picture.
  const pull = clamp(squeeze / 5, 0, 1);
  camLook.lerp(new THREE.Vector3(
    focus.x + 12 - pull * 12,
    1.45 - pull * 1.1,
    focus.z * 0.85
  ), t);
  camera.lookAt(camLook);

  if (S.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * S.shake;
    camera.position.y += (Math.random() - 0.5) * S.shake * 0.6;
  }
}

// ---------------------------------------------------------------------------
// Resize + loop
// ---------------------------------------------------------------------------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 68 : 55;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.mode === 'play' && !S.paused) togglePause();
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(dt);
  world.updateRain(dt, camera);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resize();
hud.showMenu();
input.setEnabled(false);
requestAnimationFrame(frame);

// Debug hook for automated screenshots / tuning.
window.__football = {
  get state() { return S; },
  get ball() { return ball; },
  get teams() { return S.teams; },
  get renderer() { return renderer; },
  get THREE() { return THREE; },
  matchAimTarget,
  get camera() { return camera; },
  get world() { return world; },
  get input() { return input; },
  get scene() { return scene; },
  startMatch,
  kickoff,
  userShoot,
  userPass,
  switchActive,
  fullTime,
  setTime: (sec) => { S.time = sec; hud.setTime(sec); },
  setScore: (h, a) => { S.score = [h, a]; hud.setScore(h, a); },
  setCondition: (mode) => { S.condition = mode; applyCondition(mode); },
  startPenalties,
};
