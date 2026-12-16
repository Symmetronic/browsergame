import * as Protocol from "#/src/games/fuse-blobs/net/protocol.ts";
import type * as Game from "#/src/kit/game.ts";

export interface ToGuest {
  readonly slot: number;
  readonly send: (message: Protocol.HostControl) => void;
  readonly sendSnapshot: (snapshot: Protocol.Snapshot) => void;
  readonly onMessage: (
    handler: (message: Protocol.GuestMessage) => void,
  ) => void;
}

export interface ToHost {
  readonly send: (message: Protocol.GuestControl) => void;
  readonly sendInputs: (inputs: Protocol.Inputs) => void;
  readonly onMessage: (
    handler: (message: Protocol.HostMessage) => void,
  ) => void;
}

export function toGuest(channel: Game.Channel): ToGuest {
  return {
    slot: channel.slot,
    send(message) {
      channel.send(Protocol.encodeControl(message));
    },
    sendSnapshot(snapshot) {
      channel.sendUnordered(Protocol.encodeSnapshot(snapshot));
    },
    onMessage(handler) {
      channel.onMessage((data) => {
        const message = Protocol.decodeGuest(data);
        if (message !== null) {
          handler(message);
        }
      });
    },
  };
}

export function toHost(channel: Game.Channel): ToHost {
  return {
    send(message) {
      channel.send(Protocol.encodeControl(message));
    },
    sendInputs(inputs) {
      channel.sendUnordered(Protocol.encodeInputs(inputs));
    },
    onMessage(handler) {
      channel.onMessage((data) => {
        const message = Protocol.decodeHost(data);
        if (message !== null) {
          handler(message);
        }
      });
    },
  };
}
