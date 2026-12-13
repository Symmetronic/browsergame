import * as Simulation from "#/src/game/simulation.ts";
import * as Protocol from "#/src/net/protocol.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SECONDS = 5;

const PADDLE_X = 3.5;

const SENT_AT = 1234;

function viaJson(message: unknown): unknown {
  return JSON.parse(JSON.stringify(message));
}

describe("protocol", () => {
  it("restores a host snapshot sent as JSON", () => {
    const { state, events } = Simulation.step(
      Simulation.createMatch(),
      SECONDS,
      () => 0,
    );
    const snapshot = {
      type: "snapshot",
      state,
      events,
      rematchVotes: ["north"],
    } as const;

    assert.deepEqual(Protocol.parseHostMessage(viaJson(snapshot)), snapshot);
  });

  it("restores guest messages sent as JSON", () => {
    for (const message of [
      { type: "paddle", x: PADDLE_X },
      { type: "rematch" },
      { type: "ping", sentAt: SENT_AT, latency: 0 },
    ] as const) {
      assert.deepEqual(Protocol.parseGuestMessage(viaJson(message)), message);
    }
  });

  it("rejects malformed or unknown messages", () => {
    const { state } = Simulation.step(
      Simulation.createMatch(),
      SECONDS,
      () => 0,
    );

    for (const data of [
      null,
      "paddle",
      { type: "paddle", x: "left" },
      { type: "paddle", x: Number.NaN },
      { type: "teleport" },
    ]) {
      assert.equal(Protocol.parseGuestMessage(data), null);
    }
    for (const data of [
      { type: "pong" },
      { type: "snapshot", state, events: [], rematchVotes: ["east"] },
      {
        type: "snapshot",
        state: { ...state, phase: "paused" },
        events: [],
        rematchVotes: [],
      },
      {
        type: "snapshot",
        state,
        events: [{ type: "score", side: 1 }],
        rematchVotes: [],
      },
    ]) {
      assert.equal(Protocol.parseHostMessage(data), null);
    }
  });
});
