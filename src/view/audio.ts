import type { Simulation } from "#/src/game/simulation.ts";

export interface Audio {
  readonly isEnabled: () => boolean;
  readonly toggle: () => boolean;
  readonly play: (
    events: readonly Simulation.MatchEvent[],
    localSide: Simulation.Side,
  ) => void;
}

interface Tone {
  readonly frequency: number;
  readonly duration: number;
  readonly delay: number;
  readonly wave: OscillatorType;
}

const VOLUME = 0.12;

const SILENCE = 0.0001;

const NOTE = {
  hit: 660,
  opponentHit: 520,
  wall: 300,
  low: 262,
  mid: 330,
  high: 392,
  top: 523,
} as const;

const LENGTH = { blip: 0.07, note: 0.14, chord: 0.5 } as const;

const STEP = 0.1;

function tonesFor(
  event: Simulation.MatchEvent,
  localSide: Simulation.Side,
): readonly Tone[] {
  switch (event.type) {
    case "paddleHit": {
      const frequency = event.side === localSide ? NOTE.hit : NOTE.opponentHit;
      return [{ frequency, duration: LENGTH.blip, delay: 0, wave: "square" }];
    }
    case "wallHit": {
      return [
        { frequency: NOTE.wall, duration: LENGTH.blip, delay: 0, wave: "sine" },
      ];
    }
    case "score": {
      const melody =
        event.side === localSide
          ? [NOTE.mid, NOTE.high, NOTE.top]
          : [NOTE.high, NOTE.mid, NOTE.low];
      return melody.map((frequency, index) => ({
        frequency,
        duration: LENGTH.note,
        delay: index * STEP,
        wave: "triangle",
      }));
    }
    case "matchOver": {
      const chord =
        event.winner === localSide
          ? [NOTE.mid, NOTE.high, NOTE.top]
          : [NOTE.low, NOTE.mid];
      return chord.map((frequency) => ({
        frequency,
        duration: LENGTH.chord,
        delay: STEP + STEP + STEP,
        wave: "sawtooth",
      }));
    }
  }
}

function create(): Audio {
  let context: AudioContext | null = null;
  let enabled = false;

  function playTone(audio: AudioContext, tone: Tone): void {
    const start = audio.currentTime + tone.delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = tone.wave;
    oscillator.frequency.value = tone.frequency;
    gain.gain.setValueAtTime(VOLUME, start);
    gain.gain.exponentialRampToValueAtTime(SILENCE, start + tone.duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + tone.duration);
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      if (enabled) {
        context ??= new AudioContext();
        void context.resume();
      }
      return enabled;
    },
    play(events, localSide) {
      if (!enabled || context === null) {
        return;
      }
      for (const event of events) {
        for (const tone of tonesFor(event, localSide)) {
          playTone(context, tone);
        }
      }
    },
  };
}

export const Audio = { create } as const;
