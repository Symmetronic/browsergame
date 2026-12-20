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
import type { Look } from "#/src/games/cat-pier/game/lake.ts";
import { isItem, Item } from "#/src/games/cat-pier/game/shop.ts";
import { TEAMS, Voice, type Team } from "#/src/games/cat-pier/game/tuning.ts";
import {
  ROLES,
  type Role,
  type Seat,
} from "#/src/games/cat-pier/session/roles.ts";
import * as Binary from "#/src/kit/binary.ts";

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
  | {
      readonly type: "snapshot";
      readonly snapshot: Snapshot;
      readonly withFish: boolean;
    }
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

const SNAPSHOT_TAG = 1;
const SIGNED = 32768;
const U16_MAX = 65535;
const POSITION = 100;
const ANGLE = 10000;
const FRACTION = 1000;
const SECONDS = 100;
const PHASES: readonly Phase[] = Object.values(Phase);
const STEPS: readonly Step[] = Object.values(Step);
const ITEMS: readonly Item[] = Object.values(Item);

class Packer {
  public readonly writer = new Binary.Writer();

  public u8(value: number): void {
    this.writer.u8(value);
  }

  public u16(value: number, scale = 1): void {
    this.writer.u16(clamp(Math.round(value * scale)));
  }

  public s16(value: number, scale: number): void {
    this.writer.u16(clamp(Math.round(value * scale) + SIGNED));
  }

  public angle(value: number): void {
    this.s16(Math.atan2(Math.sin(value), Math.cos(value)), ANGLE);
  }

  public flag(value: boolean): void {
    this.writer.u8(value ? 1 : 0);
  }

  public index<T>(list: readonly T[], value: T): void {
    this.writer.u8(Math.max(0, list.indexOf(value)));
  }
}

class Unpacker {
  private readonly reader: Binary.Reader;

  public constructor(data: Uint8Array) {
    this.reader = new Binary.Reader(data);
  }

  public u8(): number {
    return this.reader.u8();
  }

  public u16(scale = 1): number {
    return this.reader.u16() / scale;
  }

  public s16(scale: number): number {
    return (this.reader.u16() - SIGNED) / scale;
  }

  public flag(): boolean {
    return this.reader.u8() === 1;
  }

  public pick<T>(list: readonly T[]): T {
    const value = list[this.reader.u8()];
    if (value === undefined) {
      throw new Invalid();
    }
    return value;
  }
}

function clamp(value: number): number {
  return Math.min(U16_MAX, Math.max(0, value));
}

function packPier(out: Packer, p: PierView): void {
  out.index(TEAMS, p.team);
  out.index(STEPS, p.step);
  out.angle(p.look.yaw);
  out.angle(p.look.pitch);
  out.flag(p.bob !== null);
  if (p.bob !== null) {
    out.s16(p.bob.x, POSITION);
    out.s16(p.bob.y, POSITION);
    out.s16(p.bob.z, POSITION);
  }
  out.s16(p.hooked, 1);
  out.u16(p.tension, FRACTION);
  out.u16(p.progress, FRACTION);
  out.flag(p.onFish);
  out.s16(p.pending, 1);
  out.u16(p.score);
  out.u16(p.count);
  out.u16(p.yarn);
  out.u8(p.owned.length);
  for (const item of p.owned) {
    out.index(ITEMS, item);
  }
  out.flag(p.ready);
}

function unpackPier(input: Unpacker): PierView {
  const team = input.pick(TEAMS);
  const step = input.pick(STEPS);
  const look = { yaw: input.s16(ANGLE), pitch: input.s16(ANGLE) };
  const bob = input.flag()
    ? {
        x: input.s16(POSITION),
        y: input.s16(POSITION),
        z: input.s16(POSITION),
      }
    : null;
  const hooked = input.s16(1);
  const tension = input.u16(FRACTION);
  const progress = input.u16(FRACTION);
  const onFish = input.flag();
  const pending = input.s16(1);
  const score = input.u16();
  const count = input.u16();
  const yarn = input.u16();
  const owned = Array.from({ length: input.u8() }, () => input.pick(ITEMS));
  const ready = input.flag();
  return {
    team,
    step,
    look,
    bob,
    hooked,
    tension,
    progress,
    onFish,
    pending,
    score,
    count,
    yarn,
    owned,
    ready,
  };
}

function packFish(out: Packer, fish: FishView): void {
  out.u16(fish.id);
  out.u8(fish.species);
  out.s16(fish.x, POSITION);
  out.s16(fish.y, POSITION);
  out.s16(fish.z, POSITION);
  out.angle(fish.yaw);
  out.angle(fish.pitch);
  out.flag(fish.hooked);
}

function unpackFish(input: Unpacker): FishView {
  return {
    id: input.u16(),
    species: input.u8(),
    x: input.s16(POSITION),
    y: input.s16(POSITION),
    z: input.s16(POSITION),
    yaw: input.s16(ANGLE),
    pitch: input.s16(ANGLE),
    hooked: input.flag(),
  };
}

function packSnapshot(snapshot: Snapshot, withFish: boolean): Uint8Array {
  const out = new Packer();
  out.u8(SNAPSHOT_TAG);
  out.index(PHASES, snapshot.phase);
  out.u8(snapshot.round);
  out.u16(snapshot.timeLeft, SECONDS);
  out.u8(snapshot.piers.length);
  for (const pier of snapshot.piers) {
    packPier(out, pier);
  }
  out.flag(withFish);
  if (withFish) {
    out.u8(snapshot.fish.length);
    for (const fish of snapshot.fish) {
      packFish(out, fish);
    }
  }
  return out.writer.finish();
}

function unpackSnapshot(data: Uint8Array): HostMessage {
  const input = new Unpacker(data);
  input.u8();
  const phase = input.pick(PHASES);
  const round = input.u8();
  const timeLeft = input.u16(SECONDS);
  const piers = Array.from({ length: input.u8() }, () => unpackPier(input));
  const withFish = input.flag();
  const fish = withFish
    ? Array.from({ length: input.u8() }, () => unpackFish(input))
    : [];
  return {
    type: "snapshot",
    snapshot: { phase, round, timeLeft, piers, fish },
    withFish,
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
    return packSnapshot(message.snapshot, message.withFish);
  }
  return encode(message);
}

export function encodeGuest(message: GuestMessage): Uint8Array {
  return encode(message);
}

export function decodeHost(data: Uint8Array): HostMessage | null {
  try {
    if (data[0] === SNAPSHOT_TAG) {
      return unpackSnapshot(data);
    }
    const f = new Fields(parse(data));
    const type = f.str("type");
    switch (type) {
      case "lobby":
        return { type, lobby: readLobby(f.raw("lobby")) };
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
