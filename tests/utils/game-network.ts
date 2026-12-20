import type * as Game from "#/src/kit/game.ts";

type Net = Pick<
  Game.Context,
  "players" | "me" | "host" | "channels" | "onLeave" | "onRejoin" | "latency"
>;

export interface GameNetwork {
  readonly net: (slot: number) => Net;
  readonly flush: () => void;
  readonly bytesTo: (slot: number) => number;
  readonly leave: (slot: number) => void;
  readonly rejoin: (slot: number) => void;
}

interface Endpoint {
  readonly channel: Game.Channel;
  readonly receive: (data: Uint8Array) => void;
  readonly connect: (other: Endpoint) => void;
}

export function createGameNetwork(
  players: readonly Game.Player[],
  host: number,
): GameNetwork {
  const inFlight: (() => void)[] = [];
  const received = new Map<number, number>();
  const gone = new Set<number>();
  const leaveHandlers = new Map<number, ((slot: number) => void)[]>();
  const rejoinHandlers = new Map<number, ((slot: number) => void)[]>();
  const channels = new Map<number, Game.Channel[]>();

  function endpoint(from: number, to: number): Endpoint {
    const handlers: ((data: Uint8Array) => void)[] = [];
    let peer: Endpoint | null = null;
    const send = (data: Uint8Array): void => {
      if (gone.has(from) || gone.has(to)) {
        return;
      }
      received.set(to, (received.get(to) ?? 0) + data.length);
      inFlight.push(() => {
        peer?.receive(data);
      });
    };
    return {
      channel: {
        slot: to,
        send,
        sendUnordered: send,
        onMessage: (handler) => {
          handlers.push(handler);
        },
      },
      receive(data) {
        if (!gone.has(from) && !gone.has(to)) {
          for (const handler of handlers) {
            handler(data);
          }
        }
      },
      connect(other) {
        peer = other;
      },
    };
  }

  for (const player of players) {
    channels.set(player.slot, []);
    leaveHandlers.set(player.slot, []);
    rejoinHandlers.set(player.slot, []);
  }
  for (const player of players) {
    if (player.slot === host) {
      continue;
    }
    const atHost = endpoint(host, player.slot);
    const atGuest = endpoint(player.slot, host);
    atHost.connect(atGuest);
    atGuest.connect(atHost);
    channels.get(host)?.push(atHost.channel);
    channels.get(player.slot)?.push(atGuest.channel);
  }

  return {
    net(slot) {
      return {
        players,
        me: slot,
        host,
        channels: channels.get(slot) ?? [],
        latency: () => null,
        onLeave: (handler) => {
          leaveHandlers.get(slot)?.push(handler);
        },
        onRejoin: (handler) => {
          rejoinHandlers.get(slot)?.push(handler);
        },
      };
    },
    flush() {
      for (const deliver of inFlight.splice(0)) {
        deliver();
      }
    },
    bytesTo: (slot) => received.get(slot) ?? 0,
    leave(slot) {
      gone.add(slot);
      for (const [other, handlers] of leaveHandlers) {
        if (other !== slot) {
          for (const handler of handlers) {
            handler(slot);
          }
        }
      }
    },
    rejoin(slot) {
      for (const handler of rejoinHandlers.get(host) ?? []) {
        handler(slot);
      }
    },
  };
}
