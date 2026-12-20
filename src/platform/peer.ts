import { Failure, NetworkError } from "#/src/platform/failure.ts";
import { Peer as PeerJs, type DataConnection } from "peerjs";

export interface Link {
  readonly send: (data: Uint8Array) => void;
  readonly onReceive: (handler: (data: Uint8Array) => void) => void;
  readonly onClose: (handler: () => void) => void;
  readonly congested: () => boolean;
  readonly relayed: () => Promise<boolean>;
  readonly close: () => void;
}

export interface Room {
  readonly onGuest: (handler: (link: Link) => void) => void;
  readonly close: () => void;
}

const PEER_ID_PREFIX = "couch-arcade-";

const CONNECT_TIMEOUT_MS = 15_000;

const CONGESTED_BYTES = 65_536;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function relayedOf(connection: RTCPeerConnection): Promise<boolean> {
  const report = await connection.getStats();
  const entries: Record<string, unknown>[] = [];
  report.forEach((entry: unknown) => {
    if (isRecord(entry)) {
      entries.push(entry);
    }
  });
  const pair = entries.find(
    (entry) =>
      entry["type"] === "candidate-pair" &&
      entry["state"] === "succeeded" &&
      entry["nominated"] === true,
  );
  if (pair === undefined) {
    return false;
  }
  const local = entries.find(
    (entry) => entry["id"] === pair["localCandidateId"],
  );
  const remote = entries.find(
    (entry) => entry["id"] === pair["remoteCandidateId"],
  );
  return (
    local?.["candidateType"] === "relay" ||
    remote?.["candidateType"] === "relay"
  );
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
    congested() {
      return connection.dataChannel.bufferedAmount > CONGESTED_BYTES;
    },
    async relayed() {
      try {
        return await relayedOf(connection.peerConnection);
      } catch {
        return false;
      }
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

class Diagnosis {
  private readonly candidates = new Set<string>();
  private ice = "new";

  public watch(connection: RTCPeerConnection, onFailed: () => void): void {
    connection.addEventListener("icecandidate", (event) => {
      const type = event.candidate?.type;
      if (type !== undefined && type !== null) {
        this.candidates.add(type);
      }
    });
    connection.addEventListener("iceconnectionstatechange", () => {
      this.ice = connection.iceConnectionState;
      if (this.ice === "failed") {
        onFailed();
      }
    });
  }

  public text(stage: string): string {
    const found =
      this.candidates.size === 0 ? "none" : [...this.candidates].join(", ");
    return `${stage} · ICE ${this.ice} · own addresses: ${found}`;
  }
}

export function joinRoom(roomCode: string): Promise<Link> {
  const peer = new PeerJs();
  const diagnosis = new Diagnosis();
  let stage = "game server";
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      fail(stage === "game server" ? Failure.Unreachable : Failure.NoPath);
    }, CONNECT_TIMEOUT_MS);

    function fail(failure: Failure): void {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      peer.destroy();
      reject(new NetworkError(failure, diagnosis.text(stage)));
    }

    peer.on("open", () => {
      stage = "host device";
      const connection = peer.connect(peerIdOf(roomCode), {
        reliable: false,
        serialization: "raw",
      });
      diagnosis.watch(connection.peerConnection, () => {
        fail(Failure.NoPath);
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
