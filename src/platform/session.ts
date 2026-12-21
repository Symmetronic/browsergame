import type * as Game from "#/src/kit/game.ts";
import * as Lobby from "#/src/platform/lobby.ts";

export enum Role {
  Host = "host",
  Guest = "guest",
}

export enum Ending {
  HostLeft = "host-left",
  RoomFull = "room-full",
  Outdated = "outdated",
  ConnectionLost = "connection-lost",
}

export type Event =
  | { readonly type: "lobby" }
  | { readonly type: "quality" }
  | { readonly type: "ended"; readonly ending: Ending };

export interface Quality {
  readonly slot: number;
  readonly rtt: number | null;
  readonly relay: boolean;
}

export type Trouble =
  | { readonly kind: "quiet" }
  | { readonly kind: "reconnecting"; readonly left: number }
  | { readonly kind: "waiting"; readonly names: readonly string[] };

export interface Match {
  readonly number: number;
  readonly game: string;
  readonly players: readonly Game.Player[];
  readonly me: number;
  readonly host: number;
  readonly channels: readonly Game.Channel[];
  readonly onLeave: (handler: (slot: number) => void) => void;
  readonly onRejoin: (handler: (slot: number) => void) => void;
  readonly backToLobby: (() => void) | null;
}

export interface HostControls {
  readonly selectGame: (game: string | null) => void;
  readonly start: () => void;
  readonly invite: () => Promise<string>;
}

export interface Session {
  readonly role: Role;
  readonly controls: HostControls | null;
  readonly roomCode: () => string | null;
  readonly me: () => number | null;
  readonly lobby: () => Lobby.State;
  readonly latency: () => number | null;
  readonly quality: () => readonly Quality[];
  readonly trouble: (now: number) => Trouble | null;
  readonly match: () => Match | null;
  readonly onEvent: (handler: (event: Event) => void) => void;
  readonly advance: (now: number) => void;
  readonly leave: () => void;
}

export function waitingFor(state: Lobby.State): Trouble | null {
  const names = Lobby.awayPlayers(state).map((entry) => entry.name);
  return names.length === 0 ? null : { kind: "waiting", names };
}

export const PING_EVERY_MS = 1000;

export const TIMEOUT_MS = 8000;

export const QUIET_MS = 2500;

export const RESERVE_MS = 30_000;

export const RETRY_MS = 2000;

export const QUALITY_EVERY_MS = 2000;

export const BYE_MS = 250;

const MAX_QUEUED = 1024;

export interface Peer {
  readonly slot: number;
  readonly send: (data: Uint8Array) => void;
  readonly sendUnordered: (data: Uint8Array) => void;
}

class Inbox {
  private readonly handlers: ((data: Uint8Array) => void)[] = [];
  private queue: Uint8Array[] = [];

  public deliver(data: Uint8Array): void {
    if (this.handlers.length === 0) {
      if (this.queue.length < MAX_QUEUED) {
        this.queue.push(data);
      }
      return;
    }
    for (const handler of this.handlers) {
      handler(data);
    }
  }

  public listen(handler: (data: Uint8Array) => void): void {
    this.handlers.push(handler);
    const waiting = this.queue;
    this.queue = [];
    for (const data of waiting) {
      handler(data);
    }
  }
}

export interface LinkOptions {
  readonly lobby: Lobby.State;
  readonly match: Lobby.Match;
  readonly me: number;
  readonly host: number;
  readonly peers: readonly Peer[];
  readonly backToLobby: (() => void) | null;
}

export class MatchLink {
  public readonly match: Match;
  private readonly inboxes = new Map<number, Inbox>();
  private readonly leaveHandlers: ((slot: number) => void)[] = [];
  private readonly rejoinHandlers: ((slot: number) => void)[] = [];
  private readonly gone = new Set<number>();
  private open = true;

  public constructor(options: LinkOptions) {
    const { lobby, match } = options;
    const channels = options.peers.map((peer) => this.channel(peer));
    this.match = {
      number: match.number,
      game: match.game,
      players: lobby.players.filter((entry) =>
        match.slots.includes(entry.slot),
      ),
      me: options.me,
      host: options.host,
      channels,
      onLeave: (handler) => {
        this.leaveHandlers.push(handler);
      },
      onRejoin: (handler) => {
        this.rejoinHandlers.push(handler);
      },
      backToLobby: options.backToLobby,
    };
  }

  public deliver(slot: number, data: Uint8Array): void {
    if (this.open && !this.gone.has(slot)) {
      this.inboxes.get(slot)?.deliver(data);
    }
  }

  public left(slot: number): void {
    if (
      !this.open ||
      this.gone.has(slot) ||
      !this.match.players.some((entry) => entry.slot === slot)
    ) {
      return;
    }
    this.gone.add(slot);
    for (const handler of this.leaveHandlers) {
      handler(slot);
    }
  }

  public rejoined(slot: number): void {
    if (
      !this.open ||
      this.gone.has(slot) ||
      !this.match.players.some((entry) => entry.slot === slot)
    ) {
      return;
    }
    for (const handler of this.rejoinHandlers) {
      handler(slot);
    }
  }

  public close(): void {
    this.open = false;
  }

  private channel(peer: Peer): Game.Channel {
    const inbox = new Inbox();
    this.inboxes.set(peer.slot, inbox);
    return {
      slot: peer.slot,
      send: (data) => {
        if (this.open && !this.gone.has(peer.slot)) {
          peer.send(data);
        }
      },
      sendUnordered: (data) => {
        if (this.open && !this.gone.has(peer.slot)) {
          peer.sendUnordered(data);
        }
      },
      onMessage: (handler) => {
        inbox.listen(handler);
      },
    };
  }
}
