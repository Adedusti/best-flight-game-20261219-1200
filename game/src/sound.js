// Skyward Post — synthesized sound. No audio files: the engine hum, ring
// chimes, warnings and landing fanfare are all WebAudio oscillators and
// filtered noise, started only after the player's first interaction.

window.Skyward = window.Skyward || {};
(() => {

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.windGain = null;
    this.muted = false;
    this.warningAt = 0;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  startEngine() {
    const ctx = this.ctx;
    // Two detuned saws through a low-pass: a puttering radial engine.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 58;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 117;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;

    // Amplitude putter at firing rate.
    const putter = ctx.createOscillator();
    putter.type = 'sine';
    putter.frequency.value = 29;
    const putterGain = ctx.createGain();
    putterGain.gain.value = 0.35;
    const putterDepth = ctx.createGain();
    putterDepth.gain.value = 0.35;
    putter.connect(putterDepth);
    putterDepth.connect(putterGain.gain);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(putterGain);
    putterGain.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
    putter.start();
    this.putter = putter;
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Pinkish noise: white noise through a one-pole low-pass.
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  // Continuous flight sound, driven by the model each frame.
  update(state) {
    if (!this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const flying = state.mode === 'playing' || state.mode === 'title';
    const throttle = state.plane.throttle;
    const rpm = 52 + throttle * 78;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    if (this.putter) this.putter.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0.012, t, 0.12);
    const wind = flying ? 0.015 + (state.plane.speed / 98) * 0.075 + Math.abs(state.windGust) * 0.004 : 0.004;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
  }

  tone({ freq, end, type = 'sine', dur = 0.25, gain = 0.18, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), start + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  noiseBurst({ dur = 0.3, gain = 0.3, freq = 300, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(start);
  }

  // One-shot event sounds, keyed by the engine's event names.
  play(event) {
    if (!this.ctx) return;
    switch (event.type) {
      case 'ring': {
        const base = 660 + Math.min(event.combo ?? 1, 8) * 55;
        this.tone({ freq: base, type: 'sine', dur: 0.32, gain: 0.2 });
        this.tone({ freq: base * 1.5, type: 'sine', dur: 0.42, gain: 0.16, delay: 0.07 });
        break;
      }
      case 'fuelRing':
        this.tone({ freq: 523, type: 'triangle', dur: 0.22, gain: 0.2 });
        this.tone({ freq: 659, type: 'triangle', dur: 0.22, gain: 0.2, delay: 0.09 });
        this.tone({ freq: 784, type: 'triangle', dur: 0.4, gain: 0.22, delay: 0.18 });
        break;
      case 'missed':
        this.tone({ freq: 330, end: 196, type: 'triangle', dur: 0.4, gain: 0.16 });
        break;
      case 'hit':
        this.noiseBurst({ dur: 0.38, gain: 0.42, freq: 260 });
        this.tone({ freq: 92, end: 44, type: 'sine', dur: 0.42, gain: 0.4 });
        break;
      case 'leg':
        this.tone({ freq: 587, type: 'triangle', dur: 0.3, gain: 0.16 });
        this.tone({ freq: 880, type: 'triangle', dur: 0.45, gain: 0.16, delay: 0.12 });
        break;
      case 'landingPhase':
        this.tone({ freq: 440, type: 'triangle', dur: 0.28, gain: 0.16 });
        this.tone({ freq: 440, type: 'triangle', dur: 0.28, gain: 0.16, delay: 0.22 });
        this.tone({ freq: 659, type: 'triangle', dur: 0.5, gain: 0.18, delay: 0.44 });
        break;
      case 'victory': {
        const notes = [523, 659, 784, 1047, 784, 1047];
        notes.forEach((freq, i) => {
          this.tone({ freq, type: 'triangle', dur: 0.55, gain: 0.2, delay: i * 0.16 });
          this.tone({ freq: freq / 2, type: 'sine', dur: 0.55, gain: 0.1, delay: i * 0.16 });
        });
        this.noiseBurst({ dur: 0.5, gain: 0.1, freq: 2400, delay: 0.5 });
        break;
      }
      case 'defeat':
        this.noiseBurst({ dur: 0.8, gain: 0.45, freq: 180 });
        this.tone({ freq: 220, end: 55, type: 'sawtooth', dur: 1.1, gain: 0.14, delay: 0.1 });
        break;
      case 'click':
        this.tone({ freq: 880, type: 'sine', dur: 0.08, gain: 0.1 });
        break;
      case 'takeoff':
        this.tone({ freq: 392, type: 'triangle', dur: 0.3, gain: 0.16 });
        this.tone({ freq: 587, type: 'triangle', dur: 0.5, gain: 0.16, delay: 0.14 });
        break;
      default:
        break;
    }
  }

  // Repeating cockpit warning while a warning is on screen, throttled.
  warningBeep(now) {
    if (!this.ctx || now - this.warningAt < 0.85) return;
    this.warningAt = now;
    this.tone({ freq: 1180, type: 'square', dur: 0.11, gain: 0.055 });
    this.tone({ freq: 1180, type: 'square', dur: 0.11, gain: 0.055, delay: 0.16 });
  }
}

Object.assign(window.Skyward, { SoundEngine });
})();
