// ---------------------------------------------------------------------------
// Procedural WebAudio — no external sound files.
// ---------------------------------------------------------------------------
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.rainGain = null;
    this.rainWanted = false;
    this.muted = false;
    this.noiseBuf = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);

    // 2 s of white noise, reused for crowd / impacts.
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // Ambient crowd bed.
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.038;
    src.connect(lp).connect(this.crowdGain).connect(this.master);
    src.start();

    // Rain bed (kept silent until a rainy match starts).
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const rainLp = this.ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 6500;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = this.rainWanted ? 0.05 : 0.0001;
    rainSrc.connect(hp).connect(rainLp).connect(this.rainGain).connect(this.master);
    rainSrc.start();
  }

  setRain(on) {
    this.rainWanted = on;
    if (!this.rainGain) return;
    const t = this.now();
    const g = this.rainGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(on ? 0.05 : 0.0001, t + 0.7);
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  tone(freq, dur, type = 'sine', gain = 0.15, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.now() + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, gain = 0.12, freq = 1200, type = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const t = this.now() + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  kick(power = 1) {
    const p = Math.min(1.4, power);
    this.noise(0.07, 0.14 * p, 2400, 'bandpass');
    this.tone(120, 0.13, 'sine', 0.24 * p, 42);
    this.tone(230, 0.05, 'triangle', 0.08 * p, 90);
  }

  pass() {
    this.noise(0.05, 0.06, 1800, 'bandpass');
    this.tone(180, 0.07, 'sine', 0.09, 80);
  }

  tackle() {
    this.noise(0.12, 0.12, 500, 'lowpass');
    this.tone(80, 0.1, 'sine', 0.12, 40);
  }

  save() {
    this.noise(0.09, 0.13, 3000, 'highpass');
    this.tone(300, 0.08, 'square', 0.05, 120);
  }

  post() {
    this.tone(1320, 0.35, 'sine', 0.12, 980);
    this.tone(660, 0.3, 'triangle', 0.05, 500);
  }

  whistle(long = false) {
    if (!this.ctx) return;
    const dur = long ? 0.9 : 0.38;
    const t = this.now();
    for (const [f, g] of [[2350, 0.09], [2470, 0.05]]) {
      const o = this.ctx.createOscillator();
      const gg = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 1.03, t + 0.08);
      o.frequency.linearRampToValueAtTime(f * 0.99, t + dur);
      gg.gain.setValueAtTime(0.0001, t);
      gg.gain.exponentialRampToValueAtTime(g, t + 0.02);
      gg.gain.setValueAtTime(g, t + dur - 0.06);
      gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gg).connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    this.noise(dur, 0.025, 2600, 'bandpass');
  }

  goal() {
    if (!this.ctx) return;
    this.whistle(false);
    // Crowd swell.
    const t = this.now();
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + 3);
    // Horns.
    this.tone(196, 0.7, 'sawtooth', 0.06, 196, 0.05);
    this.tone(294, 0.7, 'sawtooth', 0.045, 294, 0.05);
    this.tone(392, 0.55, 'triangle', 0.05, 392, 0.18);
  }

  crowdUp(amount = 0.1) {
    if (!this.crowdGain) return;
    const t = this.now();
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, t);
    this.crowdGain.gain.linearRampToValueAtTime(amount, t + 0.4);
    this.crowdGain.gain.linearRampToValueAtTime(0.038, t + 4);
  }

  ui() {
    this.tone(760, 0.05, 'sine', 0.06, 620);
  }

  countdown(go = false) {
    this.tone(go ? 880 : 520, go ? 0.18 : 0.08, 'square', 0.05, go ? 1100 : 520);
  }
}
