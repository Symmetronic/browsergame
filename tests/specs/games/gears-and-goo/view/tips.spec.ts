import {
  Tip,
  followed,
  next,
  type Situation,
} from "#/src/games/gears-and-goo/view/tips.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const START: Situation = {
  seconds: 0,
  hqSelected: false,
  selectedUnstyled: false,
  styled: 0,
  wave: 0,
  waveIn: 30,
  lanes: 0,
  ore: 150,
  capturedUnstyled: false,
  underAttack: false,
  researchOpen: false,
};

describe("gears-and-goo tips", () => {
  it("starts by pointing out the HQ and leaves once it is tapped", () => {
    assert.equal(next(START, new Set()), Tip.Hq);
    assert.ok(followed(Tip.Hq, { ...START, hqSelected: true }));
  });

  it("walks a new player from style to waves to lanes", () => {
    const picking = { ...START, hqSelected: true, selectedUnstyled: true };
    assert.equal(next(picking, new Set([Tip.Hq])), Tip.Style);
    const producing = { ...START, styled: 1, waveIn: 10, ore: 0 };
    assert.equal(next(producing, new Set([Tip.Hq, Tip.Style])), Tip.Free);
    assert.equal(
      next(producing, new Set([Tip.Hq, Tip.Style, Tip.Free])),
      Tip.Wave,
    );
    const marching = { ...producing, wave: 1 };
    assert.equal(
      next(marching, new Set([Tip.Hq, Tip.Style, Tip.Free, Tip.Wave])),
      Tip.Lanes,
    );
    assert.ok(followed(Tip.Lanes, { ...marching, lanes: 1 }));
  });

  it("warns about an attack before anything else and never repeats a seen tip", () => {
    const attacked = { ...START, underAttack: true };
    assert.equal(next(attacked, new Set()), Tip.Siege);
    assert.equal(next(attacked, new Set([Tip.Siege])), Tip.Hq);
    assert.equal(next(START, new Set(Object.values(Tip))), null);
  });
});
