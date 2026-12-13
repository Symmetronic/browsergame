import * as RoomCode from "#/src/net/room-code.ts";
import { createSeededRandom } from "#/tests/utils/random.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SAMPLES = 100;

describe("room code", () => {
  it("creates codes that parse back to themselves", () => {
    const random = createSeededRandom(1);
    for (let sample = 0; sample < SAMPLES; sample++) {
      const code = RoomCode.create(random);
      assert.equal(RoomCode.parse(code), code);
    }
  });

  it("accepts typed codes and invite link fragments", () => {
    assert.equal(RoomCode.parse(" ab cd2 "), "ABCD2");
    assert.equal(RoomCode.parse("#XYZ23"), "XYZ23");
  });

  it("rejects codes of the wrong length or with ambiguous characters", () => {
    assert.equal(RoomCode.parse("ABCD"), null);
    assert.equal(RoomCode.parse("ABCDEF"), null);
    assert.equal(RoomCode.parse("ABCD0"), null);
    assert.equal(RoomCode.parse("ABCDI"), null);
    assert.equal(RoomCode.parse(""), null);
  });
});
