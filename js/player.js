import * as THREE from '../vendor/three.module.js';
import { PITCH, MATCH, clamp, angleLerp } from './config.js?v=40';
import { whenCharacterReady, cloneCharacter } from './characters.js?v=40';

// Foot contact in the authored Kick clip (frame 5 at 24 fps).
const KICK_IMPACT_SECONDS = 5 / 24;

// ---------------------------------------------------------------------------
// Procedural footballer rig.
// Local +X is forward. Left/right is Z. Legs and arms swing in the XY plane
// (rotation around Z), which is the correct anatomical axis for this rig.
// ---------------------------------------------------------------------------

const GEO = new Map();
function g(key, make) {
  if (!GEO.has(key)) GEO.set(key, make());
  return GEO.get(key);
}

const MAT = new Map();
function m(color, rough = 0.85, metal = 0) {
  const key = `${color}|${rough}|${metal}`;
  if (!MAT.has(key)) {
    MAT.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  }
  return MAT.get(key);
}

const TEX = new Map();
const css = (hex) => '#' + (hex >>> 0).toString(16).padStart(6, '0');
function lum(hex) {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
const contrast = (hex) => (lum(hex) > 0.58 ? 0x111111 : 0xffffff);

function makeJerseyTexture(kit, isGK, teamIndex) {
  const key = `jersey|${teamIndex}|${isGK ? 1 : 0}`;
  if (TEX.has(key)) return TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const base = isGK ? kit.gk : kit.primary;
  const stripe = kit.secondary;
  const accent = kit.accent;

  ctx.fillStyle = css(base);
  ctx.fillRect(0, 0, 128, 128);

  if (isGK) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = css(stripe);
    ctx.lineWidth = 14;
    for (let i = -140; i < 220; i += 34) {
      ctx.beginPath();
      ctx.moveTo(i, 128);
      ctx.lineTo(i + 128, 0);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = css(stripe);
    for (const x of [18, 55, 92]) ctx.fillRect(x, 0, 15, 128);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = css(accent);
  ctx.fillRect(0, 0, 128, 7);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.fillRect(0, 7, 128, 1);

  ctx.beginPath();
  ctx.arc(64, 40, 9, 0, Math.PI * 2);
  ctx.fillStyle = css(accent);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.fillRect(22, 84, 84, 13);
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.font = 'bold 8px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STRIKER', 64, 91);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}

function makeSockTexture(kit, isGK, teamIndex) {
  const key = `sock|${teamIndex}|${isGK ? 1 : 0}`;
  if (TEX.has(key)) return TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const ctx = c.getContext('2d');
  const base = isGK ? kit.gk : kit.socks;
  ctx.fillStyle = css(base);
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = css(kit.accent);
  ctx.fillRect(0, 0, 32, 9);
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.fillRect(0, 9, 32, 2);
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.fillRect(0, 54, 32, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}

function makeNumberTexture(num, color) {
  const key = `num|${num}|${color}`;
  if (TEX.has(key)) return TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.font = '900 42px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.strokeText(String(num), 32, 34);
  ctx.fillStyle = css(color);
  ctx.fillText(String(num), 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}


const hash01 = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// The rigged GLB has a baked number plane on the back.  Each clone gets its
// own canvas so every player wears his real squad number.
function makeKitNumberTexture(num) {
  const key = `kitnum|${num}`;
  if (TEX.has(key)) return TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = '900 92px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(6,8,12,.94)';
  ctx.strokeText(String(num), 64, 67);
  ctx.fillStyle = '#f7f7f2';
  ctx.fillText(String(num), 64, 67);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  // The decal plane is read from behind, so mirror the sampling horizontally.
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = -1;
  t.offset.x = 1;
  TEX.set(key, t);
  return t;
}

// Human head shell: flattened face plane, brow ridge, eye sockets,
// cheekbones, tapered jaw and a forward chin. Built by deforming a dense
// sphere, so the face texture keeps its spherical UVs.
function makeHeadGeometry() {
  const R = 0.145;
  const RX = R * 1.0;   // front-to-back
  const RY = R * 0.98;  // crown to chin
  const RZ = R * 0.72;  // ear to ear
  const geo = new THREE.SphereGeometry(R, 40, 30);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ux = v.x / R;
    const uy = v.y / R;
    const uz = v.z / R;
    let x = ux * RX;
    let y = uy * RY;
    let z = uz * RZ;

    // Flatten the front so the face is a plane, not a bulge.
    if (ux > 0) x *= 0.6 + 0.4 * ux * ux;

    // Jaw: narrow toward the chin and keep the chin forward.
    const jaw = clamp(-uy, 0, 1);
    if (jaw > 0) {
      const k = Math.pow(jaw, 1.35);
      z *= 1 - 0.34 * k;
      x *= 1 - 0.26 * k;
      if (ux > 0.15) x += 0.016 * k * clamp(ux, 0, 1);
    }

    // Narrow temples.
    if (uy > 0.5) z *= 1 - 0.18 * (uy - 0.5);

    // Flatter back of the skull.
    if (ux < 0) x *= 0.95;

    // Cheekbones.
    const cheek = Math.exp(-Math.pow((uy + 0.06) / 0.24, 2))
      * Math.exp(-Math.pow((Math.abs(uz) - 0.6) / 0.3, 2));
    z += Math.sign(uz) * 0.007 * cheek;

    // Eye sockets.
    for (const s of [-1, 1]) {
      const dz = z - s * 0.03;
      const dy = y - 0.005;
      const d2 = (dz * dz) / 0.0009 + (dy * dy) / 0.0004;
      if (x > 0.06 && d2 < 1) x -= 0.006 * (1 - d2);
    }

    // Brow ridge.
    const brow = Math.exp(-Math.pow((y - 0.033) / 0.024, 2))
      * Math.exp(-Math.pow(z / 0.06, 2));
    if (x > 0.05) x += 0.005 * brow;

    // Nose fused into the face: bridge, tip and nostril wings.
    if (x > 0.02) {
      const across = Math.exp(-Math.pow(z / 0.024, 2));
      const tipBump = Math.exp(-Math.pow((y + 0.02) / 0.038, 2));
      const bridgeBump = 0.45 * Math.exp(-Math.pow((y - 0.015) / 0.045, 2));
      x += (0.026 * tipBump + 0.008 * bridgeBump) * across;
      const wing = Math.exp(-Math.pow((Math.abs(z) - 0.019) / 0.011, 2))
        * Math.exp(-Math.pow((y + 0.03) / 0.016, 2));
      x += 0.008 * wing;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}


const SKIN = [0xf6d5b8, 0xf0c7a1, 0xe4b183, 0xd69a63, 0xbf8350, 0xa3693c, 0x85522c, 0x603a20];
const HAIR = [0x100c09, 0x1e140d, 0x2f2014, 0x4b3019, 0x6c4a29, 0x8d6a3c, 0xb98b4e, 0x6a6a66];
const EYE = [0x3a2a1e, 0x2a1a12, 0x51402c, 0x3d5c74, 0x47684c];
const HAIR_STYLES = 6;

function makeFaceTexture(skinColor, hairColor, eyeColor, beard, hairStyle) {
  const key = `face|${skinColor}|${hairColor}|${eyeColor}|${beard}|${hairStyle}`;
  if (TEX.has(key)) return TEX.get(key);
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const cx = W / 2;
  const skin = css(skinColor);
  const hair = css(hairColor);

  // Base skin.
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, W, H);

  // Soft directional light: lit forehead, shaded jaw.
  const light = ctx.createLinearGradient(0, 24, 0, 236);
  light.addColorStop(0, 'rgba(255,246,232,.22)');
  light.addColorStop(0.48, 'rgba(255,255,255,0)');
  light.addColorStop(1, 'rgba(48,22,10,.36)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);

  // Cheeks.
  for (const sx of [-44, 44]) {
    const rg = ctx.createRadialGradient(cx + sx, 146, 4, cx + sx, 146, 44);
    rg.addColorStop(0, 'rgba(186,84,64,.16)');
    rg.addColorStop(1, 'rgba(186,84,64,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(cx + sx - 44, 102, 88, 88);
  }

  // Scalp under the hair so no bare skin shows at the hairline.
  const hairline = [100, 98, 102, 96, 104, 104][hairStyle] || 100;
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, hairline + 38);
  ctx.bezierCurveTo(430, hairline + 32, 344, hairline, cx, hairline - 6);
  ctx.bezierCurveTo(168, hairline, 82, hairline + 32, 0, hairline + 38);
  ctx.closePath();
  ctx.fill();

  // Beard / stubble.
  if (beard > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 64, 128);
    ctx.bezierCurveTo(cx - 62, 202, cx - 32, 236, cx, 238);
    ctx.bezierCurveTo(cx + 32, 236, cx + 62, 202, cx + 64, 128);
    ctx.lineTo(cx + 76, H);
    ctx.lineTo(cx - 76, H);
    ctx.closePath();
    ctx.clip();
    if (beard === 1) {
      ctx.fillStyle = hair;
      ctx.globalAlpha = 0.2;
      for (let i = 0; i < 520; i++) {
        const px = cx + (hash01(i * 1.73) - 0.5) * 136;
        const py = 138 + hash01(i * 3.17 + 7) * 112;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    } else {
      const bg = ctx.createLinearGradient(0, 126, 0, 222);
      bg.addColorStop(0, 'rgba(0,0,0,0)');
      bg.addColorStop(0.35, hair);
      bg.addColorStop(1, hair);
      ctx.fillStyle = bg;
      ctx.globalAlpha = 0.8;
      ctx.fillRect(cx - 76, 120, 152, 136);
    }
    ctx.restore();
    // Moustache.
    ctx.fillStyle = hair;
    ctx.globalAlpha = beard === 1 ? 0.2 : 0.72;
    ctx.beginPath();
    ctx.ellipse(cx, 164, 26, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Brows (individual hairs, following the ridge).
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.strokeStyle = hair;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx + s * 9, 112);
    ctx.quadraticCurveTo(cx + s * 24, 103, cx + s * 39, 108);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const t = (i + 1) / 5;
      const bx = cx + s * (11 + t * 26);
      const by = 108 - Math.sin(t * Math.PI) * 3;
      ctx.beginPath();
      ctx.moveTo(bx, by + 2);
      ctx.lineTo(bx + s * 1.6, by - 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Eyes.
  for (const s of [-1, 1]) {
    const ex = cx + s * 24;
    const ey = 127;
    ctx.fillStyle = 'rgba(70,34,18,.16)';
    ctx.beginPath(); ctx.ellipse(ex, ey - 1, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2efe7';
    ctx.beginPath(); ctx.ellipse(ex, ey, 13, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = css(eyeColor);
    ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,8,.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#120c08';
    ctx.beginPath(); ctx.arc(ex, ey, 2.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(ex - 2, ey - 2, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(34,18,10,.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(ex, ey, 12.5, 6.4, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.strokeStyle = 'rgba(70,34,18,.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(ex, ey, 12.5, 6.4, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
  }

  // Nostrils.
  ctx.fillStyle = 'rgba(46,22,14,.5)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * 9, 152, 3.4, 2.1, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft shadow under the brow ridge.
  const browShade = ctx.createLinearGradient(0, 108, 0, 124);
  browShade.addColorStop(0, 'rgba(60,30,16,.18)');
  browShade.addColorStop(1, 'rgba(60,30,16,0)');
  ctx.fillStyle = browShade;
  ctx.fillRect(cx - 52, 108, 104, 16);

  // Mouth.
  const my = 176;
  ctx.fillStyle = 'rgba(150,66,58,.32)';
  ctx.beginPath(); ctx.ellipse(cx, my - 3, 20, 4.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(196,116,96,.34)';
  ctx.beginPath(); ctx.ellipse(cx, my + 3, 17, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(74,32,26,.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 20, my - 1);
  ctx.quadraticCurveTo(cx, my + 3, cx + 20, my - 1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(74,32,26,.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 22, my - 1); ctx.lineTo(cx - 25, my - 5);
  ctx.moveTo(cx + 22, my - 1); ctx.lineTo(cx + 25, my - 5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,220,.14)';
  ctx.beginPath(); ctx.ellipse(cx, 214, 22, 14, 0, 0, Math.PI * 2); ctx.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}

// Hair built from shells and clumps so silhouettes read at distance.
function buildHair(style, mat) {
  const grp = new THREE.Group();
  const add = (key, make, pos, rot, scale) => {
    const msh = new THREE.Mesh(g(key, make), mat);
    msh.position.set(pos[0], pos[1], pos[2]);
    msh.rotation.set(rot[0], rot[1], rot[2]);
    msh.scale.set(scale[0], scale[1], scale[2]);
    grp.add(msh);
    return msh;
  };
  const cap = (key, theta, pos, rot, scale) => add(
    key,
    () => new THREE.SphereGeometry(0.149, 18, 12, 0, Math.PI * 2, 0, theta),
    pos, rot, scale
  );

  if (style === 0) {
    // Short crop with sideburns.
    cap('hairCapA', Math.PI * 0.5, [-0.004, 0.012, 0], [0, 0, 0.36], [1.0, 0.97, 1.03]);
    for (const s of [-1, 1]) {
      add('hairBurn', () => new THREE.SphereGeometry(0.032, 8, 6),
        [-0.012, -0.02, s * 0.132], [0, 0, 0], [0.5, 1.05, 0.45]);
    }
  } else if (style === 1) {
    // Buzz cut, hugging the skull.
    cap('hairCapB', Math.PI * 0.44, [0, 0.012, 0], [0, 0, 0.24], [0.99, 0.9, 1.0]);
  } else if (style === 2) {
    // Curly.
    cap('hairCapA', Math.PI * 0.5, [-0.004, 0.012, 0], [0, 0, 0.36], [1.0, 0.97, 1.03]);
    for (let i = 0; i < 26; i++) {
      const th = Math.PI * (0.16 + hash01(i * 2.3) * 0.34);
      const ph = (i / 26) * Math.PI * 2 + hash01(i * 4.1) * 0.9;
      const rr = 0.15 + hash01(i * 6.7) * 0.022;
      const x = Math.sin(th) * Math.cos(ph) * rr;
      const z = Math.sin(th) * Math.sin(ph) * rr;
      const y = Math.cos(th) * rr + 0.008;
      if (x > 0.085 && y < 0.085) continue;
      add('hairCurl', () => new THREE.SphereGeometry(0.03, 8, 6),
        [x, y, z], [0, 0, 0],
        [0.9 + hash01(i * 1.3) * 0.4, 0.8 + hash01(i * 2.1) * 0.35, 0.9 + hash01(i * 5.7) * 0.4]);
    }
  } else if (style === 3) {
    // Side part with a swept fringe.
    cap('hairCapA', Math.PI * 0.5, [-0.004, 0.012, 0], [0, 0, 0.42], [1.0, 0.96, 1.02]);
    add('hairFringe', () => new THREE.SphereGeometry(0.06, 10, 8),
      [0.095, 0.062, 0], [0, 0, 0.32], [0.62, 0.3, 1.25]);
    add('hairQuiff', () => new THREE.SphereGeometry(0.06, 10, 8),
      [0.052, 0.115, -0.03], [0, 0, 0.7], [0.85, 0.4, 1.0]);
  } else if (style === 4) {
    // Long, with a mass behind the neck.
    cap('hairCapA', Math.PI * 0.52, [-0.004, 0.012, 0], [0, 0, 0.44], [1.0, 0.98, 1.03]);
    add('hairBack', () => new THREE.SphereGeometry(0.13, 12, 10),
      [-0.08, -0.045, 0], [0, 0, 0], [0.6, 1.25, 1.0]);
    for (const s of [-1, 1]) {
      add('hairBurn', () => new THREE.SphereGeometry(0.032, 8, 6),
        [-0.03, -0.045, s * 0.128], [0, 0, 0], [0.5, 1.9, 0.42]);
    }
  } else {
    // Very short fade.
    cap('hairCapC', Math.PI * 0.42, [0, 0.012, 0], [0, 0, 0.2], [0.985, 0.84, 0.99]);
    add('hairNape', () => new THREE.SphereGeometry(0.06, 10, 8),
      [-0.105, -0.02, 0], [0, 0, 0], [0.5, 0.9, 1.1]);
  }
  return grp;
}

function neutralPose() {
  return {
    bodyLean: 0.02, bodyBank: 0, bob: 0, twist: 0,
    headY: 0, headX: 0,
    hipL: 0.02, kneeL: -0.08, ankleL: 0.06,
    hipR: 0.02, kneeR: -0.08, ankleR: 0.06,
    shoulderL: 0.04, elbowL: 0.25, outL: -0.08,
    shoulderR: -0.04, elbowR: 0.25, outR: 0.08,
  };
}

function zeroPose(t) {
  for (const k in t) t[k] = 0;
}

export class Player {
  constructor(scene, opts) {
    this.scene = scene;
    this.teamIndex = opts.teamIndex;
    this.index = opts.index;
    this.role = opts.role;
    this.group = opts.group || 'MID';
    this.isGK = this.role === 'GK';
    this.isHome = opts.teamIndex === 0;
    this.kit = opts.kit;
    this.name = opts.name || `#${opts.index}`;

    // Every footballer uses the realistic rigged GLB.  The goalkeeper gets
    // the keeper build; everyone else shares the outfield build, with an
    // individual skin tone, hairstyle, hair colour and body scale.
    this.modelKind = this.isGK ? 'keeper' : 'striker';
    this.wantsGLB = true;
    this.glbReady = false;
    this.glbRoot = null;
    this.glbPivot = null;
    this.glbFlip = null;
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.kickAction = null;
    this.diveAction = null;
    this.dejectedAction = null;
    this.pendingImpact = null;
    this.ownedMaterials = [];
    this.disposed = false;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.facing = this.isHome ? 0 : Math.PI;
    this.targetFacing = this.facing;

    this.maxSpeed = this.isGK ? MATCH.keeperSpeed : MATCH.playerSpeed;
    this.speedScale = 1;
    this.phase = 0;
    this.kickCd = 0;
    this.tackleCd = 0;
    this.kickT = 0;
    this.kickPower = 1;
    this.slideT = 0;
    this.diveT = 0;
    this.diveDir = 1;
    this.diveVZ = 0;
    this.slideVX = 0;
    this.slideVZ = 0;
    this.trapT = 0;
    this.celebrateT = 0;
    this.stunT = 0;
    // Celebration choreography: sprint to the corner, then a somersault.
    this.celebrateTotal = 0;
    this.celebrateElapsed = 0;
    this.celebrateRun = 1.9;
    this.celebrateFlip = 0.82;
    this.celebrateFlipStarted = false;
    this.celebrateX = 0;
    this.celebrateZ = 0;
    // Flip (somersault) state. Applied on top of the normal pose.
    this.flipT = 0;
    this.flipDur = 0.82;
    this.flipAngle = 0;
    this.flipLift = 0;
    // Goalkeeper ready sway before a penalty.
    this.gkReady = false;
    this.active = false;
    this.showMarker = true;
    this.time = Math.random() * 10;
    this.angVel = 0;
    this.prevSpeed = 0;
    this.bank = 0;

    this.cur = neutralPose();
    this.tgt = neutralPose();
    this.detailMeshes = [];

    // Deterministic looks: every player gets a distinct face, hair and build.
    const seed = opts.index * 7 + opts.teamIndex * 13
      + (opts.role ? opts.role.charCodeAt(0) : 0);
    const skinColor = SKIN[(opts.index * 5 + opts.teamIndex * 3
      + (opts.role ? opts.role.charCodeAt(0) : 0)) % SKIN.length];
    const hairColor = HAIR[(opts.index * 3 + opts.teamIndex * 5 + opts.role.length) % HAIR.length];
    const eyeColor = EYE[(seed * 2 + 1) % EYE.length];
    const hairStyle = (opts.index + opts.teamIndex * 2) % HAIR_STYLES;
    const beardSeed = (opts.index * 5 + opts.teamIndex * 3) % 20;
    const beard = beardSeed < 11 ? 0 : beardSeed < 16 ? 1 : 2;
    // 8 Blender-authored hair meshes ship in each GLB.
    this.hairVariant = (opts.index * 5 + opts.teamIndex * 3) % 8;
    this.skinColor = skinColor;
    this.hairColor = hairColor;
    this.bodyScale = 0.95 + hash01(seed * 2.3 + 11.7) * 0.09;
    const skinMat = m(skinColor, 0.62);
    const hairMat = m(hairColor, 0.72, 0.05);
    const jerseyMat = new THREE.MeshStandardMaterial({
      map: makeJerseyTexture(this.kit, this.isGK, this.teamIndex),
      roughness: 0.82, metalness: 0,
    });
    const sleeveMat = m(this.isGK ? this.kit.gk : this.kit.primary, 0.82);
    const shortsMat = m(this.isGK ? 0x14181c : this.kit.shorts, 0.88);
    const sockMat = new THREE.MeshStandardMaterial({
      map: makeSockTexture(this.kit, this.isGK, this.teamIndex),
      roughness: 0.86, metalness: 0,
    });
    const bootMat = m(0x101010, 0.5);
    const gloveMat = m(this.isGK ? 0xff5a5a : skinColor, 0.62);

    // ------------------------------------------------------------- skeleton
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.body.position.y = 0.93;
    this.root.add(this.body);

    const pelvis = new THREE.Mesh(g('pelvis', () => new THREE.CylinderGeometry(0.19, 0.17, 0.2, 12)), shortsMat);
    this.body.add(pelvis);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.06;
    this.body.add(this.torso);

    const chest = new THREE.Mesh(g('chest', () => new THREE.CapsuleGeometry(0.2, 0.3, 4, 12)), jerseyMat);
    chest.position.y = 0.25;
    this.torso.add(chest);

    const neck = new THREE.Mesh(g('neck', () => new THREE.CylinderGeometry(0.058, 0.07, 0.15, 8)), skinMat);
    neck.position.y = 0.615;
    this.torso.add(neck);
    this.detailMeshes.push(neck);

    // Head.
    this.head = new THREE.Group();
    this.head.position.y = 0.78;
    this.torso.add(this.head);
    const skullMat = new THREE.MeshStandardMaterial({
      map: makeFaceTexture(skinColor, hairColor, eyeColor, beard, hairStyle),
      roughness: 0.6, metalness: 0,
    });
    const skull = new THREE.Mesh(g('skull', makeHeadGeometry), skullMat);
    this.head.add(skull);

    // Ears: flat outer shell plus a darker inner bowl.
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(g('ear', () => new THREE.SphereGeometry(0.034, 10, 8)), skinMat);
      ear.position.set(-0.014, -0.008, s * 0.096);
      ear.scale.set(0.7, 1.25, 0.3);
      ear.rotation.set(0, s * 0.18, -0.08);
      this.head.add(ear);
      this.detailMeshes.push(ear);

      const inner = new THREE.Mesh(g('earInner', () => new THREE.SphereGeometry(0.02, 8, 6)),
        m(new THREE.Color(skinColor).multiplyScalar(0.82).getHex(), 0.75));
      inner.position.set(-0.006, -0.01, s * 0.105);
      inner.scale.set(0.55, 0.9, 0.25);
      this.head.add(inner);
      this.detailMeshes.push(inner);
    }

    // Hair follows the head's ellipsoid.
    const hair = buildHair(hairStyle, hairMat);
    hair.scale.set(1.0, 0.98, 0.72);
    this.head.add(hair);


    // Number on the back.
    const numColor = contrast(this.isGK ? this.kit.gk : this.kit.primary);
    const numMat = new THREE.MeshBasicMaterial({
      map: makeNumberTexture(this.isGK ? 1 : opts.index, numColor),
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const number = new THREE.Mesh(g('numberPlane', () => new THREE.PlaneGeometry(0.26, 0.3)), numMat);
    number.position.set(-0.225, 0.28, 0);
    number.rotation.y = -Math.PI / 2;
    this.torso.add(number);
    this.detailMeshes.push(number);

    // Arms.
    this.shoulderL = new THREE.Group();
    this.shoulderL.position.set(0, 0.48, 0.24);
    this.torso.add(this.shoulderL);
    this.elbowL = new THREE.Group();
    this.elbowL.position.y = -0.3;
    this.shoulderL.add(this.elbowL);
    this.shoulderR = new THREE.Group();
    this.shoulderR.position.set(0, 0.48, -0.24);
    this.torso.add(this.shoulderR);
    this.elbowR = new THREE.Group();
    this.elbowR.position.y = -0.3;
    this.shoulderR.add(this.elbowR);

    for (const [sh, el] of [[this.shoulderL, this.elbowL], [this.shoulderR, this.elbowR]]) {
      const cap = new THREE.Mesh(g('shoulderCap', () => new THREE.SphereGeometry(0.075, 10, 8)), sleeveMat);
      cap.position.set(0, 0.015, 0);
      sh.add(cap);
      this.detailMeshes.push(cap);
      const upper = new THREE.Mesh(g('upperArm', () => new THREE.CylinderGeometry(0.052, 0.045, 0.3, 8)), sleeveMat);
      upper.position.y = -0.15;
      sh.add(upper);
      const cuff = new THREE.Mesh(g('sleeveCuff', () => new THREE.CylinderGeometry(0.058, 0.058, 0.035, 8)), m(this.kit.accent, 0.75));
      cuff.position.y = -0.29;
      sh.add(cuff);
      this.detailMeshes.push(cuff);
      const fore = new THREE.Mesh(g('foreArm', () => new THREE.CylinderGeometry(0.045, 0.038, 0.28, 8)), skinMat);
      fore.position.y = -0.14;
      el.add(fore);
      const hand = new THREE.Mesh(g('hand', () => new THREE.SphereGeometry(0.045, 8, 6)), gloveMat);
      hand.position.y = -0.29;
      el.add(hand);
      this.detailMeshes.push(hand);
    }

    // Legs.
    this.hipL = new THREE.Group();
    this.hipL.position.set(0, 0, 0.11);
    this.body.add(this.hipL);
    this.kneeL = new THREE.Group();
    this.kneeL.position.y = -0.42;
    this.hipL.add(this.kneeL);
    this.footL = new THREE.Group();
    this.footL.position.y = -0.42;
    this.kneeL.add(this.footL);

    this.hipR = new THREE.Group();
    this.hipR.position.set(0, 0, -0.11);
    this.body.add(this.hipR);
    this.kneeR = new THREE.Group();
    this.kneeR.position.y = -0.42;
    this.hipR.add(this.kneeR);
    this.footR = new THREE.Group();
    this.footR.position.y = -0.42;
    this.kneeR.add(this.footR);

    for (const [hip, knee, foot] of [
      [this.hipL, this.kneeL, this.footL],
      [this.hipR, this.kneeR, this.footR],
    ]) {
      const thigh = new THREE.Mesh(g('thigh', () => new THREE.CylinderGeometry(0.105, 0.082, 0.42, 8)), shortsMat);
      thigh.position.y = -0.21;
      hip.add(thigh);
      const shin = new THREE.Mesh(g('shin', () => new THREE.CylinderGeometry(0.078, 0.058, 0.42, 8)), sockMat);
      shin.position.y = -0.21;
      knee.add(shin);
      const boot = new THREE.Mesh(g('boot', () => new THREE.BoxGeometry(0.24, 0.07, 0.12)), bootMat);
      boot.position.set(0.055, -0.02, 0);
      foot.add(boot);
    }

    // Blob shadow.
    this.shadow = new THREE.Mesh(
      g('shadow', () => new THREE.CircleGeometry(0.5, 18)),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    scene.add(this.shadow);

    // Active ring.
    this.indicator = new THREE.Mesh(
      g('indicator', () => new THREE.RingGeometry(0.52, 0.65, 28)),
      new THREE.MeshBasicMaterial({ color: 0xc8ff4d, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.indicator.rotation.x = -Math.PI / 2;
    this.indicator.position.y = 0.045;
    this.indicator.visible = false;
    scene.add(this.indicator);

    // Floating marker.
    this.marker = new THREE.Mesh(
      g('marker', () => new THREE.ConeGeometry(0.16, 0.32, 4)),
      new THREE.MeshBasicMaterial({ color: 0xc8ff4d })
    );
    this.marker.rotation.x = Math.PI;
    this.marker.position.y = 2.2;
    this.marker.visible = false;
    this.root.add(this.marker);

    this.setDetail(true);
    this.root.scale.setScalar(1.03);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    scene.add(this.root);
    this.applyPose();

    if (this.wantsGLB) {
      whenCharacterReady(this.modelKind, (gltf) => this.attachGLB(gltf));
    }
  }

  // -------------------------------------------------------------------------
  // Rigged GLB character: clone the shared skeleton, tint the kit for this
  // club, and build an AnimationMixer for Idle / Run / Kick / Dive.
  // -------------------------------------------------------------------------
  attachGLB(gltf) {
    if (this.disposed || !gltf || this.glbReady) return;

    const model = cloneCharacter(gltf);
    const matCache = new Map();
    const shirtNumber = this.isGK ? 1 : this.index + 1;
    const numberTex = makeKitNumberTexture(shirtNumber);
    const tint = (mat) => {
      if (!mat) return mat;
      if (matCache.has(mat)) return matCache.get(mat);
      const c = mat.clone();
      const name = c.name || '';
      let color = null;
      if (name === 'kit_jersey') color = this.isGK ? this.kit.gk : this.kit.primary;
      else if (name === 'kit_shorts') color = this.isGK ? 0x14181c : this.kit.shorts;
      else if (name === 'kit_socks') color = this.isGK ? this.kit.gk : this.kit.socks;
      else if (name === 'kit_trim') color = this.isGK ? 0xffffff : this.kit.accent;
      else if (name === 'skin') color = this.skinColor;
      else if (name === 'hair') color = this.hairColor;
      else if (name.startsWith('kit_number')) {
        c.map = numberTex;
        c.color.setHex(0xffffff);
        c.transparent = true;
        c.alphaTest = 0.02;
        c.depthWrite = false;
        c.side = THREE.DoubleSide;
      }
      if (color !== null) c.color.setHex(color);
      c.needsUpdate = true;
      this.ownedMaterials.push(c);
      matCache.set(mat, c);
      return c;
    };

    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      // The bind pose lives in an offset rig space; never cull on it.
      o.frustumCulled = false;
      if (Array.isArray(o.material)) o.material = o.material.map(tint);
      else o.material = tint(o.material);
    });

    // One hair style per player.  The GLB ships all eight; hide the rest.
    const hairNodes = [];
    model.traverse((o) => {
      const mm = (o.name || '').match(/^hair_(\d+)$/);
      if (mm) hairNodes.push({ o, i: Number(mm[1]) });
    });
    const hairVariants = hairNodes.map((h) => h.i);
    let hairIdx = this.hairVariant;
    if (!hairVariants.includes(hairIdx)) hairIdx = hairVariants[0] ?? 0;
    this.hairVariant = hairIdx;
    for (const h of hairNodes) h.o.visible = h.i === hairIdx;

    this.glbPivot = new THREE.Group();
    // The GLB faces +Z; the game rig faces +X.
    this.glbPivot.rotation.y = Math.PI / 2;
    this.glbPivot.scale.setScalar(this.bodyScale);
    // Hips-height flip pivot: the somersault rotates the whole body instead
    // of dragging it through the ground.
    this.glbFlip = new THREE.Group();
    this.glbFlip.position.y = 0.93;
    model.position.y -= 0.93;
    this.glbFlip.add(model);
    this.glbPivot.add(this.glbFlip);
    this.root.add(this.glbPivot);
    this.glbRoot = model;
    this.root.scale.setScalar(1.0);
    this.body.visible = false;
    // Drop the procedural fallback out of the scene graph; the skinned GLB
    // is now the only visible body and the fallback no longer needs matrices.
    this.root.remove(this.body);

    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.kickAction) {
        if (this.pendingImpact && !this.pendingImpact.fired) this.fireImpact();
        this.kickAction = null;
        this.playLocomotion(Math.hypot(this.vel.x, this.vel.z) > 0.35 ? 'Run' : 'Idle', 0.2);
      } else if (e.action === this.diveAction) {
        this.diveAction = null;
        this.playLocomotion(Math.hypot(this.vel.x, this.vel.z) > 0.35 ? 'Run' : 'Idle', 0.25);
      }
    });

    const idle = this.actions.Idle;
    if (idle) {
      idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      this.currentAction = idle;
    }
    // The Idle clip carries the root offset that puts the feet on the floor.
    this.mixer.update(0);
    model.updateMatrixWorld(true);
    this.glbReady = true;
  }

  playLocomotion(name, fade = 0.22) {
    const next = this.actions[name];
    if (!next || this.currentAction === next) return;
    next.reset();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    const prev = this.currentAction;
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    this.currentAction = next;
  }

  playOneShot(name, fade = 0.12) {
    const a = this.actions[name];
    if (!a) return null;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.enabled = true;
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    a.play();
    const prev = this.currentAction;
    if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
    this.currentAction = a;
    return a;
  }

  fireImpact() {
    const pending = this.pendingImpact;
    if (!pending || pending.fired) return;
    pending.fired = true;
    this.pendingImpact = null;
    try {
      pending.cb();
    } catch (err) {
      console.error('[player] kick impact callback failed', err);
    }
  }

  updateGLBAnimation(dt, speed = 0) {
    if (!this.glbReady || !this.mixer) return;

    if (!this.kickAction && !this.diveAction && !this.dejectedAction) {
      this.playLocomotion(speed > 0.35 ? 'Run' : 'Idle', 0.18);
    }
    const run = this.actions.Run;
    if (run) run.setEffectiveTimeScale(clamp(speed / 5.4, 0.72, 1.45));
    const idle = this.actions.Idle;
    if (idle && this.currentAction === idle) {
      idle.setEffectiveTimeScale(this.isGK ? 0.9 : 1.0);
    }

    this.mixer.update(dt);

    // Launch the ball on the frame the striking foot reaches the ball.
    if (this.pendingImpact && !this.pendingImpact.fired && this.kickAction) {
      if (this.kickAction.time >= this.pendingImpact.time) this.fireImpact();
    }
  }

  reset(x, z, facing = this.isHome ? 0 : Math.PI) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.target.set(x, 0, z);
    this.facing = facing;
    this.targetFacing = facing;
    this.kickCd = 0;
    this.tackleCd = 0;
    this.kickT = 0;
    this.slideT = 0;
    this.diveT = 0;
    this.trapT = 0;
    this.celebrateT = 0;
    this.celebrateTotal = 0;
    this.celebrateElapsed = 0;
    this.celebrateFlipStarted = false;
    this.flipT = 0;
    this.flipAngle = 0;
    this.flipLift = 0;
    if (this.glbFlip) {
      this.glbFlip.position.y = 0.93;
      this.glbFlip.rotation.x = 0;
    }
    this.gkReady = false;
    this.stunT = 0;
    this.phase = 0;
    this.angVel = 0;
    this.prevSpeed = 0;
    this.bank = 0;
    this.slideVX = 0;
    this.slideVZ = 0;
    this.diveVZ = 0;
    this.cur = neutralPose();
    this.tgt = neutralPose();
    this.detailMeshes = [];
    this.root.position.set(x, 0, z);
    this.root.rotation.y = facing;
    this.shadow.position.set(x, 0.02, z);
    this.indicator.position.set(x, 0.045, z);

    this.pendingImpact = null;
    this.kickAction = null;
    this.diveAction = null;
    this.dejectedAction = null;
    if (this.mixer) {
      this.mixer.stopAllAction();
      const idle = this.actions.Idle;
      if (idle) {
        idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
        this.currentAction = idle;
        this.mixer.update(0);
      }
    }
    this.applyPose();
  }

  setTarget(x, z) {
    this.target.set(
      clamp(x, -PITCH.HL + 1.2, PITCH.HL - 1.2),
      0,
      clamp(z, -PITCH.HW + 1.2, PITCH.HW - 1.2)
    );
  }

  move(dt, speedScale = 1) {
    this.speedScale = speedScale;

    // Sliding keeps its launch momentum.
    if (this.slideT > 0) {
      const ratio = this.slideT / 0.62;
      this.vel.set(this.slideVX * ratio, 0, this.slideVZ * ratio);
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.clampToPitch();
      if (Math.hypot(this.slideVX, this.slideVZ) > 0.2) {
        this.targetFacing = Math.atan2(-this.slideVZ, this.slideVX);
      }
      return;
    }

    // Goalkeeper dive carries the body sideways.
    if (this.diveT > 0) {
      const ratio = this.diveT / 0.85;
      this.vel.set(0, 0, this.diveVZ * ratio);
      this.pos.z += this.vel.z * dt;
      this.clampToPitch();
      return;
    }

    const dx = this.target.x - this.pos.x;
    const dz = this.target.z - this.pos.z;
    const d = Math.hypot(dx, dz);

    let desired = 0;
    if (d > 0.3 && this.stunT <= 0) {
      desired = this.maxSpeed * speedScale * clamp(d / 1.4, 0, 1);
    }

    const curSpeed = Math.hypot(this.vel.x, this.vel.z);
    const desiredX = d > 0.001 ? (dx / d) * desired : 0;
    const desiredZ = d > 0.001 ? (dz / d) * desired : 0;
    const accel = desired > curSpeed ? 26 : 20;
    const maxDv = accel * dt;
    this.vel.x += clamp(desiredX - this.vel.x, -maxDv, maxDv);
    this.vel.z += clamp(desiredZ - this.vel.z, -maxDv, maxDv);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.clampToPitch();

    const sp = Math.hypot(this.vel.x, this.vel.z);
    // Goalkeepers keep facing the pitch while shuffling; their AI sets the
    // facing explicitly so they never turn their back on play.
    if (sp > 0.35 && !this.isGK) this.targetFacing = Math.atan2(-this.vel.z, this.vel.x);
    if (sp < 0.04 && d < 0.4) this.vel.set(0, 0, 0);
  }

  clampToPitch() {
    const minX = -PITCH.HL + 0.9;
    const maxX = PITCH.HL - 0.9;
    const minZ = -PITCH.HW + 0.9;
    const maxZ = PITCH.HW - 0.9;
    if (this.pos.x < minX) { this.pos.x = minX; this.vel.x *= 0.15; }
    if (this.pos.x > maxX) { this.pos.x = maxX; this.vel.x *= 0.15; }
    if (this.pos.z < minZ) { this.pos.z = minZ; this.vel.z *= 0.15; }
    if (this.pos.z > maxZ) { this.pos.z = maxZ; this.vel.z *= 0.15; }
  }

  update(dt) {
    this.time += dt;
    this.kickCd = Math.max(0, this.kickCd - dt);
    this.tackleCd = Math.max(0, this.tackleCd - dt);
    this.kickT = Math.max(0, this.kickT - dt);
    this.slideT = Math.max(0, this.slideT - dt);
    this.diveT = Math.max(0, this.diveT - dt);
    this.trapT = Math.max(0, this.trapT - dt);
    this.celebrateT = Math.max(0, this.celebrateT - dt);
    this.stunT = Math.max(0, this.stunT - dt);

    // Somersault: a full forward rotation plus an airborne arc.
    this.flipT = Math.max(0, this.flipT - dt);
    if (this.flipT > 0) {
      const fp = clamp(1 - this.flipT / this.flipDur, 0, 1);
      const fe = fp < 0.5 ? 2 * fp * fp : 1 - Math.pow(-2 * fp + 2, 2) / 2;
      this.flipAngle = Math.PI * 2 * fe;
      this.flipLift = Math.sin(Math.PI * fp) * 0.92;
    } else {
      this.flipAngle = 0;
      this.flipLift = 0;
    }
    if (this.celebrateT > 0) this.updateCelebration(dt);

    // Smooth facing + angular velocity for banking into turns.
    const nf = angleLerp(this.facing, this.targetFacing, 1 - Math.exp(-12 * dt));
    let df = nf - this.facing;
    while (df > Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    this.angVel += (df / Math.max(dt, 0.001) - this.angVel) * 0.18;
    this.facing = nf;

    const speed = Math.hypot(this.vel.x, this.vel.z);
    const amp = clamp(speed / this.maxSpeed, 0, 1.25);
    this.phase += speed * dt * 2.15;
    this.bank += (clamp(-this.angVel * 0.05, -0.22, 0.22) - this.bank) * (1 - Math.exp(-8 * dt));

    const t = this.tgt;
    zeroPose(t);
    let fast = false;

    if (this.diveT > 0) {
      fast = true;
      const p = 1 - this.diveT / 0.85;
      const s = Math.sin(Math.PI * clamp(p * 1.1, 0, 1));
      t.bodyBank = this.diveDir * 1.18 * s;
      t.bob = -0.32 * s;
      t.shoulderL = 1.75 * s;
      t.shoulderR = 1.75 * s;
      t.outL = -0.35;
      t.outR = 0.35;
      t.elbowL = 0.12;
      t.elbowR = 0.12;
      t.hipL = 0.32 * s;
      t.hipR = -0.18 * s;
      t.kneeL = -0.45 * s;
      t.kneeR = -0.2 * s;
      t.ankleL = -0.2 * s;
      t.ankleR = 0.1 * s;
      t.headX = -0.15;
    } else if (this.slideT > 0) {
      fast = true;
      const p = 1 - this.slideT / 0.62;
      const s = Math.sin(Math.PI * clamp(p, 0, 1));
      t.bodyBank = -1.12 * s;
      t.bob = -0.36 * s;
      t.bodyLean = 0.06;
      t.hipL = 0.62 * s;
      t.kneeL = -0.16 * s;
      t.ankleL = -0.3 * s;
      t.hipR = -0.24 * s;
      t.kneeR = -0.92 * s;
      t.ankleR = 0.35 * s;
      t.shoulderL = 0.8 * s;
      t.shoulderR = -0.35 * s;
      t.outL = -0.55 * s;
      t.outR = 0.55 * s;
      t.elbowL = 0.45;
      t.elbowR = 0.45;
      t.headX = -0.1;
    } else if (this.flipT > 0) {
      // Tucked somersault pose. The rotation itself is applied in applyPose.
      fast = true;
      const fp = clamp(1 - this.flipT / this.flipDur, 0, 1);
      const tuck = Math.sin(Math.PI * Math.min(1, fp * 1.08));
      t.bodyLean = 0;
      t.bob = -0.03 * tuck;
      t.hipL = 1.45 * tuck;
      t.hipR = 1.45 * tuck;
      t.kneeL = -2.15 * tuck;
      t.kneeR = -2.15 * tuck;
      t.ankleL = 0.45 * tuck;
      t.ankleR = 0.45 * tuck;
      t.shoulderL = 1.15 * tuck;
      t.shoulderR = 1.15 * tuck;
      t.outL = -0.85 * tuck;
      t.outR = 0.85 * tuck;
      t.elbowL = 1.55 * tuck;
      t.elbowR = 1.55 * tuck;
      t.headX = 0.5 * tuck;
    } else if (this.stunT > 0) {
      const s = Math.sin((0.45 - this.stunT) / 0.45 * Math.PI);
      t.bodyLean = -0.16 * s;
      t.bodyBank = 0.16 * s;
      t.bob = -0.03 * s;
      t.shoulderL = 0.65 * s;
      t.shoulderR = -0.65 * s;
      t.outL = -0.8 * s;
      t.outR = 0.8 * s;
      t.elbowL = 0.5;
      t.elbowR = 0.5;
      t.hipL = 0.28 * s;
      t.hipR = -0.28 * s;
      t.kneeL = -0.42 * s;
      t.kneeR = -0.42 * s;
      t.headX = 0.12 * s;
    } else if (this.celebrateT > 0 && this.celebrateFlipStarted) {
      const s = Math.sin(this.celebrateT * 9) * 0.5 + 0.5;
      t.bodyLean = 0.02;
      t.bob = 0.07 + s * 0.13;
      t.shoulderL = 2.55;
      t.shoulderR = 2.55;
      t.outL = -0.35;
      t.outR = 0.35;
      t.elbowL = 0.18;
      t.elbowR = 0.18;
      t.hipL = -0.16;
      t.hipR = 0.16;
      t.kneeL = -0.22;
      t.kneeR = -0.22;
      t.ankleL = 0.14;
      t.ankleR = 0.06;
      t.headX = -0.18;
    } else if (this.kickT > 0) {
      fast = true;
      const p = 1 - this.kickT / 0.34;
      const kp = this.kickPower;
      let hipR, kneeR;
      if (p < 0.28) {
        const q = p / 0.28;
        hipR = -0.55 * q * kp;
        kneeR = -0.9 * q * kp;
      } else if (p < 0.62) {
        const q = (p - 0.28) / 0.34;
        hipR = (-0.55 + 2.35 * q) * kp;
        kneeR = (-0.9 + 0.75 * q) * kp;
      } else {
        const q = (p - 0.62) / 0.38;
        hipR = (1.8 - 0.9 * q) * kp;
        kneeR = (-0.15 - 0.45 * q) * kp;
      }
      const swing = Math.sin(Math.PI * p);
      t.hipR = hipR;
      t.kneeR = kneeR;
      t.ankleR = -(hipR + kneeR) * 0.7;
      t.hipL = -0.12;
      t.kneeL = -0.28;
      t.ankleL = 0.4;
      t.bodyLean = 0.12;
      t.twist = -0.28 * swing;
      t.bob = -0.012;
      t.shoulderL = 0.7 * swing;
      t.shoulderR = -0.5 * swing;
      t.elbowL = 0.6;
      t.elbowR = 0.6;
      t.headX = 0.15;
    } else if (this.trapT > 0) {
      fast = true;
      const s = Math.sin(Math.PI * (1 - this.trapT / 0.22));
      t.bodyLean = 0.1;
      t.bob = -0.03 * s;
      t.hipL = 0.2 * s;
      t.hipR = -0.1 * s;
      t.kneeL = -0.5 * s;
      t.kneeR = -0.3 * s;
      t.ankleL = -0.2 * s;
      t.ankleR = 0.1 * s;
      t.shoulderL = 0.4 * s;
      t.shoulderR = 0.4 * s;
      t.outL = -0.45 * s;
      t.outR = 0.45 * s;
      t.elbowL = 0.4;
      t.elbowR = 0.4;
      t.headX = 0.14 * s;
    } else if (this.isGK && this.gkReady) {
      // Penalty pre-kick: crouched, shuffling, arms moving to distract
      // the taker. This overrides the running pose while he slides.
      const sway = Math.sin(this.time * 2.6);
      const wave = Math.sin(this.time * 6.1 + 0.6);
      t.bodyLean = 0.2;
      t.bob = -0.05 + Math.abs(sway) * 0.022;
      t.bodyBank = this.bank * 0.4 + sway * 0.07;
      t.hipL = 0.26 + sway * 0.14;
      t.hipR = 0.26 - sway * 0.14;
      t.kneeL = -0.52;
      t.kneeR = -0.52;
      t.ankleL = 0.26;
      t.ankleR = 0.26;
      t.shoulderL = 0.75 + wave * 0.2;
      t.shoulderR = 0.75 - wave * 0.2;
      t.outL = -0.78 - wave * 0.24;
      t.outR = 0.78 + wave * 0.24;
      t.elbowL = 0.76 + sway * 0.1;
      t.elbowR = 0.76 - sway * 0.1;
      t.headX = -0.1;
      t.headY = sway * 0.08;
    } else if (this.isGK && speed < 0.4) {
      // Goalkeeper ready crouch.
      t.bodyLean = 0.17;
      t.bob = -0.045;
      t.hipL = 0.24;
      t.hipR = 0.24;
      t.kneeL = -0.5;
      t.kneeR = -0.5;
      t.ankleL = 0.25;
      t.ankleR = 0.25;
      t.shoulderL = 0.55;
      t.shoulderR = 0.55;
      t.outL = -0.6;
      t.outR = 0.6;
      t.elbowL = 0.7;
      t.elbowR = 0.7;
      t.headX = -0.1;
    } else if (speed > 0.22) {
      // Run / jog / sprint cycle.
      const s = Math.sin(this.phase);
      const stride = 0.55 + 0.4 * amp;
      const bend = 0.5 + 0.62 * amp;
      t.hipL = s * stride;
      t.hipR = -s * stride;
      t.kneeL = -(0.12 + 0.9 * Math.max(0, -s)) * bend;
      t.kneeR = -(0.12 + 0.9 * Math.max(0, s)) * bend;
      t.ankleL = -(t.hipL + t.kneeL) * 0.85;
      t.ankleR = -(t.hipR + t.kneeR) * 0.85;
      t.shoulderL = -s * stride * 0.75;
      t.shoulderR = s * stride * 0.75;
      t.elbowL = 0.3 + 0.48 * amp + Math.max(0, -s) * 0.15;
      t.elbowR = 0.3 + 0.48 * amp + Math.max(0, s) * 0.15;
      t.outL = -0.1;
      t.outR = 0.1;
      t.bodyLean = 0.03 + 0.14 * amp;
      t.bodyBank = this.bank;
      t.twist = -s * 0.09 * amp;
      t.bob = Math.abs(Math.sin(this.phase)) * 0.032 * amp;
      t.headY = s * 0.03 * amp;
      t.headX = -t.bodyLean * 0.4;
    } else {
      // Idle breathing + weight shift.
      const br = Math.sin(this.time * 1.8);
      t.bodyLean = 0.02 + br * 0.006;
      t.bob = br * 0.006;
      t.bodyBank = this.bank * 0.35;
      t.hipL = 0.02;
      t.hipR = 0.02;
      t.kneeL = -0.08;
      t.kneeR = -0.08;
      t.ankleL = 0.06;
      t.ankleR = 0.06;
      t.shoulderL = 0.04;
      t.shoulderR = -0.04;
      t.elbowL = 0.25;
      t.elbowR = 0.25;
      t.outL = -0.08;
      t.outR = 0.08;
      t.headY = Math.sin(this.time * 0.5) * 0.18;
      t.headX = 0;
    }

    if (this.glbReady) {
      this.updateGLBAnimation(dt, speed);
      // The somersault rotates the visible GLB body around the hips.
      if (this.glbFlip) {
        this.glbFlip.position.y = 0.93 + this.flipLift;
        this.glbFlip.rotation.x = this.flipAngle;
      }
    } else {
      // Blend toward the target pose.
      const k = fast ? 24 : 14;
      const a = 1 - Math.exp(-k * dt);
      for (const key in t) {
        this.cur[key] += (t[key] - this.cur[key]) * a;
      }
      this.applyPose();
    }
    this.updateShadow();

    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.facing;
    this.shadow.position.set(this.pos.x, 0.02, this.pos.z);
    this.indicator.position.set(this.pos.x, 0.045, this.pos.z);
    const showActive = this.active && this.showMarker;
    this.indicator.visible = showActive;
    this.marker.visible = showActive;
    if (showActive) {
      const pulse = 1 + Math.sin(this.time * 5) * 0.06;
      this.indicator.scale.set(pulse, pulse, 1);
      this.indicator.material.opacity = 0.72 + Math.sin(this.time * 5) * 0.18;
      this.marker.position.y = 2.18 + Math.sin(this.time * 4) * 0.08;
      this.marker.rotation.y += dt * 2;
    }
    this.prevSpeed = speed;
  }

  applyPose() {
    const p = this.cur;
    this.body.position.y = 0.93 + p.bob + this.flipLift;
    this.body.rotation.x = p.bodyBank;
    this.body.rotation.z = -p.bodyLean - this.flipAngle;
    this.torso.rotation.y = p.twist;
    this.head.rotation.y = p.headY;
    this.head.rotation.x = p.headX;

    this.hipL.rotation.z = p.hipL;
    this.kneeL.rotation.z = p.kneeL;
    this.footL.rotation.z = p.ankleL;
    this.hipR.rotation.z = p.hipR;
    this.kneeR.rotation.z = p.kneeR;
    this.footR.rotation.z = p.ankleR;

    this.shoulderL.rotation.z = p.shoulderL;
    this.shoulderL.rotation.x = p.outL;
    this.elbowL.rotation.z = p.elbowL;
    this.shoulderR.rotation.z = p.shoulderR;
    this.shoulderR.rotation.x = p.outR;
    this.elbowR.rotation.z = p.elbowR;
  }

  updateShadow() {
    if (!this.shadow) return;
    if (this.flipLift > 0.01) {
      const s = clamp(1 - this.flipLift * 0.42, 0.5, 1);
      this.shadow.scale.set(s, s, 1);
      this.shadow.material.opacity = 0.22 * (1 - Math.min(0.72, this.flipLift * 0.65));
    } else {
      this.shadow.scale.set(1, 1, 1);
      this.shadow.material.opacity = 0.22;
    }
  }

  faceKick(dx, dz) {
    if (Math.hypot(dx, dz) < 0.001) return;
    this.targetFacing = Math.atan2(-dz, dx);
    this.facing = this.targetFacing;
    this.root.rotation.y = this.facing;
  }

  kick(power = 1, onImpact = null) {
    this.kickT = 0.34;
    this.kickPower = clamp(power, 0.3, 1.15);

    if (this.glbReady && this.actions.Kick) {
      this.diveAction = null;
      this.kickAction = this.playOneShot('Kick', 0.1);
      this.pendingImpact = onImpact
        ? { time: KICK_IMPACT_SECONDS, cb: onImpact, fired: false }
        : null;
      return;
    }

    // Procedural fallback: launch on the same tick as before.
    if (onImpact) onImpact();
  }

  trap() {
    this.trapT = 0.22;
  }

  slide() {
    let sx = this.vel.x;
    let sz = this.vel.z;
    if (Math.hypot(sx, sz) < 1) {
      const f = this.forward();
      sx = f.x * 4;
      sz = f.z * 4;
    }
    this.slideVX = sx * 1.12;
    this.slideVZ = sz * 1.12;
    this.slideT = 0.62;
  }

  dive(dir) {
    this.diveDir = dir >= 0 ? 1 : -1;
    this.diveVZ = this.diveDir * 5.4;
    this.diveT = 0.85;

    if (this.glbReady) {
      this.kickAction = null;
      this.pendingImpact = null;
      // The clip tilts the body to its local right.  Pick the mirrored clip
      // when the keeper is facing the other way.
      const localRightSign = Math.cos(this.facing) >= 0 ? 1 : -1;
      const rightDive = this.diveDir * localRightSign > 0;
      this.diveAction = this.playOneShot(rightDive ? 'Dive' : 'DiveLeft', 0.08);
    }
  }

  celebrate(duration = 4.0, targetX = null, targetZ = null) {
    this.celebrateT = duration;
    this.celebrateTotal = duration;
    this.celebrateElapsed = 0;
    this.celebrateRun = Math.min(2.0, duration * 0.5);
    this.celebrateFlip = 0.82;
    this.celebrateFlipStarted = false;
    this.flipT = 0;
    this.flipAngle = 0;
    this.flipLift = 0;
    // Sprint toward the attacking corner nearest this player, unless an
    // explicit corner slot was supplied by the team celebration.
    if (targetX !== null && targetZ !== null) {
      this.celebrateX = targetX;
      this.celebrateZ = targetZ;
    } else {
      const attackX = this.isHome ? PITCH.HL : -PITCH.HL;
      const side = Math.abs(this.pos.z) < 2
        ? (Math.random() < 0.5 ? -1 : 1)
        : Math.sign(this.pos.z);
      this.celebrateX = attackX - Math.sign(attackX) * 3;
      this.celebrateZ = side * (PITCH.HW - 3);
    }
    this.gkReady = false;
  }

  // Sprint toward the corner for the first part of the celebration.
  updateCelebration(dt) {
    const elapsed = this.celebrateTotal - this.celebrateT;
    this.celebrateElapsed = elapsed;
    if (this.celebrateFlipStarted) {
      this.vel.set(0, 0, 0);
      return;
    }
    const dx = this.celebrateX - this.pos.x;
    const dz = this.celebrateZ - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (elapsed < this.celebrateRun && d > 1.0) {
      // Sprint at a shade above normal top speed.
      const sp = Math.min(this.maxSpeed * 1.22, d / Math.max(dt, 0.016));
      this.vel.x = (dx / d) * sp;
      this.vel.z = (dz / d) * sp;
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.clampToPitch();
      this.targetFacing = Math.atan2(-this.vel.z, this.vel.x);
    } else {
      this.vel.set(0, 0, 0);
      this.celebrateFlipStarted = true;
      this.somersault(this.celebrateFlip);
    }
  }

  somersault(duration = 0.82) {
    this.flipT = duration;
    this.flipDur = duration;
    this.flipAngle = 0;
    this.flipLift = 0;
  }

  // Missed penalty: drop to one knee, head down, hands slumped.
  dejected(duration = 2.4) {
    this.celebrateT = 0;
    this.vel.set(0, 0, 0);
    if (this.glbReady && this.actions.Dejected) {
      this.kickAction = null;
      this.diveAction = null;
      this.pendingImpact = null;
      this.dejectedAction = this.playOneShot('Dejected', 0.2);
      this.dejectedDur = duration;
    } else {
      this.stunT = Math.max(this.stunT, 1.2);
    }
  }

  stumble() {
    this.stunT = 0.45;
  }

  setDetail(full) {
    this.detailFull = full;
    for (const m of this.detailMeshes) m.visible = full;
  }

  setActive(on) {
    this.active = on;
    this.indicator.visible = on;
    this.marker.visible = on;
    if (on) this.setDetail(true);
  }

  forward() {
    return new THREE.Vector3(Math.cos(this.facing), 0, -Math.sin(this.facing));
  }

  right() {
    return new THREE.Vector3(-Math.sin(this.facing), 0, -Math.cos(this.facing));
  }

  dispose() {
    this.disposed = true;
    if (this.mixer) {
      this.mixer.stopAllAction();
      if (this.glbRoot) this.mixer.uncacheRoot(this.glbRoot);
      this.mixer = null;
    }
    for (const mat of this.ownedMaterials) {
      if (mat && mat.dispose) mat.dispose();
    }
    this.ownedMaterials.length = 0;
    this.scene.remove(this.root);
    this.scene.remove(this.shadow);
    this.scene.remove(this.indicator);
    this.shadow.material.dispose();
    this.indicator.material.dispose();
    this.marker.material.dispose();
  }
}

// ---------------------------------------------------------------------------
// Team factory
// ---------------------------------------------------------------------------
export function createTeam(scene, teamData, teamIndex, formation) {
  const players = [];
  for (let i = 0; i < 11; i++) {
    const role = formation.roles[i];
    const [x, z] = formation.pos[i];
    const p = new Player(scene, {
      teamIndex,
      index: i,
      role,
      group: role === 'GK' ? 'GK'
        : (['RB', 'CB', 'LB', 'WB'].includes(role) ? 'DEF'
          : (['RW', 'LW', 'ST', 'CF', 'WG'].includes(role) ? 'ATT' : 'MID')),
      kit: teamData,
      name: i === 0 ? 'GK' : `${teamData.short} ${i}`,
    });
    p.reset(x, z);
    players.push(p);
  }
  return players;
}
