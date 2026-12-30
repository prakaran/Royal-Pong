/**
 * Zero-dependency Web Audio synthesizer for:
 *  - Authentic 40+ celluloid/ABS table tennis acoustics (wood blade + rubber,
 *    hollow table bounce, taut cotton net, concrete terrace floor)
 *  - Subtle Kirtipur rooftop breeze
 *  - Cool golden-hour Nepali lo-fi background music (bansuri-inspired flute,
 *    warm Rhodes pad chords, gentle tabla/madal pulse) for menu & Versus screens
 */

export type MusicMode = 'off' | 'menu' | 'match';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;

  private muted = false;
  private started = false;
  private musicMode: MusicMode = 'off';
  private musicTimer: number | null = null;
  private musicStep = 0;

  // D minor pentatonic / Dorian golden-hour rooftop scale (Hz)
  private readonly chords: number[][] = [
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [196.0, 246.94, 293.66, 349.23], // G7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
    [110.0, 164.81, 196.0, 220.0], // Am7
  ];

  // Expressive bansuri-style pentatonic motif (null = breath/rest)
  private readonly melody: (number | null)[] = [
    587.33, null, 659.25, 587.33, 523.25, null, 440.0, null,
    null, 440.0, 523.25, 587.33, 659.25, null, 783.99, null,
    659.25, null, 587.33, 523.25, 440.0, null, 523.25, null,
    null, 392.0, 440.0, null, 523.25, 440.0, 392.0, null,
  ];

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.ensureMusicLoopRunning();
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Gentle master dynamics compressor keeps rapid smash exchanges + music clean without clipping
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.08;

    const master = this.ctx.createGain();
    master.gain.value = 0.92;
    this.masterGain = master;
    master.connect(comp).connect(this.ctx.destination);

    // Music bus with subtle atmospheric rooftop slapback echo
    const musicBus = this.ctx.createGain();
    musicBus.gain.value = this.getTargetMusicGain();
    this.musicBus = musicBus;
    musicBus.connect(master);

    const delay = this.ctx.createDelay(0.6);
    delay.delayTime.value = 0.28;
    const delayFb = this.ctx.createGain();
    delayFb.gain.value = 0.26;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1400;
    delay.connect(delayFilter).connect(delayFb).connect(delay);
    delayFilter.connect(musicBus);
    this.delayNode = delay;

    // Shared 1.5s white noise buffer for woody impulses, rubber snap, net mesh, percussion, and breeze
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    this.startAmbientWind();
    this.started = true;
    this.ensureMusicLoopRunning();
  }

  private getTargetMusicGain(): number {
    if (this.muted || this.musicMode === 'off') return 0;
    return this.musicMode === 'menu' ? 0.36 : 0.06;
  }

  public setMusicMode(mode: MusicMode): void {
    this.musicMode = mode;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.getTargetMusicGain(), this.ctx.currentTime, 0.35);
    }
    if (this.ambientGain && this.ctx) {
      const targetWind = this.muted ? 0 : mode === 'match' ? 0.024 : 0.012;
      this.ambientGain.gain.setTargetAtTime(targetWind, this.ctx.currentTime, 0.4);
    }
    this.ensureMusicLoopRunning();
  }

  private ensureMusicLoopRunning(): void {
    if (!this.ctx || !this.musicBus) return;
    if (this.musicTimer !== null) return;
    // Relaxed 94 BPM eighth-note grid (~319ms per step)
    const stepMs = 319;
    this.triggerMusicStep();
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this.muted || this.musicMode === 'off') return;
      this.triggerMusicStep();
    }, stepMs);
  }

  private triggerMusicStep(): void {
    if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + 0.02;
    const step = this.musicStep % 32;
    const barStep = step % 8;
    const barIndex = Math.floor(step / 8);

    // 1. Warm Rhodes/pad chord on the downbeat of every 8-step bar
    if (barStep === 0) {
      const chord = this.chords[barIndex];
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(620, t);
        lp.frequency.exponentialRampToValueAtTime(340, t + 2.3);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.068, t + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.45);

        osc.connect(lp).connect(g).connect(this.musicBus);
        osc.start(t);
        osc.stop(t + 2.55);
      }
    }

    // 2. Soft plucked bass note grounding the groove
    if (barStep === 0 || barStep === 5) {
      const root = this.chords[barIndex][0] * 0.5;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(barStep === 0 ? root : root * 1.122, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
      osc.connect(g).connect(this.musicBus);
      osc.start(t);
      osc.stop(t + 0.56);
    }

    // 3. Mellow madal / tabla-inspired hand percussion pulse
    if (barStep === 0 || barStep === 3 || barStep === 4) {
      // Warm resonant bayan/bass drum hit
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const pitchStart = barStep === 0 ? 118 : 132;
      osc.frequency.setValueAtTime(pitchStart, t);
      osc.frequency.exponentialRampToValueAtTime(66, t + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(barStep === 0 ? 0.22 : 0.12, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(this.musicBus);
      osc.start(t);
      osc.stop(t + 0.25);
    }
    if (barStep === 2 || barStep === 6 || barStep === 7) {
      // Crisp soft muted wood/tabla slap accent
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = barStep === 7 ? 1600 : 1250;
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(barStep === 7 ? 0.065 : 0.095, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      src.connect(bp).connect(g).connect(this.musicBus);
      src.start(t, Math.random() * 0.8, 0.08);
    }

    // 4. Airy bansuri-inspired pentatonic flute melody floating softly with delay
    const note = this.melody[step];
    if (note && this.delayNode) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note * 0.992, t);
      osc.frequency.exponentialRampToValueAtTime(note, t + 0.04);

      // Gentle expressive vibrato
      const vib = this.ctx.createOscillator();
      vib.frequency.value = 5.2;
      const vibGain = this.ctx.createGain();
      vibGain.gain.value = 4.5;
      vib.connect(vibGain).connect(osc.frequency);
      vib.start(t);
      vib.stop(t + 0.62);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1850;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.56);

      osc.connect(lp).connect(g);
      g.connect(this.musicBus);
      g.connect(this.delayNode);
      osc.start(t);
      osc.stop(t + 0.62);
    }

    this.musicStep += 1;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.ambientGain && this.ctx) {
      const targetWind = m ? 0 : this.musicMode === 'match' ? 0.024 : 0.012;
      this.ambientGain.gain.setTargetAtTime(targetWind, this.ctx.currentTime, 0.15);
    }
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.getTargetMusicGain(), this.ctx.currentTime, 0.2);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Dramatic warm gong/whoosh sting when entering the Versus screen */
  public playVersusSting(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    // Soft rising air sweep
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + 0.35);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.18, t + 0.14);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    src.connect(bp).connect(ng).connect(this.masterGain);
    src.start(t, 0.2, 0.7);

    // Resonant low brass/bowl fifth chord
    for (const f of [146.83, 220.0, 293.66, 440.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.08);
      g.gain.linearRampToValueAtTime(0.075, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
      osc.connect(g).connect(this.masterGain);
      osc.start(t + 0.08);
      osc.stop(t + 1.5);
    }
  }

  /** Gentle golden-hour breeze across the Kirtipur ridge */
  private startAmbientWind(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 0.7;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : this.musicMode === 'match' ? 0.024 : 0.012;
    this.ambientGain = gain;

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start();
  }

  private playFilteredNoise(
    t: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    gainPeak: number,
    decaySec: number,
  ): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const maxOffset = Math.max(0.05, this.noiseBuffer.duration - decaySec - 0.05);
    const offset = Math.random() * maxOffset;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decaySec);

    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t, offset, decaySec + 0.015);
  }

  private playShellMode(
    t: number,
    freq: number,
    gainPeak: number,
    decaySec: number,
    chirpRatio = 1.03,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * chirpRatio, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.006, decaySec * 0.35));

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.0008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decaySec);

    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + decaySec + 0.01);
  }

  /** Natural hardwood-blade + inverted-rubber "tok" hit */
  public playPaddleHit(speed = 6, isPlayer = true): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const power = Math.min(1.15, Math.max(0.32, speed / 7.8));
    const jitter = 0.955 + Math.random() * 0.09;
    const distanceScale = isPlayer ? 1.0 : 0.74;
    const vol = power * distanceScale;

    const woodCenter = (isPlayer ? 560 : 500) * jitter * (0.94 + Math.min(0.18, speed * 0.02));
    this.playFilteredNoise(t, 'bandpass', woodCenter, 3.6, 0.34 * vol, 0.032);
    this.playShellMode(t, woodCenter * 0.62, 0.14 * vol, 0.024, 1.06);

    const ballBase = (isPlayer ? 1740 : 1580) * jitter * (0.96 + Math.min(0.14, speed * 0.014));
    this.playShellMode(t, ballBase, 0.18 * vol, 0.019, 1.025);
    this.playShellMode(t, ballBase * 1.54, 0.085 * vol, 0.013, 1.02);

    this.playFilteredNoise(t, 'bandpass', (isPlayer ? 2950 : 2400) * jitter, 2.0, 0.22 * vol, 0.015);
    this.playFilteredNoise(t, 'highpass', 4200, 1.1, 0.11 * vol, 0.007);
  }

  /** Natural hollow 40+ ball bounce on a matte coated MDF table ("tik") */
  public playTableBounce(impactSpeed = 3.5): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const intensity = Math.min(1.0, Math.max(0.16, Math.sqrt(Math.max(0.1, impactSpeed) / 5.2)));
    const jitter = 0.96 + Math.random() * 0.08;

    const f1 = (2420 + Math.min(260, impactSpeed * 32)) * jitter;
    this.playShellMode(t, f1, 0.17 * intensity, 0.022, 1.02);
    this.playShellMode(t, f1 * 1.48, 0.09 * intensity, 0.013, 1.015);
    this.playShellMode(t, 1080 * jitter, 0.075 * intensity, 0.016, 1.03);
    this.playFilteredNoise(t, 'bandpass', 580 * jitter, 2.9, 0.19 * intensity, 0.02);
    this.playFilteredNoise(t, 'highpass', 4600, 0.9, 0.12 * intensity, 0.006);
  }

  /** Natural taut woven cotton mesh & cord pluck when clipping the net */
  public playNetClip(speed = 4): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const intensity = Math.min(1.0, Math.max(0.22, speed / 7));
    const jitter = 0.94 + Math.random() * 0.12;

    this.playFilteredNoise(t, 'bandpass', 680 * jitter, 1.4, 0.22 * intensity, 0.068);
    this.playFilteredNoise(t, 'lowpass', 360 * jitter, 0.9, 0.18 * intensity, 0.08);
    this.playShellMode(t, 240 * jitter, 0.11 * intensity, 0.045, 1.08);
  }

  /** Natural hollow ball bounce on hard concrete rooftop terrace */
  public playFloorBounce(impactSpeed = 2.5): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const intensity = Math.min(0.68, Math.max(0.12, Math.sqrt(Math.max(0.1, impactSpeed) / 4.8)));
    const jitter = 0.95 + Math.random() * 0.1;

    const f = (2880 + Math.min(240, impactSpeed * 24)) * jitter;
    this.playShellMode(t, f, 0.11 * intensity, 0.017, 1.015);
    this.playFilteredNoise(t, 'bandpass', 1250 * jitter, 2.2, 0.09 * intensity, 0.014);
  }

  /** Subtle Himalayan singing-bowl chime for point / game point / match victory */
  public playChime(type: 'point' | 'game_point' | 'win'): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    if (!this.started) return;
    const t = this.ctx.currentTime;

    const freqs =
      type === 'win'
        ? [528, 660, 792]
        : type === 'game_point'
          ? [440, 660]
          : [528];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + idx * 0.08);
      g.gain.linearRampToValueAtTime(type === 'point' ? 0.05 : 0.08, t + idx * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.08 + (type === 'win' ? 1.1 : 0.55));
      osc.connect(g).connect(this.masterGain);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 1.25);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.musicBus = null;
      this.delayNode = null;
    }
  }
}
