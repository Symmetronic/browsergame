import { Simulation } from "#/src/game/simulation.ts";

export interface Bot {
  readonly move: (state: Simulation.MatchState, dt: number) => number;
}

export declare namespace Bot {
  type Difficulty = "easy" | "medium" | "hard";
}

interface BotSkill {
  readonly reactionTime: number;
  readonly maxSpeed: number;
  readonly aimError: number;
}

const SKILLS: Readonly<Record<Bot.Difficulty, BotSkill>> = {
  easy: { reactionTime: 0.35, maxSpeed: 6, aimError: 0.9 },
  medium: { reactionTime: 0.2, maxSpeed: 9, aimError: 0.55 },
  hard: { reactionTime: 0.1, maxSpeed: 12, aimError: 0.3 },
};

const HALF = 0.5;

const READABLE_BALL_SPEED = 8;

const ANGLED_SHOT_OFFSET = 0.5;

function create(
  difficulty: Bot.Difficulty,
  side: Simulation.Side,
  random: Simulation.Random = Math.random,
): Bot {
  const skill = SKILLS[difficulty];
  let target = Simulation.centerX();
  let untilDecision = 0;

  function decide(state: Simulation.MatchState): number {
    const landing = Simulation.predictLandingX(state.ball, side);
    if (landing === null) {
      return Simulation.centerX();
    }
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    const misjudgement = skill.aimError * (speed / READABLE_BALL_SPEED);
    const error = (random() - HALF) * (misjudgement + misjudgement);
    const angledShot =
      (random() - HALF) * (ANGLED_SHOT_OFFSET + ANGLED_SHOT_OFFSET);
    return landing + error + angledShot;
  }

  return {
    move(state, dt) {
      untilDecision -= dt;
      if (untilDecision <= 0) {
        target = decide(state);
        untilDecision = skill.reactionTime;
      }
      return Simulation.approach(
        state.paddles[side],
        target,
        skill.maxSpeed,
        dt,
      );
    },
  };
}

export const Bot = { create } as const;
