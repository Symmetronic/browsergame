export enum Cue {
  Bite = "bite",
  Glob = "glob",
  Bolt = "bolt",
  Beam = "beam",
  Plasma = "plasma",
  Splat = "splat",
  Clank = "clank",
  Capture = "capture",
  Lost = "lost",
  Click = "click",
  Denied = "denied",
  Research = "research",
  Victory = "victory",
  Defeat = "defeat",
  Alarm = "alarm",
  Horn = "horn",
}

interface Tone {
  readonly wave: OscillatorType;
  readonly from: number;
  readonly to: number;
  readonly duration: number;
  readonly gain: number;
  readonly delay?: number;
}

interface Hiss {
  readonly duration: number;
  readonly gain: number;
  readonly filter: BiquadFilterType;
  readonly frequency: number;
  readonly delay?: number;
}

const SPACING: Readonly<Record<Cue, number>> = {
  [Cue.Bite]: 0.06,
  [Cue.Glob]: 0.07,
  [Cue.Bolt]: 0.05,
  [Cue.Beam]: 0.08,
  [Cue.Plasma]: 0.1,
  [Cue.Splat]: 0.06,
  [Cue.Clank]: 0.08,
  [Cue.Capture]: 0.3,
  [Cue.Lost]: 0.3,
  [Cue.Click]: 0.03,
  [Cue.Denied]: 0.1,
  [Cue.Research]: 0.3,
  [Cue.Victory]: 1,
  [Cue.Defeat]: 1,
  [Cue.Alarm]: 2,
  [Cue.Horn]: 2,
};

const MASTER = 0.5;
const CHORDS = {
  capture: { c: 523, e: 659, g: 784 },
  lost: { g: 392, e: 330, c: 262 },
  research: { a: 440, c: 554, e: 659, high: 880 },
  victory: { c: 523, e: 659, g: 784, high: 1047 },
  defeat: { e: 330, d: 294, c: 262, low: 196 },
} as const;
const SILENT = 0.0001;
const NOISE_SECONDS = 1;
const ATTACK = 0.005;

export class Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly last = new Map<Cue, number>();
  public muted = false;
  private volume = 1;

  public unlock(): void {
    if (this.context === null) {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = MASTER;
      master.connect(context.destination);
      const buffer = context.createBuffer(
        1,
        context.sampleRate * NOISE_SECONDS,
        context.sampleRate,
      );
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) {
        data[index] = Math.random() * (1 + 1) - 1;
      }
      this.context = context;
      this.master = master;
      this.noise = buffer;
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  }

  public get audio(): AudioContext | null {
    return this.context;
  }

  public dispose(): void {
    void this.context?.close();
    this.context = null;
  }

  public play(cue: Cue, volume = 1): void {
    const context = this.context;
    if (context === null || this.muted || volume <= 0) {
      return;
    }
    const now = context.currentTime;
    if (now - (this.last.get(cue) ?? -1) < SPACING[cue]) {
      return;
    }
    this.last.set(cue, now);
    this.volume = Math.min(1, volume);
    switch (cue) {
      case Cue.Bite: {
        this.hiss({
          duration: 0.05,
          gain: 0.12,
          filter: "bandpass",
          frequency: 1800,
        });
        return;
      }
      case Cue.Glob: {
        this.tone({
          wave: "sine",
          from: 520,
          to: 160,
          duration: 0.16,
          gain: 0.16,
        });
        return;
      }
      case Cue.Bolt: {
        this.tone({
          wave: "square",
          from: 1500,
          to: 600,
          duration: 0.07,
          gain: 0.05,
        });
        return;
      }
      case Cue.Beam: {
        this.tone({
          wave: "sawtooth",
          from: 2200,
          to: 300,
          duration: 0.25,
          gain: 0.07,
        });
        this.tone({
          wave: "sine",
          from: 1100,
          to: 900,
          duration: 0.25,
          gain: 0.06,
        });
        return;
      }
      case Cue.Plasma: {
        this.tone({
          wave: "triangle",
          from: 300,
          to: 90,
          duration: 0.3,
          gain: 0.16,
        });
        this.hiss({
          duration: 0.25,
          gain: 0.1,
          filter: "lowpass",
          frequency: 900,
          delay: 0.05,
        });
        return;
      }
      case Cue.Splat: {
        this.tone({
          wave: "sine",
          from: 260,
          to: 60,
          duration: 0.22,
          gain: 0.22,
        });
        this.hiss({
          duration: 0.18,
          gain: 0.14,
          filter: "lowpass",
          frequency: 700,
        });
        return;
      }
      case Cue.Clank: {
        this.tone({
          wave: "square",
          from: 380,
          to: 120,
          duration: 0.2,
          gain: 0.07,
        });
        this.hiss({
          duration: 0.3,
          gain: 0.16,
          filter: "highpass",
          frequency: 2500,
        });
        return;
      }
      case Cue.Capture: {
        this.chord({ notes: CHORDS.capture, step: 0.12, gain: 0.12 });
        return;
      }
      case Cue.Lost: {
        this.chord({ notes: CHORDS.lost, step: 0.14, gain: 0.12 });
        return;
      }
      case Cue.Click: {
        this.tone({
          wave: "triangle",
          from: 900,
          to: 700,
          duration: 0.05,
          gain: 0.08,
        });
        return;
      }
      case Cue.Denied: {
        this.tone({
          wave: "square",
          from: 160,
          to: 140,
          duration: 0.14,
          gain: 0.06,
        });
        return;
      }
      case Cue.Research: {
        this.chord({ notes: CHORDS.research, step: 0.08, gain: 0.1 });
        return;
      }
      case Cue.Victory: {
        this.chord({ notes: CHORDS.victory, step: 0.18, gain: 0.15 });
        return;
      }
      case Cue.Defeat: {
        this.chord({ notes: CHORDS.defeat, step: 0.22, gain: 0.14 });
        return;
      }
      case Cue.Horn: {
        this.tone({
          wave: "sawtooth",
          from: 196,
          to: 220,
          duration: 0.5,
          gain: 0.07,
        });
        this.tone({
          wave: "sawtooth",
          from: 294,
          to: 330,
          duration: 0.7,
          gain: 0.06,
          delay: 0.25,
        });
        return;
      }
      case Cue.Alarm: {
        this.tone({
          wave: "square",
          from: 660,
          to: 660,
          duration: 0.12,
          gain: 0.05,
        });
        this.tone({
          wave: "square",
          from: 520,
          to: 520,
          duration: 0.12,
          gain: 0.05,
          delay: 0.15,
        });
        return;
      }
    }
  }

  private chord(o: {
    readonly notes: Readonly<Record<string, number>>;
    readonly step: number;
    readonly gain: number;
  }): void {
    const { step, gain } = o;
    for (const [position, note] of Object.values(o.notes).entries()) {
      this.tone({
        wave: "triangle",
        from: note,
        to: note,
        duration: step * (1 + 1),
        gain,
        delay: position * step,
      });
    }
  }

  private tone(o: Tone): void {
    const context = this.context;
    if (context === null || this.master === null) {
      return;
    }
    const start = context.currentTime + (o.delay ?? 0);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = o.wave;
    oscillator.frequency.setValueAtTime(o.from, start);
    oscillator.frequency.exponentialRampToValueAtTime(o.to, start + o.duration);
    gain.gain.setValueAtTime(SILENT, start);
    gain.gain.exponentialRampToValueAtTime(
      o.gain * this.volume,
      start + ATTACK,
    );
    gain.gain.exponentialRampToValueAtTime(SILENT, start + o.duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + o.duration);
  }

  private hiss(o: Hiss): void {
    const context = this.context;
    if (context === null || this.master === null || this.noise === null) {
      return;
    }
    const start = context.currentTime + (o.delay ?? 0);
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = o.filter;
    filter.frequency.value = o.frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(o.gain * this.volume, start);
    gain.gain.exponentialRampToValueAtTime(SILENT, start + o.duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + o.duration);
  }
}
