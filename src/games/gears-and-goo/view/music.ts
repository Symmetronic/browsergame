import { WAVE_SECONDS } from "#/src/games/gears-and-goo/game/world.ts";
import type { Sound } from "#/src/games/gears-and-goo/view/sound.ts";

enum Section {
  Trail = "trail",
  Ride = "ride",
  Build = "build",
  Climax = "climax",
}

interface Chord {
  readonly root: number;
  readonly tones: readonly number[];
}

interface Note {
  readonly step: number;
  readonly midi: number;
  readonly length: number;
}

const GRID = {
  bars: 12,
  stepsPerBar: 8,
  phraseBars: 4,
  half: 4,
  beat: 2,
  lookahead: 0.2,
  scheduleMs: 25,
  drift: 0.3,
} as const;
const STEPS = GRID.bars * GRID.stepsPerBar;
const STEP = WAVE_SECONDS / STEPS;
const SILENT = 0.0001;
const ATTACK = 0.005;

const PITCH = {
  octave: 12,
  fifth: 7,
  fourthDown: 5,
  a4: 69,
  a4Hz: 440,
} as const;
const LETTERS: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const MIX = {
  master: 0.32,
  echo: 0.28,
  echoTime: 0.14,
  room: 0.35,
  roomSeconds: 1.8,
  roomCurve: 3,
} as const;

const VOICE = {
  pluck: 0.16,
  pluckSoft: 0.65,
  pluckHigh: 0.6,
  pluckBuild: 0.55,
  pluckGhost: 0.05,
  pluckDecay: 0.55,
  pluckBright: 8,
  pluckDark: 1.5,
  pluckSweep: 0.2,
  pluckBend: 1.01,
  pluckBendTime: 0.04,
  pluckQ: 6,
  pluckDetune: 6,
  bass: 0.3,
  bassTail: 0.15,
  bassStop: 0.2,
  bassShort: 0.8,
  whistle: 0.09,
  whistleScoop: 0.97,
  whistleAttack: 0.06,
  whistleHold: 0.75,
  whistleTail: 0.1,
  vibrato: 5.5,
  vibratoDepth: 0.008,
  kick: 0.5,
  kickHigh: 130,
  kickLow: 42,
  kickDrop: 0.18,
  kickDecay: 0.3,
  ghostKick: 0.55,
  buildKick: 1,
  tom: 0.36,
  tomHigh: 170,
  tomLow: 85,
  tomDrop: 0.3,
  tomDecay: 0.4,
  buildTom: 0.7,
  snare: 0.16,
  snareDecay: 0.16,
  snareTone: 1900,
  buildSnare: 1.5,
  ghostSnare: 0.9,
  shaker: 0.035,
  shakerDecay: 0.06,
  shakerTone: 7000,
  shakerOff: 1.4,
  shakerOn: 0.8,
  crash: 0.38,
  crashDecay: 1.8,
  crashTone: 4500,
  noiseOffset: 0.5,
  tail: 0.05,
  strings: 0.1,
  stringsDark: 700,
  stringsBright: 2600,
  stringsSwell: 0.8,
  stringsDetune: 8,
  stringsBuild: 0.6,
  stringsRise: 0.35,
  stringsClimax: 1.3,
  tremolo: 9,
  tremoloBase: 0.6,
  tremoloDepth: 0.4,
  stab: 0.15,
  stabBase: 0.6,
  stabDecay: 0.35,
  stabBright: 5,
  rollBase: 0.35,
  rollSwell: 1.7,
  rollHits: 4,
  tomBase: 0.5,
  downbeatBars: 4,
} as const;

function midi(name: string): number {
  const letter = LETTERS[name.charAt(0)] ?? 0;
  const sharp = name.includes("#") ? 1 : 0;
  const octave = Number(name.slice(-1));
  return (octave + 1) * PITCH.octave + letter + sharp;
}

function hz(note: number): number {
  return PITCH.a4Hz * (1 + 1) ** ((note - PITCH.a4) / PITCH.octave);
}

function chord(names: string): Chord {
  const [root = "A2", ...tones] = names.split(" ");
  return { root: midi(root), tones: tones.map(midi) };
}

function phrase(score: string): readonly Note[] {
  const tokens = score.split(" ");
  return tokens.flatMap((token, step) => {
    if (token === "-" || token === ".") {
      return [];
    }
    let length = 1;
    while (tokens[step + length] === "-") {
      length += 1;
    }
    return [{ step, midi: midi(token), length }];
  });
}

const CHORDS = {
  am: chord("A2 A3 C4 E4"),
  g: chord("G2 G3 B3 D4"),
  f: chord("F2 F3 A3 C4"),
  e: chord("E2 E3 G#3 B3"),
  dm: chord("D2 D3 F3 A3"),
} as const;

const PROGRESSION: readonly Chord[] = [
  CHORDS.am,
  CHORDS.am,
  CHORDS.g,
  CHORDS.am,
  CHORDS.f,
  CHORDS.g,
  CHORDS.am,
  CHORDS.e,
  CHORDS.dm,
  CHORDS.dm,
  CHORDS.e,
  CHORDS.e,
];

const THEME = phrase(
  "A4 - - D5 E5 - - - G5 - E5 - D5 - - - A4 - - D5 E5 - - - C5 - B4 - A4 - - -",
);
const ANSWER = phrase(
  "C5 - - D5 E5 - G5 - A5 - - - G5 - E5 - D5 - - E5 C5 - B4 - A4 - - - - - . .",
);
const ARPEGGIO: readonly number[] = [0, 1, 1 + 1, 1, 0, 1, 1 + 1, 1];
const GALLOP: readonly number[] = [
  0,
  1 + 1 + 1,
  GRID.half,
  GRID.stepsPerBar - 1,
];
const BACKBEAT: readonly number[] = [GRID.beat, GRID.half + GRID.beat];

function sectionOf(bar: number): Section {
  if (bar < GRID.phraseBars) {
    return Section.Trail;
  }
  if (bar < GRID.phraseBars + GRID.phraseBars) {
    return Section.Ride;
  }
  return bar < GRID.bars - 1 ? Section.Build : Section.Climax;
}

export class Music {
  private out: GainNode | null = null;
  private echo: GainNode | null = null;
  private room: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private cycleStart = 0;
  private step = 0;
  private stepTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private on = true;

  public constructor(private readonly sound: Sound) {}

  public set enabled(on: boolean) {
    this.on = on;
    if (!on) {
      this.stop();
    }
  }

  public sync(waveIn: number): void {
    const context = this.sound.audio;
    if (!this.on || context?.state !== "running") {
      return;
    }
    this.wire(context);
    const expected = context.currentTime + waveIn - WAVE_SECONDS;
    if (
      this.timer === null ||
      Math.abs(expected - this.cycleStart) > GRID.drift
    ) {
      this.cycleStart = expected;
      this.step = Math.max(
        0,
        Math.ceil((context.currentTime - this.cycleStart) / STEP),
      );
      this.stepTime = this.cycleStart + this.step * STEP;
    }
    if (this.timer === null) {
      this.timer = setInterval(() => {
        this.schedule();
      }, GRID.scheduleMs);
      this.schedule();
    }
  }

  public stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private wire(context: AudioContext): void {
    if (this.out !== null) {
      return;
    }
    const out = context.createGain();
    out.gain.value = MIX.master;
    out.connect(context.destination);
    const delay = context.createDelay();
    delay.delayTime.value = MIX.echoTime;
    const feedback = context.createGain();
    feedback.gain.value = MIX.echo;
    const echo = context.createGain();
    echo.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(out);
    const reverb = context.createConvolver();
    reverb.buffer = this.impulse(context);
    const room = context.createGain();
    room.gain.value = MIX.room;
    room.connect(reverb);
    reverb.connect(out);
    const length = context.sampleRate;
    const noise = context.createBuffer(1, length, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      data[index] = Math.random() * (1 + 1) - 1;
    }
    this.out = out;
    this.echo = echo;
    this.room = room;
    this.noise = noise;
  }

  private impulse(context: AudioContext): AudioBuffer {
    const length = Math.round(context.sampleRate * MIX.roomSeconds);
    const buffer = context.createBuffer(1 + 1, length, context.sampleRate);
    for (let channel = 0; channel < 1 + 1; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < length; index += 1) {
        const fade = (1 - index / length) ** MIX.roomCurve;
        data[index] = (Math.random() * (1 + 1) - 1) * fade;
      }
    }
    return buffer;
  }

  private schedule(): void {
    const context = this.sound.audio;
    if (context === null || !this.on) {
      this.stop();
      return;
    }
    while (this.stepTime < context.currentTime + GRID.lookahead) {
      if (this.stepTime >= context.currentTime - STEP) {
        this.play(this.step % STEPS, this.step >= STEPS, this.stepTime);
      }
      this.step += 1;
      this.stepTime += STEP;
    }
  }

  private play(position: number, looped: boolean, time: number): void {
    const bar = Math.floor(position / GRID.stepsPerBar);
    const beat = position % GRID.stepsPerBar;
    const current = PROGRESSION[bar] ?? CHORDS.am;
    const section = sectionOf(bar);
    if (position === 0 && looped) {
      this.crash(time);
      this.kick(time, 1);
      this.bass(current.root - PITCH.octave, time, STEP * VOICE.downbeatBars);
    }
    this.melody(section, position, time);
    switch (section) {
      case Section.Trail: {
        this.trail(current, beat, time);
        return;
      }
      case Section.Ride: {
        this.ride(current, beat, time);
        return;
      }
      case Section.Build: {
        this.build(current, bar, beat, time);
        return;
      }
      case Section.Climax: {
        this.climax(current, beat, time);
        return;
      }
    }
  }

  private melody(section: Section, position: number, time: number): void {
    let notes: readonly Note[] = [];
    if (section === Section.Trail) {
      notes = THEME;
    } else if (section === Section.Ride) {
      notes = ANSWER;
    }
    const offset = position % (GRID.phraseBars * GRID.stepsPerBar);
    for (const note of notes) {
      if (note.step === offset) {
        this.whistle(hz(note.midi), time, note.length * STEP);
      }
    }
  }

  private tone(current: Chord, beat: number, lift = 0): number {
    const index = ARPEGGIO[beat] ?? 0;
    return hz((current.tones[index] ?? current.root) + lift);
  }

  private trail(current: Chord, beat: number, time: number): void {
    if (beat === 0) {
      this.bass(current.root, time, STEP * GRID.beat);
    }
    if (beat === GRID.half) {
      this.bass(current.root + PITCH.octave - PITCH.fourthDown, time, STEP);
    }
    if (beat % GRID.beat === 0) {
      this.pluck(this.tone(current, beat), time, VOICE.pluck * VOICE.pluckSoft);
    } else {
      this.shaker(time, VOICE.shaker);
    }
  }

  private ride(current: Chord, beat: number, time: number): void {
    if (GALLOP.includes(beat)) {
      this.kick(time, beat % GRID.half === 0 ? 1 : VOICE.ghostKick);
    }
    if (BACKBEAT.includes(beat)) {
      this.snare(time, VOICE.snare);
    }
    if (beat % GRID.beat === 0) {
      const root =
        beat % GRID.half === 0 ? current.root : current.root + PITCH.fifth;
      this.bass(root, time, STEP);
    }
    this.shaker(
      time,
      VOICE.shaker *
        (beat % GRID.beat === 1 ? VOICE.shakerOff : VOICE.shakerOn),
    );
    this.pluck(
      this.tone(current, beat, PITCH.octave),
      time,
      VOICE.pluck * VOICE.pluckHigh,
    );
  }

  private build(current: Chord, bar: number, beat: number, time: number): void {
    const rise =
      bar - GRID.phraseBars - GRID.phraseBars + beat / GRID.stepsPerBar;
    if (beat % GRID.beat === 0) {
      this.kick(time, VOICE.buildKick);
    }
    if (BACKBEAT.includes(beat)) {
      this.snare(time, VOICE.snare * VOICE.buildSnare);
    }
    if (bar === GRID.bars - 1 - 1 && beat >= GRID.half) {
      this.snare(time + STEP / (1 + 1), VOICE.snare * VOICE.ghostSnare);
    }
    this.bass(current.root, time, STEP * VOICE.bassShort);
    const high = hz((current.tones[0] ?? current.root) + PITCH.octave);
    this.pluck(high, time, VOICE.pluck * VOICE.pluckBuild);
    this.pluck(high, time + STEP / (1 + 1), VOICE.pluckGhost);
    if (beat === 0) {
      this.strings(
        current,
        time,
        STEP * GRID.stepsPerBar,
        VOICE.stringsBuild + rise * VOICE.stringsRise,
      );
      this.tom(time, VOICE.buildTom);
    }
  }

  private climax(current: Chord, beat: number, time: number): void {
    const swell = (beat + 1) / GRID.stepsPerBar;
    for (let hit = 0; hit < VOICE.rollHits; hit += 1) {
      this.snare(
        time + (hit * STEP) / VOICE.rollHits,
        VOICE.snare * (VOICE.rollBase + swell * VOICE.rollSwell),
      );
    }
    if (GALLOP.includes(beat) && beat !== GRID.half) {
      for (const tone of current.tones) {
        this.stab(hz(tone), time, VOICE.stab * (VOICE.stabBase + swell));
      }
      this.kick(time, 1);
      this.bass(current.root, time, STEP * GRID.beat);
    }
    if (beat >= GRID.half) {
      this.tom(time, VOICE.tomBase + swell * VOICE.tomBase);
    }
    if (beat === 0) {
      this.strings(current, time, STEP * GRID.stepsPerBar, VOICE.stringsClimax);
    }
  }

  private envelope(
    context: AudioContext,
    time: number,
    peak: number,
    decay: number,
  ): GainNode {
    const gain = context.createGain();
    gain.gain.setValueAtTime(SILENT, time);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(SILENT, peak),
      time + ATTACK,
    );
    gain.gain.exponentialRampToValueAtTime(SILENT, time + decay);
    return gain;
  }

  private pluck(frequency: number, time: number, level: number): void {
    const context = this.sound.audio;
    if (context === null || this.out === null || this.echo === null) {
      return;
    }
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = VOICE.pluckQ;
    filter.frequency.setValueAtTime(frequency * VOICE.pluckBright, time);
    filter.frequency.exponentialRampToValueAtTime(
      frequency * VOICE.pluckDark,
      time + VOICE.pluckSweep,
    );
    const gain = this.envelope(context, time, level, VOICE.pluckDecay);
    for (const [wave, detune] of [
      ["sawtooth", -VOICE.pluckDetune],
      ["square", VOICE.pluckDetune],
    ] as const) {
      const oscillator = context.createOscillator();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency * VOICE.pluckBend, time);
      oscillator.frequency.exponentialRampToValueAtTime(
        frequency,
        time + VOICE.pluckBendTime,
      );
      oscillator.detune.value = detune;
      oscillator.connect(filter);
      oscillator.start(time);
      oscillator.stop(time + VOICE.pluckDecay);
    }
    filter.connect(gain);
    gain.connect(this.out);
    gain.connect(this.echo);
  }

  private bass(note: number, time: number, length: number): void {
    const context = this.sound.audio;
    if (context === null || this.out === null) {
      return;
    }
    const gain = this.envelope(
      context,
      time,
      VOICE.bass,
      length + VOICE.bassTail,
    );
    const oscillator = context.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.value = hz(note);
    oscillator.connect(gain);
    gain.connect(this.out);
    oscillator.start(time);
    oscillator.stop(time + length + VOICE.bassStop);
  }

  private whistle(frequency: number, time: number, length: number): void {
    const context = this.sound.audio;
    if (context === null || this.out === null || this.room === null) {
      return;
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(SILENT, time);
    gain.gain.exponentialRampToValueAtTime(
      VOICE.whistle,
      time + VOICE.whistleAttack,
    );
    gain.gain.setValueAtTime(VOICE.whistle, time + length * VOICE.whistleHold);
    gain.gain.exponentialRampToValueAtTime(
      SILENT,
      time + length + VOICE.whistleTail,
    );
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency * VOICE.whistleScoop, time);
    oscillator.frequency.exponentialRampToValueAtTime(
      frequency,
      time + VOICE.whistleAttack,
    );
    const vibrato = context.createOscillator();
    vibrato.frequency.value = VOICE.vibrato;
    const depth = context.createGain();
    depth.gain.value = frequency * VOICE.vibratoDepth;
    vibrato.connect(depth);
    depth.connect(oscillator.frequency);
    oscillator.connect(gain);
    gain.connect(this.out);
    gain.connect(this.room);
    for (const node of [oscillator, vibrato]) {
      node.start(time);
      node.stop(time + length + VOICE.whistleTail + VOICE.tail);
    }
  }

  private strings(
    current: Chord,
    time: number,
    length: number,
    level: number,
  ): void {
    const context = this.sound.audio;
    if (context === null || this.out === null || this.room === null) {
      return;
    }
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(VOICE.stringsDark, time);
    filter.frequency.exponentialRampToValueAtTime(
      VOICE.stringsBright * level,
      time + length,
    );
    const gain = context.createGain();
    gain.gain.setValueAtTime(SILENT, time);
    gain.gain.exponentialRampToValueAtTime(
      VOICE.strings * level,
      time + length * VOICE.stringsSwell,
    );
    gain.gain.exponentialRampToValueAtTime(SILENT, time + length + VOICE.tail);
    const tremolo = context.createGain();
    tremolo.gain.value = VOICE.tremoloBase;
    const lfo = context.createOscillator();
    lfo.frequency.value = VOICE.tremolo;
    const lfoDepth = context.createGain();
    lfoDepth.gain.value = VOICE.tremoloDepth;
    lfo.connect(lfoDepth);
    lfoDepth.connect(tremolo.gain);
    const nodes: OscillatorNode[] = [lfo];
    for (const tone of current.tones) {
      for (const detune of [-VOICE.stringsDetune, VOICE.stringsDetune]) {
        const oscillator = context.createOscillator();
        oscillator.type = "sawtooth";
        oscillator.frequency.value = hz(tone);
        oscillator.detune.value = detune;
        oscillator.connect(filter);
        nodes.push(oscillator);
      }
    }
    filter.connect(tremolo);
    tremolo.connect(gain);
    gain.connect(this.out);
    gain.connect(this.room);
    for (const node of nodes) {
      node.start(time);
      node.stop(time + length + VOICE.tail + VOICE.tail);
    }
  }

  private stab(frequency: number, time: number, level: number): void {
    const context = this.sound.audio;
    if (context === null || this.out === null || this.room === null) {
      return;
    }
    const gain = this.envelope(context, time, level, VOICE.stabDecay);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = frequency * VOICE.stabBright;
    const oscillator = context.createOscillator();
    oscillator.type = "sawtooth";
    oscillator.frequency.value = frequency;
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    gain.connect(this.room);
    oscillator.start(time);
    oscillator.stop(time + VOICE.stabDecay + VOICE.tail);
  }

  private drum(o: {
    readonly time: number;
    readonly level: number;
    readonly high: number;
    readonly low: number;
    readonly drop: number;
    readonly decay: number;
    readonly wet: boolean;
  }): void {
    const context = this.sound.audio;
    if (context === null || this.out === null || this.room === null) {
      return;
    }
    const gain = this.envelope(context, o.time, o.level, o.decay);
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(o.high, o.time);
    oscillator.frequency.exponentialRampToValueAtTime(o.low, o.time + o.drop);
    oscillator.connect(gain);
    gain.connect(this.out);
    if (o.wet) {
      gain.connect(this.room);
    }
    oscillator.start(o.time);
    oscillator.stop(o.time + o.decay + VOICE.tail);
  }

  private kick(time: number, level: number): void {
    this.drum({
      time,
      level: VOICE.kick * level,
      high: VOICE.kickHigh,
      low: VOICE.kickLow,
      drop: VOICE.kickDrop,
      decay: VOICE.kickDecay,
      wet: false,
    });
  }

  private tom(time: number, level: number): void {
    this.drum({
      time,
      level: VOICE.tom * level,
      high: VOICE.tomHigh,
      low: VOICE.tomLow,
      drop: VOICE.tomDrop,
      decay: VOICE.tomDecay,
      wet: true,
    });
  }

  private hiss(o: {
    readonly time: number;
    readonly level: number;
    readonly decay: number;
    readonly type: BiquadFilterType;
    readonly frequency: number;
    readonly wet: boolean;
  }): void {
    const context = this.sound.audio;
    if (
      context === null ||
      this.out === null ||
      this.room === null ||
      this.noise === null
    ) {
      return;
    }
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = o.type;
    filter.frequency.value = o.frequency;
    const gain = this.envelope(context, o.time, o.level, o.decay);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    if (o.wet) {
      gain.connect(this.room);
    }
    source.start(o.time, Math.random() * VOICE.noiseOffset);
    source.stop(o.time + o.decay + VOICE.tail);
  }

  private snare(time: number, level: number): void {
    this.hiss({
      time,
      level,
      decay: VOICE.snareDecay,
      type: "bandpass",
      frequency: VOICE.snareTone,
      wet: true,
    });
  }

  private shaker(time: number, level: number): void {
    this.hiss({
      time,
      level,
      decay: VOICE.shakerDecay,
      type: "highpass",
      frequency: VOICE.shakerTone,
      wet: false,
    });
  }

  private crash(time: number): void {
    this.hiss({
      time,
      level: VOICE.crash,
      decay: VOICE.crashDecay,
      type: "highpass",
      frequency: VOICE.crashTone,
      wet: true,
    });
  }
}
