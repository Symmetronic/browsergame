import * as Binary from "#/src/kit/binary.ts";
import type * as Peer from "#/src/platform/peer.ts";

export type Clock = () => number;

export interface Connection {
  readonly sendControl: (message: unknown) => void;
  readonly sendGame: (match: number, data: Uint8Array) => void;
  readonly sendGameUnordered: (match: number, data: Uint8Array) => void;
  readonly onControl: (handler: (message: unknown) => void) => void;
  readonly onGame: (handler: (match: number, data: Uint8Array) => void) => void;
  readonly onClose: (handler: () => void) => void;
  readonly lastHeard: () => number;
  readonly relayed: () => Promise<boolean>;
  readonly close: () => void;
}

const CONTROL_FRAME = 1;

const GAME_FRAME = 2;

const UNORDERED_GAME_FRAME = 3;

const MAX_BUFFERED = 256;

type Frame =
  | { readonly kind: "control"; readonly message: unknown }
  | {
      readonly kind: "game";
      readonly match: number;
      readonly data: Uint8Array;
    };

interface Decoded {
  readonly frame: Frame;
  readonly sequence: number | null;
}

class Sequencer<T> {
  private expected = 0;
  private readonly waiting = new Map<number, T>();

  public accept(sequence: number | null, item: T): T[] {
    if (sequence === null) {
      return [item];
    }
    if (sequence < this.expected || this.waiting.size > MAX_BUFFERED) {
      return [];
    }
    this.waiting.set(sequence, item);
    const ready: T[] = [];
    for (
      let next = this.waiting.get(this.expected);
      next !== undefined;
      next = this.waiting.get(this.expected)
    ) {
      this.waiting.delete(this.expected);
      this.expected += 1;
      ready.push(next);
    }
    return ready;
  }
}

export function create(link: Peer.Link, clock: Clock): Connection {
  const controlHandlers: ((message: unknown) => void)[] = [];
  const gameHandlers: ((match: number, data: Uint8Array) => void)[] = [];
  const sequencer = new Sequencer<Frame>();
  let heard = clock();
  let sent = 0;

  function nextSequence(): number {
    sent += 1;
    return sent - 1;
  }

  link.onReceive((bytes) => {
    const decoded = decode(bytes);
    if (decoded === null) {
      return;
    }
    heard = clock();
    for (const frame of sequencer.accept(decoded.sequence, decoded.frame)) {
      if (frame.kind === "control") {
        for (const handler of controlHandlers) {
          handler(frame.message);
        }
      } else {
        for (const handler of gameHandlers) {
          handler(frame.match, frame.data);
        }
      }
    }
  });

  return {
    sendControl(message) {
      const writer = new Binary.Writer();
      writer.u8(CONTROL_FRAME);
      writer.u32(nextSequence());
      writer.raw(new TextEncoder().encode(JSON.stringify(message)));
      link.send(writer.finish());
    },
    sendGame(match, data) {
      const writer = new Binary.Writer();
      writer.u8(GAME_FRAME);
      writer.u32(nextSequence());
      writer.u32(match);
      writer.raw(data);
      link.send(writer.finish());
    },
    sendGameUnordered(match, data) {
      if (link.congested()) {
        return;
      }
      const writer = new Binary.Writer();
      writer.u8(UNORDERED_GAME_FRAME);
      writer.u32(match);
      writer.raw(data);
      link.send(writer.finish());
    },
    onControl(handler) {
      controlHandlers.push(handler);
    },
    onGame(handler) {
      gameHandlers.push(handler);
    },
    onClose: link.onClose,
    lastHeard: () => heard,
    relayed: link.relayed,
    close: link.close,
  };
}

function decode(bytes: Uint8Array): Decoded | null {
  try {
    const reader = new Binary.Reader(bytes);
    switch (reader.u8()) {
      case CONTROL_FRAME: {
        const sequence = reader.u32();
        const message: unknown = JSON.parse(
          new TextDecoder().decode(reader.rest()),
        );
        return { frame: { kind: "control", message }, sequence };
      }
      case GAME_FRAME: {
        const sequence = reader.u32();
        const match = reader.u32();
        return {
          frame: { kind: "game", match, data: reader.rest().slice() },
          sequence,
        };
      }
      case UNORDERED_GAME_FRAME: {
        const match = reader.u32();
        return {
          frame: { kind: "game", match, data: reader.rest().slice() },
          sequence: null,
        };
      }
      default: {
        return null;
      }
    }
  } catch {
    return null;
  }
}
