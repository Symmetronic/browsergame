import type * as Peer from "#/src/platform/peer.ts";

interface Endpoint {
  readonly link: Peer.Link;
  readonly receive: (data: Uint8Array) => void;
  readonly hangUp: () => void;
}

export interface Wire {
  readonly host: Peer.Link;
  readonly guest: Peer.Link;
  readonly flush: (order?: "in-order" | "reversed") => void;
  readonly bytesToGuest: () => number;
  readonly bytesToHost: () => number;
  readonly cut: () => void;
}

function endpoint(
  send: (data: Uint8Array) => void,
  onClosed: () => void,
): Endpoint {
  const receivers: ((data: Uint8Array) => void)[] = [];
  const closers: (() => void)[] = [];
  let open = true;
  function hangUp(): void {
    if (!open) {
      return;
    }
    open = false;
    for (const handler of closers) {
      handler();
    }
  }
  return {
    link: {
      send(data) {
        if (open) {
          send(data);
        }
      },
      onReceive: (handler) => receivers.push(handler),
      onClose: (handler) => closers.push(handler),
      congested: () => false,
      relayed: () => Promise.resolve(false),
      close() {
        closers.length = 0;
        hangUp();
        onClosed();
      },
    },
    receive(data) {
      if (open) {
        for (const handler of receivers) {
          handler(data);
        }
      }
    },
    hangUp,
  };
}

function createWire(): Wire {
  const inFlight: (() => void)[] = [];
  let toGuest = 0;
  let toHost = 0;
  const host: Endpoint = endpoint(
    (data) => {
      toGuest += data.length;
      inFlight.push(() => {
        guest.receive(data);
      });
    },
    () => {
      guest.hangUp();
    },
  );
  const guest: Endpoint = endpoint(
    (data) => {
      toHost += data.length;
      inFlight.push(() => {
        host.receive(data);
      });
    },
    () => {
      host.hangUp();
    },
  );
  return {
    host: host.link,
    guest: guest.link,
    flush(order = "in-order") {
      const batch = inFlight.splice(0);
      for (const deliver of order === "reversed" ? batch.reverse() : batch) {
        deliver();
      }
    },
    bytesToGuest: () => toGuest,
    bytesToHost: () => toHost,
    cut() {
      host.hangUp();
      guest.hangUp();
    },
  };
}

export function createRoom(): {
  readonly room: Peer.Room;
  readonly connect: () => Wire;
  readonly closed: () => boolean;
} {
  let deliver: ((link: Peer.Link) => void) | null = null;
  let closed = false;
  return {
    room: {
      onGuest(handler) {
        deliver = handler;
      },
      close() {
        closed = true;
      },
    },
    connect() {
      const wire = createWire();
      deliver?.(wire.host);
      return wire;
    },
    closed: () => closed,
  };
}

export class ManualClock {
  private time = 0;

  public now = (): number => this.time;

  public advance(milliseconds: number): number {
    this.time += milliseconds;
    return this.time;
  }
}
