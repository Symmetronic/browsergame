import { Peer, type DataConnection } from "peerjs";

export interface PeerLink {
  readonly send: (message: unknown) => void;
  readonly onMessage: (handler: (message: unknown) => void) => void;
  readonly onClose: (handler: () => void) => void;
  readonly close: () => void;
}

export declare namespace PeerLink {
  interface Room {
    readonly guest: Promise<PeerLink>;
    readonly close: () => void;
  }

  type NetworkErrorKind = "room-taken" | "room-not-found" | "unreachable";

  type NetworkError = InstanceType<(typeof PeerLink)["NetworkError"]>;
}

type NetworkErrorKind = PeerLink.NetworkErrorKind;

class NetworkError extends Error {
  public readonly kind: NetworkErrorKind;

  public constructor(kind: NetworkErrorKind) {
    super(kind);
    this.kind = kind;
  }
}

const PEER_ID_PREFIX = "neon-rally-";

const JOIN_TIMEOUT_MS = 15_000;

function peerIdOf(roomCode: string): string {
  return `${PEER_ID_PREFIX}${roomCode.toLowerCase()}`;
}

function toNetworkError(
  type: string,
  missingPeer: NetworkErrorKind,
): NetworkError {
  switch (type) {
    case "unavailable-id": {
      return new NetworkError("room-taken");
    }
    case "peer-unavailable": {
      return new NetworkError(missingPeer);
    }
    default: {
      return new NetworkError("unreachable");
    }
  }
}

function linkOf(peer: Peer, connection: DataConnection): PeerLink {
  const messageHandlers: ((message: unknown) => void)[] = [];
  const closeHandlers: (() => void)[] = [];
  let closed = false;

  function finish(): void {
    if (closed) {
      return;
    }
    closed = true;
    peer.destroy();
    for (const handler of closeHandlers) {
      handler();
    }
  }

  connection.on("data", (data) => {
    for (const handler of messageHandlers) {
      handler(data);
    }
  });
  connection.on("close", finish);
  connection.on("error", finish);
  peer.on("error", (error) => {
    if (error.type !== "network" && error.type !== "disconnected") {
      finish();
    }
  });

  return {
    send(message) {
      if (connection.open) {
        void connection.send(message);
      }
    },
    onMessage(handler) {
      messageHandlers.push(handler);
    },
    onClose(handler) {
      closeHandlers.push(handler);
    },
    close() {
      closeHandlers.length = 0;
      connection.close();
      closed = true;
      peer.destroy();
    },
  };
}

function openRoom(roomCode: string): Promise<PeerLink.Room> {
  const peer = new Peer(peerIdOf(roomCode));
  let hasGuest = false;
  return new Promise((resolveRoom, rejectRoom) => {
    const guest = new Promise<PeerLink>((resolveGuest) => {
      peer.on("connection", (connection) => {
        if (hasGuest) {
          connection.close();
          return;
        }
        hasGuest = true;
        connection.on("open", () => {
          resolveGuest(linkOf(peer, connection));
        });
      });
    });
    peer.on("open", () => {
      resolveRoom({
        guest,
        close() {
          peer.destroy();
        },
      });
    });
    peer.on("error", (error) => {
      if (!peer.open && !hasGuest) {
        peer.destroy();
        rejectRoom(toNetworkError(error.type, "unreachable"));
      }
    });
  });
}

function joinRoom(roomCode: string): Promise<PeerLink> {
  const peer = new Peer();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      fail(new NetworkError("unreachable"));
    }, JOIN_TIMEOUT_MS);

    function fail(error: NetworkError): void {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      peer.destroy();
      reject(error);
    }

    peer.on("open", () => {
      const connection = peer.connect(peerIdOf(roomCode), {
        reliable: true,
        serialization: "json",
      });
      connection.on("open", () => {
        settled = true;
        clearTimeout(timeout);
        resolve(linkOf(peer, connection));
      });
    });
    peer.on("error", (error) => {
      fail(toNetworkError(error.type, "room-not-found"));
    });
  });
}

export const PeerLink = { openRoom, joinRoom, NetworkError } as const;
