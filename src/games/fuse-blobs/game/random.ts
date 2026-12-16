export type Seed = number;

export interface Draw {
  readonly value: number;
  readonly seed: Seed;
}

const INCREMENT = 0x6d2b79f5;

const MIX_A = 15;

const MIX_B = 7;

const MIX_C = 14;

const MIX_D = 61;

const UINT32_RANGE = 4_294_967_296;

export function next(seed: Seed): Draw {
  const advanced = (seed + INCREMENT) >>> 0;
  let mixed = Math.imul(advanced ^ (advanced >>> MIX_A), advanced | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> MIX_B), mixed | MIX_D);
  const value = ((mixed ^ (mixed >>> MIX_C)) >>> 0) / UINT32_RANGE;
  return { value, seed: advanced };
}

export function integer(seed: Seed, below: number): Draw {
  const draw = next(seed);
  return { value: Math.floor(draw.value * below), seed: draw.seed };
}

export function fresh(): Seed {
  return Math.floor(Math.random() * UINT32_RANGE) >>> 0;
}
