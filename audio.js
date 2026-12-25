// Procedural Web Audio SFX — zero external files, 100% offline, original synthesis.
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
  }

  _tone(freq, endFreq, duration, type = "sine", gainPeak = 0.14) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  hit(combo = 1, isPerfect = false) {
    const pitch = Math.min(2.0, 1 + (combo - 1) * 0.045);
    this._tone(480 * pitch, 720 * pitch, 0.09, "triangle", isPerfect ? 0.18 : 0.12);
    if (isPerfect) {
      this._tone(880 * pitch, 1320 * pitch, 0.12, "sine", 0.09);
    }
  }

  goldHit() {
    this._tone(660, 1180, 0.14, "sine", 0.16);
    setTimeout(() => this._tone(990, 1520, 0.16, "triangle", 0.12), 55);
  }

  decoyPenalty() {
    this._tone(210, 95, 0.22, "sawtooth", 0.14);
  }

  miss() {
    this._tone(260, 190, 0.07, "sine", 0.05);
  }

  tick(final = false) {
    this._tone(final ? 880 : 520, final ? 1100 : 480, final ? 0.24 : 0.06, "triangle", final ? 0.16 : 0.07);
  }

  finish() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      setTimeout(() => this._tone(n, n * 1.02, 0.22, "triangle", 0.12), i * 85);
    });
  }
}
