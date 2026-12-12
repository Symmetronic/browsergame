import {
  approach,
  centerX,
  predictLandingX,
  type MatchState,
  type Random,
  type Side,
} from "#/src/game/simulation.ts";

export type Difficulty = "easy" | "medium" | "hard";

interface BotSkill {
  readonly reactionTime: number;
  readonly maxSpeed: number;
  readonly aimError: number;
}

const SKILLS: Readonly<Record<Difficulty, BotSkill>> = {
  easy: { reactionTime: 0.35, maxSpeed: 6, aimError: 0.9 },
  medium: { reactionTime: 0.2, maxSpeed: 9, aimError: 0.55 },
  hard: { reactionTime: 0.1, maxSpeed: 12, aimError: 0.3 },
};

const HALF = 0.5;

const READABLE_BALL_SPEED = 8;

const ANGLED_SHOT_OFFSET = 0.5;

export interface Bot {
  readonly move: (state: MatchState, dt: number) => number;
}

export function createBot(
  difficulty: Difficulty,
  side: Side,
  random: Random = Math.random,
): Bot {
  const skill = SKILLS[difficulty];
  let target = centerX();
  let untilDecision = 0;

  function decide(state: MatchState): number {
    const landing = predictLandingX(state.ball, side);
    if (landing === null) {
      return centerX();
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
      return approach(state.paddles[side], target, skill.maxSpeed, dt);
    },
  };
}
