import {
  readOutfit,
  type Outfit,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import {
  Judgement,
  Phase,
  Sound,
  Step,
  type FishView,
  type MatchEvent,
  type Note,
  type PierView,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import type { Look, Point } from "#/src/games/cat-pier/game/lake.ts";
import { isItem, type Item } from "#/src/games/cat-pier/game/shop.ts";
import { TEAMS, Voice, type Team } from "#/src/games/cat-pier/game/tuning.ts";
import {
  ROLES,
  type Role,
  type Seat,
} from "#/src/games/cat-pier/session/roles.ts";

export interface Lobby {
  readonly seats: readonly Seat[];
  readonly outfits: readonly {
    readonly slot: number;
    readonly outfit: Outfit;
  }[];
  readonly playing: boolean;
}

export type GuestMessage =
  | { readonly type: "look"; readonly look: Look }
  | {
      readonly type: "swipe";
      readonly lane: number;
      readonly speed: number;
      readonly at: number;
    }
  | { readonly type: "tap"; readonly lane: number; readonly at: number }
  | {
      readonly type: "judge";
      readonly id: number;
      readonly judgement: Judgement;
    }
  | { readonly type: "stray" }
  | { readonly type: "ping"; readonly id: number }
  | { readonly type: "seat"; readonly team: Team; readonly role: Role | null }
  | { readonly type: "outfit"; readonly outfit: Outfit }
  | { readonly type: "buy"; readonly item: Item }
  | { readonly type: "ready"; readonly ready: boolean };

export type HostMessage =
  | { readonly type: "lobby"; readonly lobby: Lobby }
  | { readonly type: "snapshot"; readonly snapshot: Snapshot }
  | { readonly type: "event"; readonly event: MatchEvent }
  | { readonly type: "pong"; readonly id: number; readonly host: number };

class Invalid extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T>(values: readonly T[]): (value: unknown) => value is T {
  return (value: unknown): value is T => values.some((v) => v === value);
}

const isTeam = oneOf(TEAMS);
const isRole = oneOf(ROLES);
const isPhase = oneOf(Object.values(Phase));
const isStep = oneOf(Object.values(Step));
const isSound = oneOf(Object.values(Sound));
const isVoice = oneOf(Object.values(Voice));
const isJudgement = oneOf(Object.values(Judgement));

class Fields {
  private readonly record: Readonly<Record<string, unknown>>;

  public constructor(value: unknown) {
    if (!isRecord(value)) {
      throw new Invalid();
    }
    this.record = value;
  }

  public num(key: string): number {
    const value = this.record[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Invalid();
    }
    return value;
  }

  public str(key: string): string {
    const value = this.record[key];
    if (typeof value !== "string") {
      throw new Invalid();
    }
    return value;
  }

  public bool(key: string): boolean {
    const value = this.record[key];
    if (typeof value !== "boolean") {
      throw new Invalid();
    }
    return value;
  }

  public of<T>(key: string, guard: (value: unknown) => value is T): T {
    const value = this.record[key];
    if (!guard(value)) {
      throw new Invalid();
    }
    return value;
  }

  public maybe<T>(
    key: string,
    guard: (value: unknown) => value is T,
  ): T | null {
    const value = this.record[key];
    return value === null ? null : this.of(key, guard);
  }

  public list(key: string): readonly unknown[] {
    const value = this.record[key];
    if (!Array.isArray(value)) {
      throw new Invalid();
    }
    return value;
  }

  public raw(key: string): unknown {
    return this.record[key];
  }
}

function numbers(value: unknown, length: number): number[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new Invalid();
  }
  return value.map((v) => {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new Invalid();
    }
    return v;
  });
}

const PRECISION = 1000;

function round(value: number): number {
  return Math.round(value * PRECISION) / PRECISION;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

function parse(data: Uint8Array): unknown {
  return JSON.parse(decoder.decode(data));
}

function readLook(value: unknown): Look {
  const f = new Fields(value);
  return { yaw: f.num("yaw"), pitch: f.num("pitch") };
}

function readPoint(value: unknown): Point {
  const [x = 0, y = 0, z = 0] = numbers(value, PAIR_POINT);
  return { x, y, z };
}

const PAIR_POINT = 3;
const FISH_FIELDS = 8;

function writePier(p: PierView): unknown {
  return {
    ...p,
    look: { yaw: round(p.look.yaw), pitch: round(p.look.pitch) },
    bob:
      p.bob === null ? null : [round(p.bob.x), round(p.bob.y), round(p.bob.z)],
    tension: round(p.tension),
    progress: round(p.progress),
  };
}

function readPier(value: unknown): PierView {
  const f = new Fields(value);
  const bob = f.raw("bob");
  return {
    team: f.of("team", isTeam),
    step: f.of("step", isStep),
    look: readLook(f.raw("look")),
    bob: bob === null ? null : readPoint(bob),
    hooked: f.num("hooked"),
    tension: f.num("tension"),
    progress: f.num("progress"),
    onFish: f.bool("onFish"),
    pending: f.num("pending"),
    score: f.num("score"),
    count: f.num("count"),
    yarn: f.num("yarn"),
    owned: f.list("owned").filter(isItem),
    ready: f.bool("ready"),
  };
}

function writeFish(fish: FishView): number[] {
  return [
    fish.id,
    fish.species,
    round(fish.x),
    round(fish.y),
    round(fish.z),
    round(fish.yaw),
    round(fish.pitch),
    fish.hooked ? 1 : 0,
  ];
}

function readFish(value: unknown): FishView {
  const [
    id = 0,
    species = 0,
    x = 0,
    y = 0,
    z = 0,
    yaw = 0,
    pitch = 0,
    hooked = 0,
  ] = numbers(value, FISH_FIELDS);
  return { id, species, x, y, z, yaw, pitch, hooked: hooked === 1 };
}

function writeSnapshot(snapshot: Snapshot): unknown {
  return {
    phase: snapshot.phase,
    round: snapshot.round,
    timeLeft: round(snapshot.timeLeft),
    piers: snapshot.piers.map(writePier),
    fish: snapshot.fish.map(writeFish),
  };
}

function readSnapshot(value: unknown): Snapshot {
  const f = new Fields(value);
  return {
    phase: f.of("phase", isPhase),
    round: f.num("round"),
    timeLeft: f.num("timeLeft"),
    piers: f.list("piers").map(readPier),
    fish: f.list("fish").map(readFish),
  };
}

function readNote(value: unknown): Note {
  const f = new Fields(value);
  return { id: f.num("id"), lane: f.num("lane"), at: f.num("at") };
}

function readEvent(value: unknown): MatchEvent {
  const f = new Fields(value);
  const type = f.str("type");
  switch (type) {
    case "say":
      return {
        type,
        team: f.of("team", isTeam),
        speaker: f.str("speaker"),
        voice: f.of("voice", isVoice),
        text: f.str("text"),
      };
    case "msg":
      return { type, team: f.of("team", isTeam), text: f.str("text") };
    case "sfx":
      return {
        type,
        team: f.maybe("team", isTeam),
        sound: f.of("sound", isSound),
      };
    case "ripple":
      return { type, x: f.num("x"), z: f.num("z"), size: f.num("size") };
    case "pop":
      return {
        type,
        team: f.of("team", isTeam),
        text: f.str("text"),
        quality: f.num("quality"),
      };
    case "notes":
      return {
        type,
        team: f.of("team", isTeam),
        notes: f.list("notes").map(readNote),
      };
    case "notesStop":
      return { type, team: f.of("team", isTeam) };
    case "caught":
      return {
        type,
        team: f.of("team", isTeam),
        species: f.num("species"),
        value: f.num("value"),
      };
    case "snow":
      return { type, team: f.of("team", isTeam), seconds: f.num("seconds") };
    default:
      throw new Invalid();
  }
}

function readSeat(value: unknown): Seat {
  const f = new Fields(value);
  return {
    slot: f.num("slot"),
    team: f.of("team", isTeam),
    roles: f.list("roles").filter(isRole),
  };
}

function readLobby(value: unknown): Lobby {
  const f = new Fields(value);
  return {
    seats: f.list("seats").map(readSeat),
    outfits: f.list("outfits").map((entry) => {
      const e = new Fields(entry);
      return { slot: e.num("slot"), outfit: readOutfit(e.raw("outfit")) };
    }),
    playing: f.bool("playing"),
  };
}

export function encodeHost(message: HostMessage): Uint8Array {
  if (message.type === "snapshot") {
    return encode({
      type: message.type,
      snapshot: writeSnapshot(message.snapshot),
    });
  }
  return encode(message);
}

export function encodeGuest(message: GuestMessage): Uint8Array {
  return encode(message);
}

export function decodeHost(data: Uint8Array): HostMessage | null {
  try {
    const f = new Fields(parse(data));
    const type = f.str("type");
    switch (type) {
      case "lobby":
        return { type, lobby: readLobby(f.raw("lobby")) };
      case "snapshot":
        return { type, snapshot: readSnapshot(f.raw("snapshot")) };
      case "event":
        return { type, event: readEvent(f.raw("event")) };
      case "pong":
        return { type, id: f.num("id"), host: f.num("host") };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export function decodeGuest(data: Uint8Array): GuestMessage | null {
  try {
    const f = new Fields(parse(data));
    const type = f.str("type");
    switch (type) {
      case "look":
        return { type, look: readLook(f.raw("look")) };
      case "swipe":
        return {
          type,
          lane: f.num("lane"),
          speed: f.num("speed"),
          at: f.num("at"),
        };
      case "tap":
        return { type, lane: f.num("lane"), at: f.num("at") };
      case "judge":
        return {
          type,
          id: f.num("id"),
          judgement: f.of("judgement", isJudgement),
        };
      case "stray":
        return { type };
      case "ping":
        return { type, id: f.num("id") };
      case "seat":
        return {
          type,
          team: f.of("team", isTeam),
          role: f.maybe("role", isRole),
        };
      case "outfit":
        return { type, outfit: readOutfit(f.raw("outfit")) };
      case "buy":
        return { type, item: f.of("item", isItem) };
      case "ready":
        return { type, ready: f.bool("ready") };
      default:
        return null;
    }
  } catch {
    return null;
  }
}
