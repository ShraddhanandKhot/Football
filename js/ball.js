import * as THREE from '../vendor/three.module.js';
import { PITCH, MATCH } from './config.js?v=31';

// ---------------------------------------------------------------------------
// Ball: dribble attach, ballistic flight, collisions, goal / out detection.
// ---------------------------------------------------------------------------

function makeBallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f3f3ee';
  g.fillRect(0, 0, c.width, c.height);

  // Subtle panel shading.
  g.strokeStyle = 'rgba(0,0,0,.10)';
  g.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.arc((i % 4) * 128 + 64, i < 4 ? 64 : 192, 46, 0, Math.PI * 2);
    g.stroke();
  }

  const penta = (cx, cy, r, rot = 0) => {
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
  };

  g.fillStyle = '#161616';
  const spots = [
    [42, 48], [148, 92], [256, 42], [364, 96], [470, 48],
    [92, 196], [206, 158], [318, 208], [430, 170], [10, 132],
    [500, 210], [256, 250],
  ];
  for (const [x, y] of spots) penta(x, y, 25, Math.random() * Math.PI);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Ball {
  constructor(scene) {
    this.scene = scene;
    this.radius = MATCH.ballR;
    this.pos = new THREE.Vector3(0, this.radius, 0);
    this.vel = new THREE.Vector3();
    this.spin = 0;
    this.owner = null;
    this.lastTouch = null;
    this.passTarget = null;
    this.live = true;
    this.prevX = 0;
    this.prevZ = 0;
    this.saveCd = 0;
    this.ignore = null;
    this.ignoreT = 0;
    this.trailPts = [];
    this.trailTimer = 0;

    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.radius, 24, 16),
      new THREE.MeshStandardMaterial({
        map: makeBallTexture(), roughness: 0.38, metalness: 0.05,
      })
    );
    this.mesh.position.copy(this.pos);
    scene.add(this.mesh);

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(this.radius * 1.35, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.021;
    scene.add(this.shadow);

    // Shot trail.
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
    this.trail = new THREE.Line(this.trailGeo, new THREE.LineBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false,
    }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    scene.add(this.trail);
  }

  reset(x = 0, z = 0) {
    this.owner = null;
    this.lastTouch = null;
    this.passTarget = null;
    this.live = true;
    this.spin = 0;
    this.ignore = null;
    this.ignoreT = 0;
    this.vel.set(0, 0, 0);
    this.pos.set(x, this.radius, z);
    this.prevX = x;
    this.prevZ = z;
    this.trailPts.length = 0;
    this.trail.visible = false;
    this.updateVisual();
  }

  attach(player) {
    this.owner = player;
    this.passTarget = null;
    this.vel.set(0, 0, 0);
    this.spin = 0;
    this.pos.y = this.radius;
    this.lastTouch = player;
  }

  kick(dx, dz, power, loft = 0, spin = 0, kicker = null) {
    const len = Math.hypot(dx, dz) || 1;
    this.owner = null;
    this.passTarget = null;
    this.vel.set((dx / len) * power, loft, (dz / len) * power);
    this.spin = spin;
    this.pos.y = Math.max(this.pos.y, this.radius + 0.02);
    if (kicker) {
      this.lastTouch = kicker;
      this.ignore = kicker;
      this.ignoreT = 0.22;
    }
  }

  speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  updateVisual() {
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += this.vel.z * 0.004;
    this.mesh.rotation.z -= this.vel.x * 0.004;
    this.shadow.position.set(this.pos.x, 0.021, this.pos.z);
    const h = Math.max(0, this.pos.y - this.radius);
    const s = Math.max(0.55, 1 - h * 0.12);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = Math.max(0.05, 0.28 - h * 0.02);
  }

  updateTrail(dt) {
    const sp = this.speed();
    this.trail.visible = sp > 13 && !this.owner;
    if (!this.trail.visible) return;
    this.trailTimer += dt;
    if (this.trailTimer < 0.018) return;
    this.trailTimer = 0;
    this.trailPts.push({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
    if (this.trailPts.length > 24) this.trailPts.shift();
    const arr = this.trailGeo.attributes.position.array;
    for (let i = 0; i < 24; i++) {
      const p = this.trailPts[Math.min(i, this.trailPts.length - 1)] || this.pos;
      arr[i * 3] = p.x;
      arr[i * 3 + 1] = p.y;
      arr[i * 3 + 2] = p.z;
    }
    this.trailGeo.attributes.position.needsUpdate = true;
  }

  update(dt, players, cb) {
    this.saveCd = Math.max(0, this.saveCd - dt);
    if (this.ignoreT > 0) {
      this.ignoreT = Math.max(0, this.ignoreT - dt);
      if (this.ignoreT === 0) this.ignore = null;
    }

    if (this.owner) {
      const o = this.owner;
      const f = o.forward();
      const r = o.right();
      // Ball touches are synced to the run cycle.
      const push = 0.55 + Math.sin(o.phase * 1.25) * 0.07;
      const tx = o.pos.x + f.x * push + r.x * 0.1;
      const tz = o.pos.z + f.z * push + r.z * 0.1;
      const k = 1 - Math.exp(-17 * dt);
      this.pos.x += (tx - this.pos.x) * k;
      this.pos.z += (tz - this.pos.z) * k;
      this.pos.y = this.radius + Math.abs(Math.sin(o.phase * 1.25)) * 0.04;
      this.vel.copy(o.vel);
      this.updateVisual();
      this.updateTrail(dt);
      return;
    }

    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.prevX = this.pos.x;
      this.prevZ = this.pos.z;

      this.vel.y -= MATCH.gravity * h;
      const drag = Math.exp(-0.16 * h);
      this.vel.x *= drag;
      this.vel.z *= drag;

      if (Math.abs(this.spin) > 0.02) {
        const a = this.spin * h * 0.9;
        const c = Math.cos(a), si = Math.sin(a);
        const vx = this.vel.x * c - this.vel.z * si;
        const vz = this.vel.x * si + this.vel.z * c;
        this.vel.x = vx;
        this.vel.z = vz;
        this.spin *= Math.exp(-0.75 * h);
      }

      this.pos.x += this.vel.x * h;
      this.pos.z += this.vel.z * h;
      this.pos.y += this.vel.y * h;

      if (this.pos.y < this.radius) {
        this.pos.y = this.radius;
        if (this.vel.y < 0) this.vel.y = -this.vel.y * 0.46;
        if (Math.abs(this.vel.y) < 0.55) this.vel.y = 0;
        const fr = Math.exp(-1.5 * h);
        this.vel.x *= fr;
        this.vel.z *= fr;
      }

      this.collidePlayers(players, cb);
      this.collidePosts(cb);

      if (this.checkGoal(cb)) return;
      if (this.checkOut(cb)) return;
    }

    this.updateVisual();
    this.updateTrail(dt);
  }

  collidePlayers(players, cb) {
    for (const p of players) {
      if (p === this.owner) continue;
      if (p === this.ignore && this.ignoreT > 0) continue;
      const dx = this.pos.x - p.pos.x;
      const dz = this.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const minD = this.radius + 0.42;
      if (d >= minD || this.pos.y > 1.9) continue;

      const nx = d > 0.0001 ? dx / d : 1;
      const nz = d > 0.0001 ? dz / d : 0;
      const sp = this.speed();

      // Goalkeeper: catch slow/central shots, parry the powerful ones.
      const gkReach = p.saveReach || 0.95;
      if (p.isGK && sp > 7 && this.saveCd <= 0 && d < this.radius + gkReach) {
        this.saveCd = 0.5;
        p.dive(Math.sign(nz) || 1);
        if (sp < 16 && Math.random() < 0.7) {
          this.attach(p);
          cb.onSave && cb.onSave(p);
          return;
        }
        const away = Math.atan2(nz, nx);
        const outX = Math.cos(away) * (12 + Math.random() * 6);
        const outZ = Math.sin(away) * (9 + Math.random() * 6);
        this.vel.set(outX, 4 + Math.random() * 3, outZ);
        this.spin = (Math.random() - 0.5) * 0.6;
        this.pos.x = p.pos.x + nx * (minD + 0.2);
        this.pos.z = p.pos.z + nz * (minD + 0.2);
        this.lastTouch = p;
        cb.onSave && cb.onSave(p);
        return;
      }

      // Normal body deflection.
      this.pos.x = p.pos.x + nx * (minD + 0.01);
      this.pos.z = p.pos.z + nz * (minD + 0.01);
      const vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) {
        this.vel.x -= 1.45 * vn * nx;
        this.vel.z -= 1.45 * vn * nz;
      }
      this.lastTouch = p;
    }
  }

  collidePosts(cb) {
    for (const side of [-1, 1]) {
      const gx = side * PITCH.HL;
      const hw = PITCH.goalW / 2;
      // Posts.
      for (const pz of [-hw, hw]) {
        const dx = this.pos.x - gx;
        const dz = this.pos.z - pz;
        const d = Math.hypot(dx, dz);
        const minD = this.radius + 0.075;
        if (d < minD && this.pos.y < PITCH.goalH + 0.1) {
          const nx = d > 0.0001 ? dx / d : 1;
          const nz = d > 0.0001 ? dz / d : 0;
          this.pos.x = gx + nx * minD;
          this.pos.z = pz + nz * minD;
          const vn = this.vel.x * nx + this.vel.z * nz;
          if (vn < 0) {
            this.vel.x -= 1.7 * vn * nx;
            this.vel.z -= 1.7 * vn * nz;
          }
          this.vel.multiplyScalar(0.9);
          cb.onPost && cb.onPost();
          return;
        }
      }
      // Crossbar.
      if (Math.abs(this.pos.x - gx) < this.radius + 0.075 &&
          Math.abs(this.pos.z) < hw &&
          Math.abs(this.pos.y - PITCH.goalH) < this.radius + 0.075) {
        this.vel.y = -Math.abs(this.vel.y) * 0.6;
        this.vel.x *= 0.8;
        cb.onPost && cb.onPost();
        return;
      }
    }
  }

  checkGoal(cb) {
    const hw = PITCH.goalW / 2 - 0.02;
    if (this.prevX < PITCH.HL && this.pos.x >= PITCH.HL &&
        Math.abs(this.pos.z) < hw && this.pos.y < PITCH.goalH) {
      cb.onGoal && cb.onGoal(0);
      return true;
    }
    if (this.prevX > -PITCH.HL && this.pos.x <= -PITCH.HL &&
        Math.abs(this.pos.z) < hw && this.pos.y < PITCH.goalH) {
      cb.onGoal && cb.onGoal(1);
      return true;
    }
    return false;
  }

  checkOut(cb) {
    if (Math.abs(this.pos.z) > PITCH.HW + this.radius) {
      cb.onOut && cb.onOut('sideline', this.pos.clone(), this.lastTouch);
      return true;
    }
    if (Math.abs(this.pos.x) > PITCH.HL + this.radius) {
      cb.onOut && cb.onOut('goalline', this.pos.clone(), this.lastTouch);
      return true;
    }
    return false;
  }
}
