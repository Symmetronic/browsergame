import { createRoomCode, parseRoomCode } from "#/src/net/room-code.ts";
import { createSeededRandom } from "#/tests/utils/random.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SAMPLES = 100;

describe("room code", () => {
  it("creates codes that parse back to themselves", () => {
    const random = createSeededRandom(1);
    for (let sample = 0; sample < SAMPLES; sample++) {
      const code = createRoomCode(random);
      assert.equal(parseRoomCode(code), code);
    }
  });

  it("accepts typed codes and invite link fragments", () => {
    assert.equal(parseRoomCode(" ab cd2 "), "ABCD2");
    assert.equal(parseRoomCode("#XYZ23"), "XYZ23");
  });

  it("rejects codes of the wrong length or with ambiguous characters", () => {
    assert.equal(parseRoomCode("ABCD"), null);
    assert.equal(parseRoomCode("ABCDEF"), null);
    assert.equal(parseRoomCode("ABCD0"), null);
    assert.equal(parseRoomCode("ABCDI"), null);
    assert.equal(parseRoomCode(""), null);
  });
});
