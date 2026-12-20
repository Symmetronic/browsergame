import { Sound } from "#/src/games/cat-pier/game/events.ts";
import { Grade } from "#/src/games/cat-pier/game/rhythm.ts";
import { Voice } from "#/src/games/cat-pier/game/tuning.ts";

interface Tone {
  readonly freq: number;
  readonly dur: number;
  readonly vol: number;
  readonly when?: number;
  readonly glide?: number;
  readonly type?: OscillatorType;
  readonly pan?: number;
  readonly nature?: boolean;
}

interface Noise {
  readonly noise: true;
  readonly dur: number;
  readonly freq: number;
  readonly vol: number;
  readonly freqTo?: number;
  readonly type?: BiquadFilterType;
  readonly q?: number;
  readonly attack?: number;
  readonly nature?: boolean;
}

const MIX = {
  threshold: -18,
  ratio: 3,
  lowpass: 7000,
  master: 0.8,
  noiseSeconds: 4,
  brownLeak: 0.04,
  brownGain: 3.2,
  silence: 0.0001,
  attack: 0.008,
  tail: 0.05,
  natureFade: 1.5,
  natureOut: 0.5,
} as const;
const BED = {
  waterFreq: 380,
  waterQ: 0.5,
  waterVol: 0.22,
  breezeFreq: 1400,
  breezeQ: 0.4,
  breezeVol: 0.035,
  lfoMin: 0.05,
  lfoMax: 0.12,
  lfoDepth: 0.6,
  offset: 3,
} as const;
const LAP = {
  min: 1.2,
  max: 3.5,
  durMin: 0.5,
  durMax: 0.9,
  freqMin: 500,
  freqMax: 900,
  freqTo: 250,
  volMin: 0.05,
  volMax: 0.1,
  attack: 0.12,
} as const;
const BIRD = {
  min: 5,
  max: 14,
  baseMin: 2200,
  baseMax: 3400,
  pan: 0.7,
  notesMin: 2,
  notesExtra: 4,
  spreadMin: 0.85,
  spreadMax: 1.2,
  durMin: 0.07,
  durMax: 0.14,
  vol: 0.018,
  glideMin: 0.8,
  glideMax: 1.3,
  gapMin: 0.1,
  gapMax: 0.2,
} as const;
const MS = 1000;

const VOICES: Readonly<
  Record<Voice, { readonly pitch: number; readonly rate: number }>
> = {
  [Voice.Gull]: { pitch: 1.5, rate: 1.08 },
  [Voice.Fish]: { pitch: 0.75, rate: 1.0 },
  [Voice.Small]: { pitch: 1.9, rate: 1.15 },
};

const SPEECH_VOLUME = 0.9;
const BRITISH = /en-GB/iu;
const ENGLISH = /^en/iu;
const BUTLER = /daniel|arthur|male|google uk/iu;

const SFX: Readonly<Record<Sound, readonly (Tone | Noise)[]>> = {
  [Sound.Cast]: [
    {
      noise: true,
      dur: 0.5,
      type: "bandpass",
      freq: 500,
      freqTo: 1600,
      q: 1.2,
      vol: 0.12,
      attack: 0.08,
    },
  ],
  [Sound.Plop]: [{ freq: 320, dur: 0.16, vol: 0.22, glide: 720 }],
  [Sound.Nibble]: [{ freq: 420, dur: 0.1, vol: 0.12, glide: 650 }],
  [Sound.Bite]: [
    { freq: 880, dur: 0.6, vol: 0.12 },
    { freq: 1320, dur: 0.5, vol: 0.08, when: 0.08 },
  ],
  [Sound.Hooked]: [
    { freq: 660, dur: 0.18, vol: 0.1 },
    { freq: 990, dur: 0.3, vol: 0.1, when: 0.1 },
  ],
  [Sound.Snap]: [
    { freq: 260, dur: 0.5, type: "triangle", vol: 0.12, glide: 90 },
  ],
  [Sound.Catch]: [
    { freq: 523, dur: 0.5, vol: 0.1 },
    { freq: 587, dur: 0.5, vol: 0.1, when: 0.09 },
    { freq: 659, dur: 0.5, vol: 0.1, when: 0.18 },
    { freq: 784, dur: 0.5, vol: 0.1, when: 0.27 },
    { freq: 1047, dur: 0.6, vol: 0.1, when: 0.36 },
  ],
  [Sound.Fail]: [
    { freq: 392, dur: 0.3, vol: 0.09 },
    { freq: 330, dur: 0.45, vol: 0.09, when: 0.18 },
  ],
  [Sound.Bell]: [
    { freq: 784, dur: 1.2, vol: 0.08 },
    { freq: 1175, dur: 1.0, vol: 0.05, when: 0.02 },
  ],
  [Sound.Coin]: [
    { freq: 988, dur: 0.12, vol: 0.08 },
    { freq: 1319, dur: 0.3, vol: 0.08, when: 0.08 },
  ],
};

const TOCKS: Readonly<Record<Grade, readonly (Tone | Noise)[]>> = {
  [Grade.Perfect]: [
    { freq: 880, dur: 0.12, vol: 0.16 },
    {
      noise: true,
      dur: 0.04,
      type: "bandpass",
      freq: 1800,
      q: 2,
      vol: 0.05,
      attack: 0.002,
    },
  ],
  [Grade.Good]: [
    { freq: 660, dur: 0.12, vol: 0.13 },
    {
      noise: true,
      dur: 0.04,
      type: "bandpass",
      freq: 1800,
      q: 2,
      vol: 0.05,
      attack: 0.002,
    },
  ],
  [Grade.Miss]: [{ freq: 170, dur: 0.25, vol: 0.12, glide: 130 }],
  [Grade.Stray]: [{ freq: 420, dur: 0.06, vol: 0.05 }],
};

const SPLASH: Noise = {
  noise: true,
  dur: 0.6,
  freq: 1600,
  freqTo: 260,
  vol: 0.1,
  attack: 0.01,
  nature: true,
};

function between(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function isNoise(sound: Tone | Noise): sound is Noise {
  return "noise" in sound;
}

export class Audio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private nature: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private speaker = false;
  private muted = false;
  private bedBuilt = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private voices: SpeechSynthesisVoice[] = [];
  private primed = false;

  public constructor() {
    if ("speechSynthesis" in window) {
      this.loadVoices();
      window.speechSynthesis.addEventListener("voiceschanged", this.loadVoices);
    }
  }

  public unlock(): void {
    if (this.context === null) {
      this.build();
    }
    if (this.context?.state === "suspended") {
      void this.context.resume();
    }
    this.primeSpeech();
  }

  public setSpeaker(on: boolean): void {
    if (on === this.speaker) {
      return;
    }
    this.speaker = on;
    this.refreshNature();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master !== null && this.context !== null) {
      this.master.gain.setTargetAtTime(
        muted ? 0 : MIX.master,
        this.context.currentTime,
        MIX.natureOut,
      );
    }
    if (muted && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public world(sound: Sound): void {
    if (this.speaker) {
      this.play(SFX[sound]);
    }
  }

  public local(sound: Sound): void {
    this.play(SFX[sound]);
  }

  public tock(grade: Grade): void {
    this.play(TOCKS[grade]);
  }

  public splash(): void {
    if (this.speaker) {
      this.play([SPLASH]);
    }
  }

  public speak(text: string, voice: Voice): void {
    if (!this.speaker || this.muted || !("speechSynthesis" in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const chosen = this.pickVoice();
      if (chosen !== null) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      } else {
        utterance.lang = "en-GB";
      }
      utterance.pitch = VOICES[voice].pitch;
      utterance.rate = VOICES[voice].rate;
      utterance.volume = SPEECH_VOLUME;
      window.speechSynthesis.speak(utterance);
    } catch {
      return;
    }
  }

  public dispose(): void {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        this.loadVoices,
      );
      window.speechSynthesis.cancel();
    }
    void this.context?.close();
    this.context = null;
  }

  private readonly loadVoices = (): void => {
    try {
      this.voices = window.speechSynthesis.getVoices();
    } catch {
      this.voices = [];
    }
  };

  private pickVoice(): SpeechSynthesisVoice | null {
    const english = this.voices.filter((v) => ENGLISH.test(v.lang));
    return (
      english.find((v) => BRITISH.test(v.lang) && BUTLER.test(v.name)) ??
      english.find((v) => BRITISH.test(v.lang)) ??
      english[0] ??
      null
    );
  }

  private primeSpeech(): void {
    if (this.primed || !("speechSynthesis" in window)) {
      return;
    }
    this.primed = true;
    try {
      const utterance = new SpeechSynthesisUtterance(" ");
      utterance.volume = 0;
      window.speechSynthesis.speak(utterance);
    } catch {
      return;
    }
  }

  private build(): void {
    try {
      const context = new AudioContext();
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = MIX.threshold;
      compressor.ratio.value = MIX.ratio;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = MIX.lowpass;
      const master = context.createGain();
      master.gain.value = this.muted ? 0 : MIX.master;
      master.connect(filter).connect(compressor).connect(context.destination);
      const nature = context.createGain();
      nature.gain.value = 0;
      nature.connect(master);
      const noise = context.createBuffer(
        1,
        context.sampleRate * MIX.noiseSeconds,
        context.sampleRate,
      );
      const data = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        last = (last + MIX.brownLeak * between(-1, 1)) / (1 + MIX.brownLeak);
        data[i] = last * MIX.brownGain;
      }
      this.context = context;
      this.master = master;
      this.nature = nature;
      this.noise = noise;
      this.refreshNature();
    } catch {
      this.context = null;
    }
  }

  private refreshNature(): void {
    const context = this.context;
    const nature = this.nature;
    if (context === null || nature === null) {
      return;
    }
    if (!this.speaker) {
      nature.gain.setTargetAtTime(0, context.currentTime, MIX.natureOut);
      return;
    }
    if (!this.bedBuilt) {
      this.bedBuilt = true;
      this.loop("lowpass", BED.waterFreq, BED.waterQ, BED.waterVol);
      this.loop("bandpass", BED.breezeFreq, BED.breezeQ, BED.breezeVol);
      this.every(LAP.min, LAP.max, () => {
        this.play([
          {
            noise: true,
            dur: between(LAP.durMin, LAP.durMax),
            freq: between(LAP.freqMin, LAP.freqMax),
            freqTo: LAP.freqTo,
            vol: between(LAP.volMin, LAP.volMax),
            attack: LAP.attack,
            type: "lowpass",
            nature: true,
          },
        ]);
      });
      this.every(BIRD.min, BIRD.max, () => {
        this.bird();
      });
    }
    nature.gain.setTargetAtTime(1, context.currentTime, MIX.natureFade);
  }

  private every(min: number, max: number, action: () => void): void {
    const timer = setTimeout(
      () => {
        this.timers.delete(timer);
        if (this.context === null) {
          return;
        }
        if (this.speaker) {
          action();
        }
        this.every(min, max, action);
      },
      between(min, max) * MS,
    );
    this.timers.add(timer);
  }

  private bird(): void {
    const base = between(BIRD.baseMin, BIRD.baseMax);
    const pan = between(-BIRD.pan, BIRD.pan);
    const notes = BIRD.notesMin + Math.floor(Math.random() * BIRD.notesExtra);
    let when = 0;
    const tones: Tone[] = [];
    for (let i = 0; i < notes; i++) {
      const freq = base * between(BIRD.spreadMin, BIRD.spreadMax);
      tones.push({
        freq,
        dur: between(BIRD.durMin, BIRD.durMax),
        vol: BIRD.vol,
        when,
        glide: freq * between(BIRD.glideMin, BIRD.glideMax),
        pan,
        nature: true,
      });
      when += between(BIRD.gapMin, BIRD.gapMax);
    }
    this.play(tones);
  }

  private loop(
    type: BiquadFilterType,
    freq: number,
    q: number,
    vol: number,
  ): void {
    const context = this.context;
    if (context === null || this.noise === null || this.nature === null) {
      return;
    }
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = vol;
    const lfo = context.createOscillator();
    lfo.frequency.value = between(BED.lfoMin, BED.lfoMax);
    const depth = context.createGain();
    depth.gain.value = vol * BED.lfoDepth;
    lfo.connect(depth).connect(gain.gain);
    source.connect(filter).connect(gain).connect(this.nature);
    source.start(0, Math.random() * BED.offset);
    lfo.start();
  }

  private play(sounds: readonly (Tone | Noise)[]): void {
    for (const sound of sounds) {
      if (isNoise(sound)) {
        this.noiseBurst(sound);
      } else {
        this.tone(sound);
      }
    }
  }

  private envelope(
    gain: GainNode,
    at: number,
    vol: number,
    attack: number,
    dur: number,
  ): void {
    gain.gain.setValueAtTime(MIX.silence, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + attack);
    gain.gain.exponentialRampToValueAtTime(MIX.silence, at + dur);
  }

  private output(nature: boolean | undefined): AudioNode | null {
    return nature === true ? this.nature : this.master;
  }

  private tone(sound: Tone): void {
    const context = this.context;
    const out = this.output(sound.nature);
    if (context === null || out === null) {
      return;
    }
    const at = context.currentTime + (sound.when ?? 0);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = sound.type ?? "sine";
    oscillator.frequency.setValueAtTime(sound.freq, at);
    if (sound.glide !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(
        sound.glide,
        at + sound.dur,
      );
    }
    this.envelope(gain, at, sound.vol, MIX.attack, sound.dur);
    const panner = context.createStereoPanner();
    panner.pan.value = sound.pan ?? 0;
    oscillator.connect(gain).connect(panner).connect(out);
    oscillator.start(at);
    oscillator.stop(at + sound.dur + MIX.tail);
  }

  private noiseBurst(sound: Noise): void {
    const context = this.context;
    const out = this.output(sound.nature);
    if (context === null || out === null || this.noise === null) {
      return;
    }
    const at = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = sound.type ?? "lowpass";
    filter.frequency.setValueAtTime(sound.freq, at);
    if (sound.freqTo !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        sound.freqTo,
        at + sound.dur,
      );
    }
    filter.Q.value = sound.q ?? 1;
    const gain = context.createGain();
    this.envelope(gain, at, sound.vol, sound.attack ?? MIX.attack, sound.dur);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * BED.offset);
    source.stop(at + sound.dur + MIX.tail);
  }
}
