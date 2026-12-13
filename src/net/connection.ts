import type * as Peer from "#/src/net/peer.ts";
import * as Protocol from "#/src/net/protocol.ts";

export interface ToGuest {
  readonly send: (message: Protocol.HostControl) => void;
  readonly sendSnapshot: (snapshot: Protocol.Snapshot) => void;
  readonly onMessage: (
    handler: (message: Protocol.GuestMessage) => void,
  ) => void;
  readonly onClose: (handler: () => void) => void;
  readonly lastHeard: () => number;
  readonly close: () => void;
}

export interface ToHost {
  readonly send: (message: Protocol.GuestControl) => void;
  readonly sendInputs: (inputs: Protocol.Inputs) => void;
  readonly onMessage: (
    handler: (message: Protocol.HostMessage) => void,
  ) => void;
  readonly onClose: (handler: () => void) => void;
  readonly lastHeard: () => number;
  readonly close: () => void;
}

export type Clock = () => number;

const MAX_BUFFERED = 256;

class Sequencer<T> {
  private expected = 0;
  private readonly waiting = new Map<number, T>();

  public accept(sequence: number | null, message: T): T[] {
    if (sequence === null) {
      return [message];
    }
    if (sequence < this.expected || this.waiting.size > MAX_BUFFERED) {
      return [];
    }
    this.waiting.set(sequence, message);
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

interface Wired<In> {
  readonly onMessage: (handler: (message: In) => void) => void;
  readonly lastHeard: () => number;
  readonly nextSequence: () => number;
}

function wire<In>(
  link: Peer.Link,
  decode: (data: Uint8Array) => Protocol.Decoded<In> | null,
  clock: Clock,
): Wired<In> {
  const handlers: ((message: In) => void)[] = [];
  const sequencer = new Sequencer<In>();
  let heard = clock();
  let sent = 0;
  link.onReceive((data) => {
    const decoded = decode(data);
    if (decoded === null) {
      return;
    }
    heard = clock();
    for (const message of sequencer.accept(decoded.sequence, decoded.message)) {
      for (const handler of handlers) {
        handler(message);
      }
    }
  });
  return {
    onMessage(handler) {
      handlers.push(handler);
    },
    lastHeard: () => heard,
    nextSequence() {
      sent += 1;
      return sent - 1;
    },
  };
}

export function toGuest(link: Peer.Link, clock: Clock): ToGuest {
  const wired = wire(link, Protocol.decodeGuest, clock);
  return {
    send(message) {
      link.send(Protocol.encodeControl(wired.nextSequence(), message));
    },
    sendSnapshot(snapshot) {
      link.send(Protocol.encodeSnapshot(snapshot));
    },
    onMessage: wired.onMessage,
    onClose: link.onClose,
    lastHeard: wired.lastHeard,
    close: link.close,
  };
}

export function toHost(link: Peer.Link, clock: Clock): ToHost {
  const wired = wire(link, Protocol.decodeHost, clock);
  return {
    send(message) {
      link.send(Protocol.encodeControl(wired.nextSequence(), message));
    },
    sendInputs(inputs) {
      link.send(Protocol.encodeInputs(inputs));
    },
    onMessage: wired.onMessage,
    onClose: link.onClose,
    lastHeard: wired.lastHeard,
    close: link.close,
  };
}
