import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import type * as Round from "#/src/games/fuse-blobs/game/round.ts";
import type * as Moments from "#/src/games/fuse-blobs/view/moments.ts";

export enum Cue {
  Tap = "tap",
  Join = "join",
  Error = "error",
}

export interface Sound {
  readonly unlock: () => void;
  readonly setMuted: (muted: boolean) => void;
  readonly play: (
    moments: readonly Moments.Moment[],
    round: Round.State | null,
    me: number | null,
  ) => void;
  readonly cue: (cue: Cue) => void;
  readonly close: () => void;
}

interface Tone {
  readonly frequency: number;
  readonly to?: number;
  readonly duration: number;
  readonly type?: OscillatorType;
  readonly volume?: number;
  readonly delay?: number;
}

const MASTER_VOLUME = 0.35;

const ATTACK_S = 0.005;

const SILENT = 0.0001;

const MIN_GAP_MS = 45;

const NEAR_TILES = 3.5;

const HALF = 0.5;

const QUIET = 0.4;

const SOFT = 0.6;

const NOTE_S = 0.07;

const VIBRATE_BOMB_MS = 12;

const VIBRATE_BLAST_MS = 35;

const VIBRATE_COLLECT_MS = 15;

const HZ = {
  c4: 262,
  g4: 392,
  c5: 523,
  e5: 659,
  e5Flat: 660,
  g5: 784,
  a5: 880,
  c6: 1046,
  e6: 1318,
  e6Flat: 1320,
} as const;

const PATTERN = { long: 120, short: 40, medium: 60 } as const;

const VIBRATE_ELIMINATED: readonly number[] = [
  PATTERN.medium,
  PATTERN.short,
  PATTERN.long,
];

const ARPEGGIO: readonly number[] = [HZ.e5Flat, HZ.a5, HZ.e6Flat];

const JINGLE: readonly number[] = [HZ.c5, HZ.e5, HZ.g5, HZ.c6];

const FANFARE: readonly number[] = [
  HZ.c5,
  HZ.e5,
  HZ.g5,
  HZ.c6,
  HZ.g5,
  HZ.c6,
  HZ.e6,
];

const ALARM: readonly number[] = [HZ.a5, HZ.e5Flat, HZ.a5, HZ.e5Flat];

const JOIN: readonly number[] = [HZ.c5, HZ.g5];

const ERROR: readonly number[] = [HZ.g4, HZ.c4];

const BLAST_NOISE = { duration: 0.35, cutoff: 900 } as const;

const CRATE_NOISE = { duration: 0.08, cutoff: 2400 } as const;

const DOUBLE = 2;

const TRIPLE = 3;

export function create(): Sound {
  return new Synth();
}

class Synth implements Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private readonly lastPlayed = new Map<string, number>();

  public unlock(): void {
    if (this.context === null) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  }

  public close(): void {
    void this.context?.close();
    this.context = null;
    this.master = null;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master !== null) {
      this.master.gain.value = muted ? 0 : MASTER_VOLUME;
    }
  }

  public cue(cue: Cue): void {
    switch (cue) {
      case Cue.Tap: {
        this.tone({ frequency: 720, to: 900, duration: 0.05, volume: QUIET });
        return;
      }
      case Cue.Join: {
        this.melody(JOIN, NOTE_S, "triangle", SOFT);
        return;
      }
      case Cue.Error: {
        this.melody(ERROR, NOTE_S, "square", QUIET);
        return;
      }
    }
  }

  public play(
    moments: readonly Moments.Moment[],
    round: Round.State | null,
    me: number | null,
  ): void {
    for (const moment of moments) {
      this.playMoment(moment, round, me);
    }
  }

  private playMoment(
    moment: Moments.Moment,
    round: Round.State | null,
    me: number | null,
  ): void {
    switch (moment.type) {
      case "countdown": {
        this.tone({
          frequency: 520,
          duration: 0.12,
          type: "triangle",
          volume: SOFT,
        });
        return;
      }
      case "go": {
        this.tone({
          frequency: 880,
          to: 1320,
          duration: 0.25,
          type: "triangle",
        });
        return;
      }
      case "bomb-placed": {
        this.throttled("bomb", () => {
          this.tone({ frequency: 320, to: 120, duration: 0.09, volume: SOFT });
        });
        if (moment.slot === me) {
          vibrate(VIBRATE_BOMB_MS);
        }
        return;
      }
      case "exploded": {
        this.throttled("blast", () => {
          this.noise(BLAST_NOISE.duration, BLAST_NOISE.cutoff, 1);
          this.tone({ frequency: 110, to: 40, duration: 0.3, volume: 1 });
        });
        if (round !== null && isNear(round, moment.blast.cell, me)) {
          vibrate(VIBRATE_BLAST_MS);
        }
        return;
      }
      case "crate-broken": {
        this.throttled("crate", () => {
          this.noise(CRATE_NOISE.duration, CRATE_NOISE.cutoff, QUIET);
        });
        return;
      }
      case "collected": {
        const volume = moment.slot === me ? 1 : QUIET;
        ARPEGGIO.forEach((frequency, index) => {
          this.tone({
            frequency,
            duration: NOTE_S,
            type: "square",
            volume: volume * QUIET,
            delay: index * NOTE_S * HALF,
          });
        });
        if (moment.slot === me) {
          vibrate(VIBRATE_COLLECT_MS);
        }
        return;
      }
      case "eliminated": {
        this.tone({
          frequency: 520,
          to: 90,
          duration: 0.5,
          type: "sawtooth",
          volume: SOFT,
        });
        if (moment.slot === me) {
          vibrate(VIBRATE_ELIMINATED);
        }
        return;
      }
      case "sudden-death": {
        this.melody(ALARM, NOTE_S * DOUBLE, "square", QUIET);
        return;
      }
      case "closed": {
        this.throttled("closed", () => {
          this.tone({ frequency: 90, to: 50, duration: 0.12, volume: QUIET });
        });
        return;
      }
      case "round-won": {
        this.melody(JINGLE, NOTE_S * HALF * TRIPLE, "triangle", SOFT);
        return;
      }
      case "match-won": {
        this.melody(FANFARE, NOTE_S * DOUBLE, "triangle", SOFT);
        return;
      }
      case "round-started":
      case "power-up-appeared": {
        return;
      }
    }
  }

  private throttled(key: string, play: () => void): void {
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? -Infinity) < MIN_GAP_MS) {
      return;
    }
    this.lastPlayed.set(key, now);
    play();
  }

  private melody(
    notes: readonly number[],
    step: number,
    type: OscillatorType,
    volume: number,
  ): void {
    notes.forEach((frequency, index) => {
      this.tone({
        frequency,
        duration: step,
        type,
        volume,
        delay: index * step,
      });
    });
  }

  private tone(tone: Tone): void {
    const context = this.context;
    const master = this.master;
    if (context === null || master === null || this.muted) {
      return;
    }
    const start = context.currentTime + (tone.delay ?? 0);
    const end = start + tone.duration;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.type ?? "sine";
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    if (tone.to !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(tone.to, end);
    }
    gain.gain.setValueAtTime(SILENT, start);
    gain.gain.exponentialRampToValueAtTime(tone.volume ?? 1, start + ATTACK_S);
    gain.gain.exponentialRampToValueAtTime(SILENT, end);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(start);
    oscillator.stop(end);
  }

  private noise(duration: number, cutoff: number, volume: number): void {
    const context = this.context;
    const master = this.master;
    if (context === null || master === null || this.muted) {
      return;
    }
    const length = Math.ceil(context.sampleRate * duration);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < length; index++) {
      samples[index] = (Math.random() * DOUBLE - 1) * (1 - index / length);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }
}

function isNear(round: Round.State, cell: number, me: number | null): boolean {
  const player = round.players.find((entry) => entry.slot === me);
  if (player === undefined) {
    return false;
  }
  const x = Arena.columnOf(round.layout, cell) + HALF;
  const y = Arena.rowOf(round.layout, cell) + HALF;
  return Math.hypot(player.x - x, player.y - y) < NEAR_TILES;
}

function vibrate(pattern: number | readonly number[]): void {
  if ("vibrate" in navigator) {
    navigator.vibrate(typeof pattern === "number" ? pattern : [...pattern]);
  }
}
