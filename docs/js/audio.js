// Procedural sound effects via WebAudio — no audio files needed.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      const now = performance.now();
      if (!this._lastResume || now - this._lastResume > 1500) { this._lastResume = now; this.ctx.resume(); }
    }
    return true;
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }
  tone(freq, dur, type = 'square', vol = 0.2, slideTo = null, delay = 0) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, vol = 0.25, freq = 800, delay = 0) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }
  click() { this.tone(700, 0.07, 'square', 0.12); }
  jump() { this.tone(280, 0.18, 'sine', 0.22, 620); }
  land() { this.noise(0.09, 0.16, 500); this.tone(120, 0.08, 'sine', 0.12, 70); }
  bounce() { this.tone(180, 0.35, 'sine', 0.3, 900); this.tone(90, 0.3, 'triangle', 0.15, 300); }
  gem(streak = 1) {
    // Pitch climbs with your gem streak — dangerously satisfying.
    const mul = 1 + Math.min(Math.max(streak - 1, 0), 12) * 0.055;
    this.tone(1180 * mul, 0.12, 'sine', 0.2);
    this.tone(1760 * mul, 0.22, 'sine', 0.18, null, 0.07);
  }
  step() { this.noise(0.05, 0.045, 700); }
  dash() { this.tone(220, 0.28, 'sawtooth', 0.08, 980); this.noise(0.3, 0.12, 2200); }
  thud() { this.tone(72, 0.28, 'sine', 0.35, 38); this.noise(0.22, 0.2, 420); }
  milestone() { [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.16, null, i * 0.07)); }
  checkpoint() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.2, null, i * 0.09)); }
  death() { this.tone(420, 0.5, 'sawtooth', 0.22, 60); this.noise(0.4, 0.3, 900); }
  lavaSplash() { this.noise(0.5, 0.35, 1400); this.tone(300, 0.45, 'sine', 0.2, 50); }
  sinkCreak() { this.tone(140, 0.16, 'sawtooth', 0.05, 90); }
  fireball() { this.noise(0.25, 0.12, 2000); this.tone(500, 0.2, 'sawtooth', 0.06, 200); }
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.22, null, i * 0.13)); }

  // ---- generative background music: bass pulse + pentatonic plucks ----
  _note(freq, t, dur, type, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _playStep(step, t) {
    const roots = [110, 87.31, 130.81, 98]; // Am F C G
    const root = roots[Math.floor(step / 16) % 4];
    const s16 = step % 16;
    if (s16 % 4 === 0) this._note(root, t, 0.5, 'sine', 0.15);
    if (s16 === 8) this._note(root * 1.5, t, 0.3, 'sine', 0.07);
    const scale = [1, 1.189, 1.335, 1.498, 1.782, 2, 2.378, 2.667];
    const pattern = [0, -1, 2, -1, 4, -1, 2, 1, 0, -1, 2, -1, 5, -1, 4, 2];
    const idx = pattern[s16];
    if (idx >= 0) this._note(root * 2 * scale[idx], t, 0.24, 'triangle', 0.065);
  }
  _scheduleMusic() {
    if (!this._musicOn) return;
    const eighth = 60 / 116 / 2;
    while (this._nextT < this.ctx.currentTime + 0.3) {
      this._playStep(this._step, this._nextT);
      this._nextT += eighth;
      this._step = (this._step + 1) % 64;
    }
  }
  startMusic() {
    if (!this.ensure() || this._musicOn) return;
    this._musicOn = true;
    this._step = 0;
    this._nextT = this.ctx.currentTime + 0.12;
    this._musicTimer = setInterval(() => this._scheduleMusic(), 90);
  }
}
export const sfx = new SoundBank();
