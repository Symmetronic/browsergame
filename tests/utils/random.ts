const MULBERRY_INCREMENT = 0x6d2b79f5;

const MULBERRY_SHIFTS = { first: 15, second: 7, third: 14 } as const;

const MULBERRY_MULTIPLIER = 61;

const UINT32_RANGE = 0x1_00_00_00_00;

function createSeeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + MULBERRY_INCREMENT) | 0;
    let value = Math.imul(state ^ (state >>> MULBERRY_SHIFTS.first), state | 1);
    value ^=
      value +
      Math.imul(
        value ^ (value >>> MULBERRY_SHIFTS.second),
        value | MULBERRY_MULTIPLIER,
      );
    return ((value ^ (value >>> MULBERRY_SHIFTS.third)) >>> 0) / UINT32_RANGE;
  };
}

export const Random = { createSeeded } as const;
