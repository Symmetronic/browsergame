import type * as Arena from "#/src/game/arena.ts";
import type * as Bot from "#/src/game/bot.ts";
import type * as Match from "#/src/game/match.ts";
import * as Round from "#/src/game/round.ts";
import type * as Lobby from "#/src/session/lobby.ts";

export enum Role {
  Local = "local",
  Host = "host",
  Guest = "guest",
}

export enum Ending {
  HostLeft = "host-left",
  RoomFull = "room-full",
  Outdated = "outdated",
  ConnectionLost = "connection-lost",
}

export interface View {
  readonly me: number | null;
  readonly roundNumber: number;
  readonly phase: Match.Phase;
  readonly phaseTick: number;
  readonly scores: readonly number[];
  readonly roundWinner: number | null;
  readonly round: Round.State;
  readonly pendingBombs: readonly number[];
}

export type Event =
  | { readonly type: "lobby" }
  | { readonly type: "emote"; readonly slot: number; readonly emote: number }
  | { readonly type: "ended"; readonly ending: Ending };

export interface HostControls {
  readonly addBot: (difficulty: Bot.Difficulty) => void;
  readonly remove: (slot: number) => void;
  readonly setDifficulty: (slot: number, difficulty: Bot.Difficulty) => void;
  readonly setArena: (arena: Arena.Id | null) => void;
  readonly start: () => void;
  readonly backToLobby: () => void;
}

export interface Session {
  readonly role: Role;
  readonly roomCode: string | null;
  readonly controls: HostControls | null;
  readonly me: () => number | null;
  readonly lobby: () => Lobby.State;
  readonly playing: () => boolean;
  readonly latency: () => number | null;
  readonly view: (now: number) => View | null;
  readonly steer: (direction: Arena.Direction | null) => void;
  readonly bomb: () => void;
  readonly emote: (emote: number) => void;
  readonly onEvent: (handler: (event: Event) => void) => void;
  readonly advance: (now: number) => void;
  readonly leave: () => void;
}

const MS_PER_SECOND = 1000;

export const TICK_MS = MS_PER_SECOND / Round.TICK_RATE;

export const SNAPSHOT_EVERY = 2;

export const PING_EVERY_MS = 1000;

export const TIMEOUT_MS = 8000;

export const EMOTE_COOLDOWN_MS = 700;

export class Steering {
  private held: Arena.Direction | null = null;
  private tapped: Arena.Direction | null = null;

  public steer(direction: Arena.Direction | null): void {
    this.held = direction;
    if (direction !== null) {
      this.tapped = direction;
    }
  }

  public current(): Arena.Direction | null {
    return this.held ?? this.tapped;
  }

  public take(): Arena.Direction | null {
    const direction = this.current();
    this.tapped = null;
    return direction;
  }
}
