import { Peer as PeerJs, type DataConnection } from "peerjs";

export interface Link {
  readonly send: (data: Uint8Array) => void;
  readonly onReceive: (handler: (data: Uint8Array) => void) => void;
  readonly onClose: (handler: () => void) => void;
  readonly close: () => void;
}

export interface Room {
  readonly onGuest: (handler: (link: Link) => void) => void;
  readonly close: () => void;
}

export enum Failure {
  RoomTaken = "room-taken",
  RoomNotFound = "room-not-found",
  Unreachable = "unreachable",
}

export class NetworkError extends Error {
  public readonly failure: Failure;

  public constructor(failure: Failure) {
    super(failure);
    this.failure = failure;
  }
}

const PEER_ID_PREFIX = "fuse-blobs-";

const CONNECT_TIMEOUT_MS = 15_000;

function peerIdOf(roomCode: string): string {
  return `${PEER_ID_PREFIX}${roomCode.toLowerCase()}`;
}

function failureOf(type: string, missingPeer: Failure): Failure {
  switch (type) {
    case "unavailable-id": {
      return Failure.RoomTaken;
    }
    case "peer-unavailable": {
      return missingPeer;
    }
    default: {
      return Failure.Unreachable;
    }
  }
}

function toBytes(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (data instanceof Uint8Array) {
    return data;
  }
  return null;
}

function linkOf(connection: DataConnection, onDone: () => void): Link {
  const receivers: ((data: Uint8Array) => void)[] = [];
  const closers: (() => void)[] = [];
  let closed = false;

  function finish(): void {
    if (closed) {
      return;
    }
    closed = true;
    onDone();
    for (const handler of closers) {
      handler();
    }
  }

  connection.on("data", (data) => {
    const bytes = toBytes(data);
    if (bytes !== null) {
      for (const handler of receivers) {
        handler(bytes);
      }
    }
  });
  connection.on("close", finish);
  connection.on("error", finish);
  connection.peerConnection.addEventListener("connectionstatechange", () => {
    const state = connection.peerConnection.connectionState;
    if (state === "failed" || state === "closed") {
      finish();
    }
  });

  return {
    send(data) {
      if (connection.open && !closed) {
        void connection.send(data);
      }
    },
    onReceive(handler) {
      receivers.push(handler);
    },
    onClose(handler) {
      closers.push(handler);
    },
    close() {
      closers.length = 0;
      finish();
      connection.close();
    },
  };
}

export function openRoom(roomCode: string): Promise<Room> {
  const peer = new PeerJs(peerIdOf(roomCode));
  const waiting: Link[] = [];
  let deliver: ((link: Link) => void) | null = null;

  peer.on("connection", (connection) => {
    connection.on("open", () => {
      const link = linkOf(connection, () => undefined);
      if (deliver === null) {
        waiting.push(link);
      } else {
        deliver(link);
      }
    });
  });
  peer.on("disconnected", () => {
    if (!peer.destroyed) {
      peer.reconnect();
    }
  });

  return new Promise((resolve, reject) => {
    peer.on("open", () => {
      resolve({
        onGuest(handler) {
          deliver = handler;
          for (const link of waiting.splice(0)) {
            handler(link);
          }
        },
        close() {
          peer.destroy();
        },
      });
    });
    peer.on("error", (error) => {
      if (!peer.open) {
        peer.destroy();
        reject(new NetworkError(failureOf(error.type, Failure.Unreachable)));
      }
    });
  });
}

export function joinRoom(roomCode: string): Promise<Link> {
  const peer = new PeerJs();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      fail(Failure.Unreachable);
    }, CONNECT_TIMEOUT_MS);

    function fail(failure: Failure): void {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      peer.destroy();
      reject(new NetworkError(failure));
    }

    peer.on("open", () => {
      const connection = peer.connect(peerIdOf(roomCode), {
        reliable: false,
        serialization: "raw",
      });
      connection.on("open", () => {
        settled = true;
        clearTimeout(timeout);
        resolve(
          linkOf(connection, () => {
            peer.destroy();
          }),
        );
      });
    });
    peer.on("error", (error) => {
      fail(failureOf(error.type, Failure.RoomNotFound));
    });
  });
}
