import type { Look, Point } from "#/src/games/cat-pier/game/lake.ts";
import type { Item } from "#/src/games/cat-pier/game/shop.ts";
import type { Team, Voice } from "#/src/games/cat-pier/game/tuning.ts";

export enum Phase {
  Countdown = "countdown",
  Fishing = "fishing",
  Shop = "shop",
  Over = "over",
}

export enum Step {
  Aim = "aim",
  Flight = "flight",
  Wait = "wait",
  Nibble = "nibble",
  Bite = "bite",
  Fight = "fight",
  Back = "back",
}

export enum Judgement {
  Hit = "hit",
  Miss = "miss",
}

export enum Sound {
  Cast = "cast",
  Plop = "plop",
  Nibble = "nibble",
  Bite = "bite",
  Hooked = "hooked",
  Snap = "snap",
  Catch = "catch",
  Fail = "fail",
  Bell = "bell",
  Coin = "coin",
}

export interface Note {
  readonly id: number;
  readonly lane: number;
  readonly at: number;
}

export type MatchEvent =
  | {
      readonly type: "say";
      readonly team: Team;
      readonly speaker: string;
      readonly voice: Voice;
      readonly text: string;
    }
  | { readonly type: "msg"; readonly team: Team; readonly text: string }
  | { readonly type: "sfx"; readonly team: Team | null; readonly sound: Sound }
  | {
      readonly type: "ripple";
      readonly x: number;
      readonly z: number;
      readonly size: number;
    }
  | {
      readonly type: "pop";
      readonly team: Team;
      readonly text: string;
      readonly quality: number;
    }
  | {
      readonly type: "notes";
      readonly team: Team;
      readonly notes: readonly Note[];
    }
  | { readonly type: "notesStop"; readonly team: Team }
  | {
      readonly type: "caught";
      readonly team: Team;
      readonly species: number;
      readonly value: number;
    }
  | { readonly type: "snow"; readonly team: Team; readonly seconds: number };

export interface PierView {
  readonly team: Team;
  readonly step: Step;
  readonly look: Look;
  readonly bob: Point | null;
  readonly hooked: number;
  readonly tension: number;
  readonly progress: number;
  readonly onFish: boolean;
  readonly pending: number;
  readonly score: number;
  readonly count: number;
  readonly yarn: number;
  readonly owned: readonly Item[];
  readonly ready: boolean;
}

export interface FishView {
  readonly id: number;
  readonly species: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly hooked: boolean;
}

export interface Snapshot {
  readonly phase: Phase;
  readonly round: number;
  readonly timeLeft: number;
  readonly piers: readonly PierView[];
  readonly fish: readonly FishView[];
}
