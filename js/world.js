import * as THREE from '../vendor/three.module.js';
import { PITCH } from './config.js?v=40';

// ---------------------------------------------------------------------------
// Procedural stadium: pitch, goals, stands, ads, floodlights, sky.
// No external art. Everything is canvas textures and primitives.
// ---------------------------------------------------------------------------

const matCache = new Map();
function mat(color, rough = 0.85, metal = 0, emissive = 0x000000) {
  const key = `${color}|${rough}|${metal}|${emissive}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal,
      emissive, emissiveIntensity: emissive ? 0.6 : 0,
    }));
  }
  return matCache.get(key);
}

function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  return t;
}

// ---------------------------------------------------------------------------
// Pitch texture
// ---------------------------------------------------------------------------
function makePitchTexture() {
  const W = 2048, H = 1328;
  return canvasTex(W, H, (g) => {
    const sx = W / PITCH.L;
    const sz = H / PITCH.W;
    const X = (m) => (m + PITCH.HL) * sx;
    const Z = (m) => (m + PITCH.HW) * sz;

    // Base grass + mow stripes.
    g.fillStyle = '#2f8f43';
    g.fillRect(0, 0, W, H);
    const bands = 16;
    for (let i = 0; i < bands; i++) {
      g.fillStyle = i % 2 ? '#2a803c' : '#33984a';
      g.fillRect((i / bands) * W, 0, W / bands + 1, H);
    }
    // Soft centre light.
    const rg = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
    rg.addColorStop(0, 'rgba(255,255,255,.055)');
    rg.addColorStop(1, 'rgba(0,0,0,.10)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);

    // Grass speckle.
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.035)';
      g.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 3 + 1);
    }

    // Markings.
    g.strokeStyle = 'rgba(246,252,247,.92)';
    g.fillStyle = 'rgba(246,252,247,.92)';
    g.lineWidth = 4;
    g.lineCap = 'butt';

    const inset = 0.9;
    const left = X(-PITCH.HL + inset);
    const right = X(PITCH.HL - inset);
    const top = Z(-PITCH.HW + inset);
    const bottom = Z(PITCH.HW - inset);

    g.strokeRect(left, top, right - left, bottom - top);
    // Centre line + circle + spot.
    g.beginPath();
    g.moveTo(X(0), top);
    g.lineTo(X(0), bottom);
    g.stroke();
    g.beginPath();
    g.arc(X(0), Z(0), PITCH.circle * sx, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(X(0), Z(0), 5, 0, Math.PI * 2);
    g.fill();

    for (const side of [-1, 1]) {
      const goalX = X(side * PITCH.HL);
      const dir = side; // -1 left goal, +1 right goal
      // Penalty area.
      const boxNear = X(side * (PITCH.HL - PITCH.boxD));
      const boxTop = Z(-PITCH.boxW / 2);
      const boxH = PITCH.boxW * sz;
      g.strokeRect(Math.min(goalX, boxNear), boxTop, Math.abs(goalX - boxNear), boxH);
      // Six-yard box.
      const sixNear = X(side * (PITCH.HL - PITCH.sixD));
      const sixTop = Z(-PITCH.sixW / 2);
      const sixH = PITCH.sixW * sz;
      g.strokeRect(Math.min(goalX, sixNear), sixTop, Math.abs(goalX - sixNear), sixH);
      // Penalty spot.
      const spotX = X(side * (PITCH.HL - PITCH.spot));
      g.beginPath();
      g.arc(spotX, Z(0), 5, 0, Math.PI * 2);
      g.fill();
      // Penalty arc (outside the box).
      g.save();
      g.beginPath();
      g.rect(Math.min(goalX, boxNear), 0, Math.abs(goalX - boxNear), H);
      g.clip();
      g.beginPath();
      g.arc(spotX, Z(0), PITCH.circle * sx, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      // Goal line (thicker).
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(goalX, Z(-PITCH.goalW / 2 - 1));
      g.lineTo(goalX, Z(PITCH.goalW / 2 + 1));
      g.stroke();
      g.lineWidth = 4;
    }

    // Corner arcs.
    for (const sxSign of [-1, 1]) {
      for (const szSign of [-1, 1]) {
        const cx = X(sxSign * (PITCH.HL - inset));
        const cz = Z(szSign * (PITCH.HW - inset));
        g.beginPath();
        g.arc(cx, cz, 1.1 * sx, 0, Math.PI * 2);
        g.stroke();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Crowd texture
// ---------------------------------------------------------------------------
// One row of seated supporters on a transparent strip, tiled along the stand.
// 1024x160 px spans ~8 m wide and 1.32 m tall.
function makeCrowdRowTexture(seed) {
  const tex = canvasTex(1024, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    let s = seed * 7919 + 13;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const shirts = [
      '#243447', '#1c2530', '#33282a', '#3b3327', '#233a33', '#3f4a58',
      '#6e2b2b', '#2b4470', '#b8bcc2', '#c9a740', '#d5d5d5', '#5b4076',
      '#2f6f6a', '#8a5330', '#141414', '#5a5a5a', '#8f2f3f', '#344f7a',
    ];
    const skins = ['#f0c9a4', '#e7b78f', '#c68a5c', '#a86b3f', '#8d5a34', '#5e3a20'];
    const hairs = ['#120c08', '#2a1a10', '#4a3220', '#7a5a34', '#b98b4e', '#6a6a66'];

    // Seat row and shadow at the bottom of the strip.
    g.fillStyle = '#16212e';
    g.fillRect(0, h - 9, w, 9);
    const seatShade = g.createLinearGradient(0, h - 34, 0, h - 8);
    seatShade.addColorStop(0, 'rgba(10,16,24,0)');
    seatShade.addColorStop(1, 'rgba(10,16,24,.45)');
    g.fillStyle = seatShade;
    g.fillRect(0, h - 34, w, 26);

    const n = 16;
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.06) continue;
      const cx = (i + 0.5) * (w / n) + (rnd() - 0.5) * 9;
      const sc = 0.86 + rnd() * 0.28;
      const seatY = h - 5;
      const headY = seatY - 116 * sc;
      const shoulderY = seatY - 64 * sc;
      const skin = skins[(rnd() * skins.length) | 0];
      const shirt = shirts[(rnd() * shirts.length) | 0];

      // Soft shadow behind the body.
      g.fillStyle = 'rgba(8,12,18,.35)';
      g.beginPath();
      g.ellipse(cx, seatY - 24 * sc, 30 * sc, 42 * sc, 0, 0, Math.PI * 2);
      g.fill();

      // Torso.
      g.fillStyle = shirt;
      g.beginPath();
      g.moveTo(cx - 25 * sc, seatY);
      g.quadraticCurveTo(cx - 27 * sc, shoulderY - 8 * sc, cx, shoulderY);
      g.quadraticCurveTo(cx + 27 * sc, shoulderY - 8 * sc, cx + 25 * sc, seatY);
      g.closePath();
      g.fill();

      // A few arms up in celebration.
      if (rnd() < 0.1) {
        g.strokeStyle = shirt;
        g.lineWidth = 9 * sc;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(cx - 21 * sc, shoulderY + 6 * sc);
        g.lineTo(cx - 26 * sc, shoulderY - 30 * sc);
        g.moveTo(cx + 21 * sc, shoulderY + 6 * sc);
        g.lineTo(cx + 26 * sc, shoulderY - 30 * sc);
        g.stroke();
      }

      // Neck and head.
      g.fillStyle = skin;
      g.fillRect(cx - 5 * sc, headY + 11 * sc, 10 * sc, 13 * sc);
      g.beginPath();
      g.arc(cx, headY, 14 * sc, 0, Math.PI * 2);
      g.fill();
      // Hair.
      g.fillStyle = hairs[(rnd() * hairs.length) | 0];
      g.beginPath();
      g.arc(cx, headY - 3 * sc, 14 * sc, Math.PI * 1.02, Math.PI * 1.98);
      g.fill();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const crowdGeos = new Map();
function crowdGeometry(width) {
  const key = width.toFixed(1);
  if (crowdGeos.has(key)) return crowdGeos.get(key);
  const geo = new THREE.PlaneGeometry(width, 1.32);
  const uv = geo.attributes.uv;
  const repeat = Math.max(1, Math.round(width / 8));
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeat);
  crowdGeos.set(key, geo);
  return geo;
}

// ---------------------------------------------------------------------------
// Ad board texture
// ---------------------------------------------------------------------------
function makeAdTexture(text, bg, fg) {
  return canvasTex(512, 72, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = -h; i < w; i += 26) {
      g.beginPath();
      g.moveTo(i, h);
      g.lineTo(i + h, 0);
      g.lineTo(i + h + 8, 0);
      g.lineTo(i + 8, h);
      g.fill();
    }
    g.fillStyle = fg;
    g.font = 'italic 900 40px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

// ---------------------------------------------------------------------------
// Sponsor logo boards
// ---------------------------------------------------------------------------
// Real brand marks supplied in public/logos. The board is painted with a
// backdrop immediately, then repainted once the image decodes, so the world
// never waits on the network.
const sponsorTexCache = new Map();

function makeSponsorBoardTexture(key, url, draw) {
  if (sponsorTexCache.has(key)) return sponsorTexCache.get(key);

  const img = new Image();
  let ready = false;
  const tex = canvasTex(1024, 140, (g, w, h) => draw(g, w, h, null));
  const repaint = () => {
    if (!ready) return;
    const c = tex.image;
    draw(c.getContext('2d'), c.width, c.height, img);
    tex.needsUpdate = true;
  };
  img.onload = () => { ready = true; repaint(); };
  img.onerror = () => {}; // keep the painted fallback
  img.decoding = 'async';
  img.src = url;

  sponsorTexCache.set(key, tex);
  return tex;
}

function boardBackdrop(g, w, h, bg) {
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // Angled LED sheen, matching the text boards.
  g.fillStyle = 'rgba(255,255,255,.09)';
  for (let i = -h; i < w; i += 34) {
    g.beginPath();
    g.moveTo(i, h);
    g.lineTo(i + h, 0);
    g.lineTo(i + h + 10, 0);
    g.lineTo(i + 10, h);
    g.fill();
  }

  // Soft top highlight / bottom shadow for depth.
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,.16)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,.16)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
}

function drawContained(g, img, x, y, boxW, boxH) {
  const s = Math.min(boxW / img.width, boxH / img.height);
  const w = img.width * s;
  const h = img.height * s;
  g.drawImage(img, x + (boxW - w) / 2, y + (boxH - h) / 2, w, h);
}

function drawLockupLoop(g, w, h, img, count) {
  // Repeat the full logo lockup across the band, like a real LED ad loop.
  const logoH = h * 0.9;
  const slot = w / count;
  for (let i = 0; i < count; i++) {
    drawContained(g, img, i * slot + slot * 0.08, (h - logoH) / 2, slot * 0.84, logoH);
  }
}

function drawAdidasBoard(g, w, h, img) {
  boardBackdrop(g, w, h, '#f4f6f7');
  if (!img) {
    g.fillStyle = '#0b0b0b';
    g.font = `italic 900 ${Math.round(h * 0.5)}px "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('adidas', w / 2, h / 2 + 2);
    return;
  }
  drawLockupLoop(g, w, h, img, 4);
}

function drawMcdonaldsBoard(g, w, h, img) {
  boardBackdrop(g, w, h, '#d52b1e');
  if (!img) {
    g.fillStyle = '#ffc72c';
    g.font = `italic 900 ${Math.round(h * 0.5)}px "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText("McDonald's", w / 2, h / 2 + 2);
    return;
  }
  drawLockupLoop(g, w, h, img, 4);
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------
// Grid across a surface whose top edge runs (x1,y1) -> (x2,y2), spanning z1..z2.
function netSweep(x1, y1, x2, y2, z1, z2, nx, nz) {
  const pts = [];
  for (let i = 0; i <= nx; i++) {
    const t = i / nx;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    pts.push(x, y, z1, x, y, z2);
  }
  for (let j = 0; j <= nz; j++) {
    const z = z1 + (z2 - z1) * (j / nz);
    pts.push(x1, y1, z, x2, y2, z);
  }
  return pts;
}

function buildGoal(side) {
  const g = new THREE.Group();
  const hx = side * PITCH.HL;                    // goal line
  const bx = side * (PITCH.HL + PITCH.goalD);    // back of the net
  const hw = PITCH.goalW / 2;
  const h = PITCH.goalH;
  const R = 0.075;
  const groundY = 0.05;
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8f4, roughness: 0.45, metalness: 0.1,
    emissive: 0xffffff, emissiveIntensity: 0.12,
  });

  // Front uprights.
  for (const z of [-hw, hw]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 12), postMat);
    post.position.set(hx, h / 2, z);
    g.add(post);
  }

  // Crossbar: horizontal, running across the goal mouth (along Z).
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(R, R, PITCH.goalW + R * 2, 12), postMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(hx, h, 0);
  g.add(bar);

  // Back ground bar that anchors the net.
  const backBar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, PITCH.goalW + 0.1, 8), postMat);
  backBar.rotation.x = Math.PI / 2;
  backBar.position.set(bx, groundY, 0);
  g.add(backBar);

  // Side supports: top of each front post down to the back ground bar.
  const diagLen = Math.hypot(PITCH.goalD, h - groundY);
  for (const z of [-hw, hw]) {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, diagLen, 8), postMat);
    sup.position.set((hx + bx) / 2, (h + groundY) / 2, z);
    sup.rotation.z = side * Math.atan2(PITCH.goalD, h - groundY);
    g.add(sup);
  }

  const pts = [];
  // Sloped net from the crossbar back down to the ground bar.
  pts.push(...netSweep(hx, h, bx, groundY, -hw, hw, 4, 14));
  // Side panels: verticals under the slope plus horizontal lines.
  for (const z of [-hw, hw]) {
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      const x = hx + (bx - hx) * t;
      const yTop = h + (groundY - h) * t;
      pts.push(x, groundY, z, x, yTop, z);
    }
    for (let j = 1; j < 5; j++) {
      const y = h * (j / 5);
      const t = (h - y) / (h - groundY);
      const xEnd = hx + (bx - hx) * t;
      pts.push(hx, y, z, xEnd, y, z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const net = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.34, depthWrite: false,
  }));
  g.add(net);

  return g;
}

// ---------------------------------------------------------------------------
// Stands
// ---------------------------------------------------------------------------
function addStand(root, opts, crowdMats) {
  const { x, z, width, depth, height, rotY } = opts;

  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  root.add(grp);

  const wallMat = mat(0x22344a, 0.92, 0, 0x0b131c);
  const stepMat = mat(0x35495e, 0.9, 0, 0x0d1620);
  const railMat = mat(0xdbe8f5, 0.55);

  const base = 1.2;                 // front wall / first tier height
  const rows = 12;
  const rise = (height - base) / rows;
  const rowDepth = (depth - 1.2) / rows;

  // Front wall and rail.
  const front = new THREE.Mesh(new THREE.BoxGeometry(width, base, 0.6), wallMat);
  front.position.set(0, base / 2, depth / 2 - 0.3);
  grp.add(front);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.18), railMat);
  rail.position.set(0, base + 0.02, depth / 2 - 0.46);
  grp.add(rail);

  const crowdGeo = crowdGeometry(width);
  for (let i = 0; i < rows; i++) {
    const deckY = base + i * rise;
    const zFront = depth / 2 - 0.6 - i * rowDepth;

    // Concrete riser between tiers.
    const riser = new THREE.Mesh(new THREE.BoxGeometry(width, rise + 0.05, 0.34), stepMat);
    riser.position.set(0, deckY - rise / 2, zFront - 0.17);
    grp.add(riser);

    // Seated crowd on this tier.
    const crowd = new THREE.Mesh(crowdGeo, crowdMats[i % crowdMats.length]);
    crowd.position.set(0, deckY + 0.64, zFront - 0.55);
    grp.add(crowd);
  }

  // Back and side walls.
  const back = new THREE.Mesh(new THREE.BoxGeometry(width, height + 0.5, 0.8), wallMat);
  back.position.set(0, (height + 0.5) / 2, -depth / 2 + 0.4);
  grp.add(back);

  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.7, height, depth), wallMat);
    side.position.set(sx * (width / 2 - 0.35), height / 2, 0);
    grp.add(side);
  }
}

// ---------------------------------------------------------------------------
// Main build
// ---------------------------------------------------------------------------

function makeSkyTexture(mode) {
  return canvasTex(512, 512, (g, w, h) => {
    if (mode === 'night') {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#0a1424');
      grd.addColorStop(0.45, '#16263e');
      grd.addColorStop(0.78, '#223a52');
      grd.addColorStop(1, '#2c4a63');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);

      for (let i = 0; i < 340; i++) {
        const y = Math.random() * h * 0.72;
        const a = 0.18 + Math.random() * 0.72;
        const size = Math.random() < 0.07 ? 2 : 1;
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.fillRect(Math.random() * w, y, size, size);
      }

      const mx = 392, my = 96;
      const glow = g.createRadialGradient(mx, my, 6, mx, my, 58);
      glow.addColorStop(0, 'rgba(225,238,255,.5)');
      glow.addColorStop(1, 'rgba(225,238,255,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(mx, my, 58, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e6efff';
      g.beginPath(); g.arc(mx, my, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(175,195,225,.35)';
      g.beginPath(); g.arc(mx - 5, my - 4, 3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(mx + 6, my + 5, 2.2, 0, Math.PI * 2); g.fill();
    } else if (mode === 'rain') {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#3d4a55');
      grd.addColorStop(0.42, '#66747f');
      grd.addColorStop(0.76, '#8a969e');
      grd.addColorStop(1, '#aab3b8');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);

      for (let i = 0; i < 30; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h * 0.55;
        const rx = 40 + Math.random() * 110;
        const ry = 10 + Math.random() * 26;
        g.fillStyle = `rgba(42,52,62,${0.05 + Math.random() * 0.11})`;
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#184b86');
      grd.addColorStop(0.42, '#5aa7e0');
      grd.addColorStop(0.72, '#a9d8f4');
      grd.addColorStop(1, '#e8f6ff');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
  });
}

function makeRain(scene) {
  const COUNT = 720;
  const positions = new Float32Array(COUNT * 6);
  const drops = [];
  for (let i = 0; i < COUNT; i++) {
    const d = {
      x: (Math.random() - 0.5) * 90,
      y: Math.random() * 36,
      z: (Math.random() - 0.5) * 90,
      speed: 24 + Math.random() * 11,
    };
    drops.push(d);
    const b = i * 6;
    positions[b] = d.x;
    positions[b + 1] = d.y;
    positions[b + 2] = d.z;
    positions[b + 3] = d.x + 0.08;
    positions[b + 4] = d.y - 0.85;
    positions[b + 5] = d.z + 0.04;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rain = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color: 0xc3d8e8, transparent: true, opacity: 0.34, depthWrite: false })
  );
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  function update(dt, camera) {
    if (!rain.visible) return;
    rain.position.set(camera.position.x, 0, camera.position.z);
    const arr = geo.attributes.position.array;
    for (let i = 0; i < COUNT; i++) {
      const d = drops[i];
      d.y -= d.speed * dt;
      d.x += 1.1 * dt;
      d.z += 0.6 * dt;
      if (d.y < -1) {
        d.y = 34 + Math.random() * 4;
        d.x = (Math.random() - 0.5) * 90;
        d.z = (Math.random() - 0.5) * 90;
      }
      const b = i * 6;
      arr[b] = d.x;
      arr[b + 1] = d.y;
      arr[b + 2] = d.z;
      arr[b + 3] = d.x + 0.08;
      arr[b + 4] = d.y - 0.85;
      arr[b + 5] = d.z + 0.04;
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { rain, update };
}

export function buildWorld(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);

  // Sky dome with day / night / rain variants.
  const skyTextures = {
    day: makeSkyTexture('day'),
    night: makeSkyTexture('night'),
    rain: makeSkyTexture('rain'),
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTextures.day, side: THREE.BackSide, fog: false })
  );
  scene.add(sky);

  // Scene lights (created here so the condition switch can tune them).
  const lights = addWorldLights(scene);

  // Ground apron.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 180),
    mat(0x1b5228, 1)
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.03;
  root.add(apron);

  // Pitch.
  const pitchTex = makePitchTexture();
  pitchTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.L, PITCH.W),
    new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95, metalness: 0 })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0;
  root.add(pitch);

  // Goals.
  const goals = [buildGoal(-1), buildGoal(1)];
  goals.forEach((g) => root.add(g));

  // Stands.
  const crowdMats = [1, 2, 3, 4, 5, 6].map((v) => new THREE.MeshBasicMaterial({
    map: makeCrowdRowTexture(v),
    transparent: true,
    alphaTest: 0.4,
    side: THREE.FrontSide,
  }));
  const standOpts = [
    { x: 0, z: -45, width: 132, depth: 14, height: 9.5, rotY: 0 },
    { x: 0, z: 45, width: 132, depth: 14, height: 9.5, rotY: Math.PI },
    { x: 63, z: 0, width: 96, depth: 13, height: 9, rotY: -Math.PI / 2 },
    { x: -63, z: 0, width: 96, depth: 13, height: 9, rotY: Math.PI / 2 },
  ];
  for (const o of standOpts) addStand(root, o, crowdMats);

  // Advertising boards.
  const adData = [
    ['STRIKER ARENA', '#0a4fa8', '#ffffff'],
    ['PLAY BEAUTIFUL', '#0d5cc0', '#eaf4ff'],
    ['GOAL!', '#0a4fa8', '#ffd45a'],
    ['3D FOOTBALL', '#0d5cc0', '#ffffff'],
    ['KICK OFF', '#0a4fa8', '#c8ff4d'],
    ['MATCH DAY', '#0d5cc0', '#ffce7a'],
  ];
  const adTex = adData.map(([t, bg, fg]) => makeAdTexture(t, bg, fg));
  const sponsorAdidas = makeSponsorBoardTexture(
    'adidas', new URL('../public/logos/adidas.webp', import.meta.url).href, drawAdidasBoard
  );
  const sponsorMcd = makeSponsorBoardTexture(
    'mcdonalds', new URL('../public/logos/mcdonalds.webp', import.meta.url).href, drawMcdonaldsBoard
  );
  // Sponsor and house ads alternate around the ground.
  const adPool = [
    sponsorAdidas, adTex[0], sponsorMcd, adTex[1],
    sponsorAdidas, adTex[2], sponsorMcd, adTex[5],
  ];
  let adCursor = 0;
  const nextAd = () => adPool[adCursor++ % adPool.length];
  const adGeo = new THREE.PlaneGeometry(7.2, 0.95);
  const boards = [];
  const addBoard = (tex, x, z, rotY) => {
    const m = new THREE.Mesh(adGeo, new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x, 0.55, z);
    m.rotation.y = rotY;
    root.add(m);
    boards.push(m);
  };
  for (let i = 0; i < 4; i++) {
    const x = -24 + i * 16;
    addBoard(nextAd(), x, -PITCH.HW - 1.15, 0);
    addBoard(nextAd(), x, PITCH.HW + 1.15, Math.PI);
  }
  for (let i = 0; i < 3; i++) {
    const z = -20 + i * 20;
    addBoard(nextAd(), -PITCH.HL - 2.65, z, Math.PI / 2);
    addBoard(nextAd(), PITCH.HL + 2.65, z, -Math.PI / 2);
  }


  // Blue perimeter wall / advertising band, like the reference.
  const wallMat = mat(0x0d4a9c, 0.8);
  const trimMat = mat(0xeaf2ff, 0.55);
  const wallH = 1.25;
  const wallT = 0.22;
  function addWall(w, x, z, rotY) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, wallT), wallMat);
    wall.position.set(x, wallH / 2, z);
    wall.rotation.y = rotY;
    root.add(wall);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.08, wallT + 0.06), trimMat);
    trim.position.set(x, wallH + 0.02, z);
    trim.rotation.y = rotY;
    root.add(trim);
  }
  addWall(PITCH.L + 4.5, 0, -PITCH.HW - 1.35, 0);
  addWall(PITCH.L + 4.5, 0, PITCH.HW + 1.35, 0);
  addWall(PITCH.W + 4.5, -PITCH.HL - 2.9, 0, Math.PI / 2);
  addWall(PITCH.W + 4.5, PITCH.HL + 2.9, 0, Math.PI / 2);

  // Floodlights.
  const poleMat = mat(0x33414d, 0.75, 0.3);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 1.5, roughness: 0.4,
  });
  const nightLights = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 66, pz = sz * 48;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 26, 8), poleMat);
      pole.position.set(px, 13, pz);
      root.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.7, 0.5), lampMat);
      lamp.position.set(px, 26.2, pz);
      lamp.rotation.y = Math.atan2(-px, -pz);
      root.add(lamp);

      const spot = new THREE.SpotLight(0xfff2d0, 480, 240, 0.78, 0.65, 1.3);
      spot.position.set(px, 26.2, pz);
      spot.target.position.set(px * 0.08, 0, pz * 0.08);
      spot.visible = false;
      scene.add(spot.target);
      scene.add(spot);
      nightLights.push(spot);
    }
  }

  // Corner flags.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), mat(0xf2f2f2, 0.6));
      pole.position.set(sx * (PITCH.HL - 0.8), 0.75, sz * (PITCH.HW - 0.8));
      root.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.34),
        new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide })
      );
      flag.position.set(sx * (PITCH.HL - 0.8) - sx * 0.28, 1.28, sz * (PITCH.HW - 0.8));
      flag.rotation.y = Math.PI / 4;
      root.add(flag);
    }
  }

  const rainFx = makeRain(scene);

  // -------------------------------------------------------------------------
  // Day / night / rain environment switch
  // -------------------------------------------------------------------------
  const ENV = {
    day: {
      sky: 'day', bg: 0x8fd0ff, fog: 0xbfe3ff, fogNear: 170, fogFar: 380,
      pitchColor: 0xffffff, pitchRough: 0.95, pitchMetal: 0,
      crowd: 0xffffff, lamp: 0.18, exposure: 1.06,
      hemi: 1.15, hemiSky: 0xd8ecff, hemiGround: 0x2b6b39,
      sun: 2.35, sunColor: 0xfff2d8, fill: 0.45,
      ambient: 0.35, ambientColor: 0x3a5444, spots: false,
    },
    night: {
      sky: 'night', bg: 0x0b1626, fog: 0x15243a, fogNear: 130, fogFar: 360,
      pitchColor: 0x92a99a, pitchRough: 0.9, pitchMetal: 0,
      crowd: 0xb0c2d6, lamp: 3.4, exposure: 1.12,
      hemi: 1.0, hemiSky: 0x5a7fb0, hemiGround: 0x1a2a1e,
      sun: 1.15, sunColor: 0xd8e4ff, fill: 0.35,
      ambient: 0.85, ambientColor: 0x2a3d55, spots: true,
    },
    rain: {
      sky: 'rain', bg: 0x7c8892, fog: 0x8b979f, fogNear: 70, fogFar: 230,
      pitchColor: 0xc4cec4, pitchRough: 0.55, pitchMetal: 0.05,
      crowd: 0xc8d0d6, lamp: 0.12, exposure: 1.08,
      hemi: 1.5, hemiSky: 0xb8c4cc, hemiGround: 0x2f422c,
      sun: 2.0, sunColor: 0xd8dee2, fill: 0.4,
      ambient: 0.65, ambientColor: 0x4a5450, spots: false,
    },
  };

  function setCondition(mode) {
    const c = ENV[mode] || ENV.day;
    scene.background.setHex(c.bg);
    scene.fog.color.setHex(c.fog);
    scene.fog.near = c.fogNear;
    scene.fog.far = c.fogFar;

    sky.material.map = skyTextures[c.sky];
    sky.material.needsUpdate = true;

    pitch.material.color.setHex(c.pitchColor);
    pitch.material.roughness = c.pitchRough;
    pitch.material.metalness = c.pitchMetal;
    pitch.material.needsUpdate = true;

    for (const m of crowdMats) m.color.setHex(c.crowd);
    lampMat.emissiveIntensity = c.lamp;

    lights.hemi.intensity = c.hemi;
    lights.hemi.color.setHex(c.hemiSky);
    lights.hemi.groundColor.setHex(c.hemiGround);
    lights.sun.intensity = c.sun;
    lights.sun.color.setHex(c.sunColor);
    lights.fill.intensity = c.fill;
    lights.ambient.intensity = c.ambient;
    lights.ambient.color.setHex(c.ambientColor);

    renderer.toneMappingExposure = c.exposure;
    for (const l of nightLights) l.visible = !!c.spots;
    rainFx.rain.visible = mode === 'rain';
  }

  setCondition('day');

  return {
    root, pitch, goals, boards, sky, skyTextures, crowdMats, lampMat,
    lights, nightLights, rain: rainFx.rain, setCondition, updateRain: rainFx.update,
  };
}

export function addWorldLights(scene) {
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x2b6b39, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 2.35);
  sun.position.set(-55, 85, 38);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x9ccfff, 0.45);
  fill.position.set(50, 40, -30);
  scene.add(fill);

  const ambient = new THREE.AmbientLight(0x3a5444, 0.35);
  scene.add(ambient);

  return { hemi, sun, fill, ambient };
}
