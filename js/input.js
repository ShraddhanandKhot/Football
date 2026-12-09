import * as THREE from '../vendor/three.module.js';
import { clamp } from './config.js?v=43';

// ---------------------------------------------------------------------------
// Pointer / touch / keyboard input. Drag = shoot, tap = move, RMB = pass.
// ---------------------------------------------------------------------------
export class Input {
  constructor(canvas, camera, cb) {
    this.canvas = canvas;
    this.camera = camera;
    this.cb = cb;
    this.enabled = false;
    this.keys = new Set();
    this.sprint = false;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.down = false;
    this.startX = 0;
    this.startY = 0;
    this.startT = 0;
    this.x = 0;
    this.y = 0;
    this.aim = {
      active: false,
      x: 0,
      y: 0,
      world: new THREE.Vector3(),
      power: 0,
    };
    this.moveTarget = null;
    this.hoverWorld = new THREE.Vector3();
    this.hoverValid = false;
    this.lastRight = 0;

    // Virtual joystick (touch): x = right, y = forward, both in [-1, 1].
    this.stick = { x: 0, y: 0, active: false };
    this.stickEl = null;
    this.stickKnob = null;

    this.bind();
    this.bindStick();
  }

  // -------------------------------------------------------------------------
  // Round touch joystick on the left. Drag the knob to steer the active
  // player; releasing it hands control back to the automatic movement.
  // -------------------------------------------------------------------------
  bindStick() {
    const el = document.getElementById('moveStick');
    if (!el) return;
    this.stickEl = el;
    this.stickKnob = document.getElementById('stickKnob');
    let pointerId = null;

    const update = (e) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const max = rect.width * 0.32;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      this.stick.x = clamp(dx / max, -1, 1);
      this.stick.y = clamp(-dy / max, -1, 1);
      const mag = Math.hypot(this.stick.x, this.stick.y);
      if (mag < 0.2) {
        this.stick.x = 0;
        this.stick.y = 0;
        this.stick.active = false;
      } else {
        this.stick.active = true;
      }
      if (this.stickKnob) {
        this.stickKnob.style.transform =
          `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
      }
    };

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      pointerId = e.pointerId;
      if (el.setPointerCapture) el.setPointerCapture(pointerId);
      this.cb.onAnyInput && this.cb.onAnyInput();
      update(e);
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      update(e);
    });

    const end = (e) => {
      if (pointerId !== null && e.pointerId !== pointerId) return;
      pointerId = null;
      this.resetStick();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  resetStick() {
    this.stick.x = 0;
    this.stick.y = 0;
    this.stick.active = false;
    if (this.stickKnob) this.stickKnob.style.transform = 'translate(-50%,-50%)';
  }

  // Camera-relative world direction for the joystick, or null when idle.
  stickVector() {
    if (!this.stick.active) return null;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.0001) return null;
    fwd.normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.y = 0;
    right.normalize();
    const v = new THREE.Vector3()
      .addScaledVector(fwd, this.stick.y)
      .addScaledVector(right, this.stick.x);
    if (v.lengthSq() < 0.0001) return null;
    return v.normalize();
  }

  bind() {
    const c = this.canvas;

    c.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.cb.onAnyInput && this.cb.onAnyInput();

      this.updateHover(e.clientX, e.clientY, e.pointerType);

      if (e.pointerType === 'mouse' && e.button === 2) {
        e.preventDefault();
        const now = performance.now();
        if (now - this.lastRight < 330) {
          this.lastRight = 0;
          this.cb.onLobPass && this.cb.onLobPass();
        } else {
          this.lastRight = now;
          this.cb.onPass && this.cb.onPass();
        }
        return;
      }
      if (e.button !== undefined && e.button !== 0) return;

      e.preventDefault();
      c.setPointerCapture && c.setPointerCapture(e.pointerId);
      this.down = true;
      this.cb.onAimStart && this.cb.onAimStart();
      this.startX = this.x = e.clientX;
      this.startY = this.y = e.clientY;
      this.startT = performance.now();
      this.aim.active = false;
      this.aim.x = e.clientX;
      this.aim.y = e.clientY;
      const p = this.raycast(e.clientX, e.clientY);
      if (p) this.aim.world.copy(p);
      this.aim.power = 0;
    });

    c.addEventListener('pointermove', (e) => {
      this.x = e.clientX;
      this.y = e.clientY;
      this.updateHover(e.clientX, e.clientY, e.pointerType);
      if (!this.enabled || !this.down) return;
      e.preventDefault();
      const dx = this.x - this.startX;
      const dy = this.y - this.startY;
      const d = Math.hypot(dx, dy);
      if (d > 7) this.aim.active = true;
      this.aim.x = this.x;
      this.aim.y = this.y;
      const p = this.raycast(this.x, this.y);
      if (p) this.aim.world.copy(p);
      this.aim.power = clamp(d / 170, 0, 1);
    });

    const finish = (e) => {
      if (!this.enabled || !this.down) return;
      this.down = false;
      e.preventDefault && e.preventDefault();
      const dx = this.x - this.startX;
      const dy = this.y - this.startY;
      const moved = Math.hypot(dx, dy);
      const dt = performance.now() - this.startT;

      if (this.aim.active && moved > 7) {
        const p = this.raycast(this.x, this.y);
        if (p) {
          this.cb.onShoot && this.cb.onShoot({
            x: p.x, z: p.z,
            power: clamp(moved / 170, 0.18, 1),
            screenUp: -dy,
            screenX: this.x,
            screenY: this.y,
          });
        }
      } else if (moved < 9 && dt < 500) {
        const p = this.raycast(this.startX, this.startY);
        if (p) this.cb.onTap && this.cb.onTap(p);
      }
      this.cb.onAimEnd && this.cb.onAimEnd();
      this.aim.active = false;
      this.aim.power = 0;
    };

    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', finish);
    c.addEventListener('pointerleave', () => { this.hoverValid = false; });
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprint = true;
      if (!this.enabled) return;
      if (e.code === 'Space') this.cb.onPass && this.cb.onPass();
      if (e.code === 'Tab' || e.code === 'KeyQ') {
        e.preventDefault();
        this.cb.onSwitch && this.cb.onSwitch();
      }
      if (e.code === 'Escape' || e.code === 'KeyP') this.cb.onPause && this.cb.onPause();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprint = false;
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sprint = false;
    });
  }

  updateHover(clientX, clientY, pointerType) {
    if (pointerType && pointerType !== 'mouse' && pointerType !== 'pen') {
      this.hoverValid = false;
      return;
    }
    const p = this.raycast(clientX, clientY);
    if (p) {
      this.hoverWorld.copy(p);
      this.hoverValid = true;
    } else {
      this.hoverValid = false;
    }
  }

  raycastGoal(clientX, clientY, planeX) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.ndc.set(nx, ny);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), planeX);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(plane, out);
    return hit ? out : null;
  }

  raycast(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.ndc.set(nx, ny);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(this.ground, out);
    return hit ? out : null;
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) {
      this.down = false;
      this.aim.active = false;
      this.keys.clear();
      this.sprint = false;
      this.resetStick();
    }
  }

  hasKeys() {
    return this.keys.has('KeyW') || this.keys.has('KeyA') ||
           this.keys.has('KeyS') || this.keys.has('KeyD') ||
           this.keys.has('ArrowUp') || this.keys.has('ArrowDown') ||
           this.keys.has('ArrowLeft') || this.keys.has('ArrowRight');
  }

  keyVector() {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.0001) fwd.set(1, 0, 0);
    fwd.normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.y = 0;
    right.normalize();

    let f = 0, r = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) r += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) r -= 1;
    const v = new THREE.Vector3()
      .addScaledVector(fwd, f)
      .addScaledVector(right, r);
    if (v.lengthSq() > 0.0001) v.normalize();
    return v;
  }
}
