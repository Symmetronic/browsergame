export const MAX_PLAYERS = 8;

export interface Player {
  readonly slot: number;
  readonly name: string;
}

export interface Channel {
  readonly slot: number;
  readonly send: (data: Uint8Array) => void;
  readonly sendUnordered: (data: Uint8Array) => void;
  readonly onMessage: (handler: (data: Uint8Array) => void) => void;
}

export interface Context {
  readonly root: HTMLElement;
  readonly players: readonly Player[];
  readonly me: number;
  readonly host: number;
  readonly channels: readonly Channel[];
  readonly latency: () => number | null;
  readonly onLeave: (handler: (slot: number) => void) => void;
  readonly onRejoin: (handler: (slot: number) => void) => void;
  readonly backToLobby: (() => void) | null;
  readonly leave: () => void;
}

export interface Running {
  readonly dispose: () => void;
}

interface Module {
  readonly start: (context: Context) => Running;
}

export interface Manifest {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly load: () => Promise<Module>;
}
