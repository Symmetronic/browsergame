import * as Arena from "#/src/game/arena.ts";
import * as Bot from "#/src/game/bot.ts";
import * as Match from "#/src/game/match.ts";
import * as Round from "#/src/game/round.ts";
import * as Lobby from "#/src/session/lobby.ts";

export const VERSION = 1;

export const EMOTES = 6;

export enum ByeReason {
  Full = "full",
  Version = "version",
}

export interface LayoutData {
  readonly id: Arena.Id;
  readonly cols: number;
  readonly rows: number;
  readonly ice: readonly number[];
  readonly portals: readonly (readonly [number, number])[];
  readonly closingOrder: readonly number[];
}

export type TileUpdate =
  | { readonly kind: "none" }
  | { readonly kind: "full"; readonly tiles: readonly Arena.Tile[] }
  | {
      readonly kind: "changes";
      readonly changes: readonly (readonly [number, Arena.Tile])[];
    };

export interface Snapshot {
  readonly type: "snapshot";
  readonly tick: number;
  readonly round: number;
  readonly ack: number;
  readonly phase: Match.Phase;
  readonly phaseTick: number;
  readonly roundTick: number;
  readonly closed: number;
  readonly roundWinner: number | null;
  readonly scores: readonly number[];
  readonly players: readonly Round.Player[];
  readonly bombs: readonly Round.Bomb[];
  readonly blasts: readonly Round.Blast[];
  readonly tiles: TileUpdate;
}

export interface Inputs {
  readonly type: "inputs";
  readonly ack: number;
  readonly first: number;
  readonly samples: readonly Round.Input[];
}

export type HostControl =
  | { readonly type: "welcome"; readonly slot: number }
  | {
      readonly type: "lobby";
      readonly lobby: Lobby.State;
      readonly playing: boolean;
    }
  | {
      readonly type: "round";
      readonly round: number;
      readonly layout: LayoutData;
    }
  | { readonly type: "emote"; readonly slot: number; readonly emote: number }
  | { readonly type: "pong"; readonly time: number }
  | { readonly type: "bye"; readonly reason: ByeReason };

export type GuestControl =
  | {
      readonly type: "hello";
      readonly name: string;
      readonly color: number;
      readonly version: number;
    }
  | { readonly type: "emote"; readonly emote: number }
  | { readonly type: "ping"; readonly time: number };

export type HostMessage = HostControl | Snapshot;

export type GuestMessage = GuestControl | Inputs;

const CONTROL_FRAME = 1;

const SNAPSHOT_FRAME = 2;

const INPUTS_FRAME = 3;

const GROWTH = 2;

const PAIR = 2;

const POSITION_SCALE = 1000;

const NO_SLOT = 255;

const BYTE = 0xff;

const WORD = 0xffff;

const DIRECTION_BITS = 3;

const FACING_SHIFT = 1;

const MOVING_FLAG = 8;

const MOVING_SHIFT = 4;

const INPUT_BOMB_FLAG = 8;

const INITIAL_CAPACITY = 256;

const PHASES: readonly Match.Phase[] = [
  Match.Phase.Countdown,
  Match.Phase.Playing,
  Match.Phase.Ending,
  Match.Phase.RoundOver,
  Match.Phase.MatchOver,
];

const TILE_UPDATE_NONE = 0;

const TILE_UPDATE_CHANGES = 1;

const TILE_UPDATE_FULL = 2;

class Writer {
  private bytes = new Uint8Array(INITIAL_CAPACITY);
  private view = new DataView(this.bytes.buffer);
  private length = 0;

  public u8(value: number): void {
    this.reserve(1);
    this.view.setUint8(this.length, value);
    this.length += 1;
  }

  public u16(value: number): void {
    this.reserve(Uint16Array.BYTES_PER_ELEMENT);
    this.view.setUint16(this.length, value);
    this.length += Uint16Array.BYTES_PER_ELEMENT;
  }

  public u32(value: number): void {
    this.reserve(Uint32Array.BYTES_PER_ELEMENT);
    this.view.setUint32(this.length, value);
    this.length += Uint32Array.BYTES_PER_ELEMENT;
  }

  public raw(data: Uint8Array): void {
    this.reserve(data.length);
    this.bytes.set(data, this.length);
    this.length += data.length;
  }

  public finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }

  private reserve(size: number): void {
    if (this.length + size <= this.bytes.length) {
      return;
    }
    const grown = new Uint8Array((this.length + size) * GROWTH);
    grown.set(this.bytes);
    this.bytes = grown;
    this.view = new DataView(grown.buffer);
  }
}

class Reader {
  private readonly view: DataView;
  private offset = 0;

  public constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  public u8(): number {
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  public u16(): number {
    const value = this.view.getUint16(this.offset);
    this.offset += Uint16Array.BYTES_PER_ELEMENT;
    return value;
  }

  public u32(): number {
    const value = this.view.getUint32(this.offset);
    this.offset += Uint32Array.BYTES_PER_ELEMENT;
    return value;
  }

  public rest(): Uint8Array {
    return this.bytes.subarray(this.offset);
  }
}

export function encodeControl(
  sequence: number,
  message: HostControl | GuestControl,
): Uint8Array {
  const writer = new Writer();
  writer.u8(CONTROL_FRAME);
  writer.u32(sequence);
  writer.raw(new TextEncoder().encode(JSON.stringify(message)));
  return writer.finish();
}

export function encodeSnapshot(snapshot: Snapshot): Uint8Array {
  const writer = new Writer();
  writer.u8(SNAPSHOT_FRAME);
  writer.u32(snapshot.tick);
  writer.u16(snapshot.round);
  writer.u32(snapshot.ack);
  writer.u8(PHASES.indexOf(snapshot.phase));
  writer.u16(snapshot.phaseTick);
  writer.u16(snapshot.roundTick);
  writer.u16(snapshot.closed);
  writer.u8(snapshot.roundWinner ?? NO_SLOT);
  for (let slot = 0; slot < Arena.MAX_PLAYERS; slot++) {
    writer.u8(snapshot.scores[slot] ?? 0);
  }
  writer.u8(snapshot.players.length);
  for (const player of snapshot.players) {
    writePlayer(writer, player);
  }
  writer.u8(snapshot.bombs.length);
  for (const bomb of snapshot.bombs) {
    writer.u16(bomb.cell);
    writer.u8(bomb.slot);
    writer.u8(bomb.range);
    writer.u8(Math.max(0, bomb.fuse));
  }
  writer.u8(snapshot.blasts.length);
  for (const blast of snapshot.blasts) {
    writer.u16(blast.cell);
    writer.u8(blast.slot);
    writer.u8(blast.ttl);
    for (const direction of Arena.DIRECTIONS.keys()) {
      writer.u8(blast.arms[direction] ?? 0);
    }
  }
  writeTiles(writer, snapshot.tiles);
  return writer.finish();
}

export function encodeInputs(inputs: Inputs): Uint8Array {
  const writer = new Writer();
  writer.u8(INPUTS_FRAME);
  writer.u32(inputs.ack);
  writer.u32(inputs.first);
  writer.u8(inputs.samples.length);
  for (const sample of inputs.samples) {
    writer.u8(
      directionCode(sample.direction) | (sample.bomb ? INPUT_BOMB_FLAG : 0),
    );
  }
  return writer.finish();
}

export interface Decoded<T> {
  readonly message: T;
  readonly sequence: number | null;
}

export function decodeHost(data: Uint8Array): Decoded<HostMessage> | null {
  try {
    const reader = new Reader(data);
    switch (reader.u8()) {
      case CONTROL_FRAME: {
        const sequence = reader.u32();
        const message = parseHostControl(parseJson(reader.rest()));
        return message === null ? null : { message, sequence };
      }
      case SNAPSHOT_FRAME: {
        return { message: readSnapshot(reader), sequence: null };
      }
      default: {
        return null;
      }
    }
  } catch {
    return null;
  }
}

export function decodeGuest(data: Uint8Array): Decoded<GuestMessage> | null {
  try {
    const reader = new Reader(data);
    switch (reader.u8()) {
      case CONTROL_FRAME: {
        const sequence = reader.u32();
        const message = parseGuestControl(parseJson(reader.rest()));
        return message === null ? null : { message, sequence };
      }
      case INPUTS_FRAME: {
        return { message: readInputs(reader), sequence: null };
      }
      default: {
        return null;
      }
    }
  } catch {
    return null;
  }
}

export function layoutData(layout: Arena.Layout): LayoutData {
  return {
    id: layout.id,
    cols: layout.cols,
    rows: layout.rows,
    ice: layout.ice.flatMap((frozen, cell) => (frozen ? [cell] : [])),
    portals: [...layout.portals.entries()],
    closingOrder: layout.closingOrder,
  };
}

export function layoutFrom(
  data: LayoutData,
  tiles: readonly Arena.Tile[],
): Arena.Layout {
  const ice = new Set(data.ice);
  return {
    id: data.id,
    cols: data.cols,
    rows: data.rows,
    tiles,
    ice: tiles.map((_, cell) => ice.has(cell)),
    portals: new Map(data.portals),
    spawns: [],
    closingOrder: data.closingOrder,
  };
}

function writePlayer(writer: Writer, player: Round.Player): void {
  writer.u8(player.slot);
  writer.u16(Math.round(player.x * POSITION_SCALE));
  writer.u16(Math.round(player.y * POSITION_SCALE));
  const moving =
    player.moving === null
      ? 0
      : MOVING_FLAG | (Arena.DIRECTIONS.indexOf(player.moving) << MOVING_SHIFT);
  writer.u8(
    (player.alive ? 1 : 0) |
      (Arena.DIRECTIONS.indexOf(player.facing) << FACING_SHIFT) |
      moving,
  );
  writer.u8(player.capacity);
  writer.u8(player.range);
  writer.u8(player.speed);
}

function writeTiles(writer: Writer, update: TileUpdate): void {
  switch (update.kind) {
    case "none": {
      writer.u8(TILE_UPDATE_NONE);
      return;
    }
    case "changes": {
      writer.u8(TILE_UPDATE_CHANGES);
      writer.u16(update.changes.length);
      for (const [cell, tile] of update.changes) {
        writer.u16(cell);
        writer.u8(Arena.TILES.indexOf(tile));
      }
      return;
    }
    case "full": {
      writer.u8(TILE_UPDATE_FULL);
      writer.u16(update.tiles.length);
      for (const tile of update.tiles) {
        writer.u8(Arena.TILES.indexOf(tile));
      }
      return;
    }
  }
}

function readSnapshot(reader: Reader): Snapshot {
  const tick = reader.u32();
  const round = reader.u16();
  const ack = reader.u32();
  const phase = known(PHASES, reader.u8());
  const phaseTick = reader.u16();
  const roundTick = reader.u16();
  const closed = reader.u16();
  const winner = reader.u8();
  const scores = Array.from({ length: Arena.MAX_PLAYERS }, () => reader.u8());
  const players = Array.from({ length: reader.u8() }, () => readPlayer(reader));
  const bombs = Array.from({ length: reader.u8() }, () => ({
    cell: reader.u16(),
    slot: reader.u8(),
    range: reader.u8(),
    fuse: reader.u8(),
  }));
  const blasts = Array.from({ length: reader.u8() }, () => ({
    cell: reader.u16(),
    slot: reader.u8(),
    ttl: reader.u8(),
    arms: Arena.DIRECTIONS.map(() => reader.u8()),
    reveals: [],
  }));
  return {
    type: "snapshot",
    tick,
    round,
    ack,
    phase,
    phaseTick,
    roundTick,
    closed,
    roundWinner: winner === NO_SLOT ? null : winner,
    scores,
    players,
    bombs,
    blasts,
    tiles: readTiles(reader),
  };
}

function readPlayer(reader: Reader): Round.Player {
  const slot = reader.u8();
  const x = reader.u16() / POSITION_SCALE;
  const y = reader.u16() / POSITION_SCALE;
  const flags = reader.u8();
  return {
    slot,
    x,
    y,
    alive: (flags & 1) === 1,
    facing: known(Arena.DIRECTIONS, (flags >> FACING_SHIFT) & DIRECTION_BITS),
    moving:
      (flags & MOVING_FLAG) === 0
        ? null
        : known(Arena.DIRECTIONS, (flags >> MOVING_SHIFT) & DIRECTION_BITS),
    capacity: reader.u8(),
    range: reader.u8(),
    speed: reader.u8(),
  };
}

function readTiles(reader: Reader): TileUpdate {
  const mode = reader.u8();
  if (mode === TILE_UPDATE_CHANGES) {
    return {
      kind: "changes",
      changes: Array.from(
        { length: reader.u16() },
        () => [reader.u16(), known(Arena.TILES, reader.u8())] as const,
      ),
    };
  }
  if (mode === TILE_UPDATE_FULL) {
    return {
      kind: "full",
      tiles: Array.from({ length: reader.u16() }, () =>
        known(Arena.TILES, reader.u8()),
      ),
    };
  }
  return { kind: "none" };
}

function readInputs(reader: Reader): Inputs {
  const ack = reader.u32();
  const first = reader.u32();
  const samples = Array.from({ length: reader.u8() }, () => {
    const code = reader.u8();
    return {
      direction: directionFrom(code & ~INPUT_BOMB_FLAG),
      bomb: (code & INPUT_BOMB_FLAG) !== 0,
    };
  });
  return { type: "inputs", ack, first, samples };
}

function directionCode(direction: Arena.Direction | null): number {
  return direction === null ? 0 : Arena.DIRECTIONS.indexOf(direction) + 1;
}

function directionFrom(code: number): Arena.Direction | null {
  return code === 0 ? null : known(Arena.DIRECTIONS, code - 1);
}

function known<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) {
    throw new RangeError(`Unknown value ${String(index)}`);
  }
  return value;
}

function parseJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(bytes));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown, below: number): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < below;
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCellList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((cell) => isCount(cell, WORD + 1));
}

function oneOf<T extends string>(
  values: readonly T[],
  value: unknown,
): T | null {
  return values.find((candidate) => candidate === value) ?? null;
}

function parseHostControl(data: unknown): HostControl | null {
  if (!isRecord(data)) {
    return null;
  }
  switch (data["type"]) {
    case "welcome": {
      return isCount(data["slot"], Arena.MAX_PLAYERS)
        ? { type: "welcome", slot: data["slot"] }
        : null;
    }
    case "lobby": {
      const lobby = parseLobby(data["lobby"]);
      return lobby === null || typeof data["playing"] !== "boolean"
        ? null
        : { type: "lobby", lobby, playing: data["playing"] };
    }
    case "round": {
      const layout = parseLayout(data["layout"]);
      return layout === null || !isCount(data["round"], WORD + 1)
        ? null
        : { type: "round", round: data["round"], layout };
    }
    case "emote": {
      return isCount(data["slot"], Arena.MAX_PLAYERS) &&
        isCount(data["emote"], EMOTES)
        ? { type: "emote", slot: data["slot"], emote: data["emote"] }
        : null;
    }
    case "pong": {
      return isNumber(data["time"])
        ? { type: "pong", time: data["time"] }
        : null;
    }
    case "bye": {
      const reason = oneOf(Object.values(ByeReason), data["reason"]);
      return reason === null ? null : { type: "bye", reason };
    }
    default: {
      return null;
    }
  }
}

function parseGuestControl(data: unknown): GuestControl | null {
  if (!isRecord(data)) {
    return null;
  }
  switch (data["type"]) {
    case "hello": {
      return typeof data["name"] === "string" &&
        isCount(data["color"], Lobby.COLORS) &&
        isNumber(data["version"])
        ? {
            type: "hello",
            name: Lobby.cleanName(data["name"]),
            color: data["color"],
            version: data["version"],
          }
        : null;
    }
    case "emote": {
      return isCount(data["emote"], EMOTES)
        ? { type: "emote", emote: data["emote"] }
        : null;
    }
    case "ping": {
      return isNumber(data["time"])
        ? { type: "ping", time: data["time"] }
        : null;
    }
    default: {
      return null;
    }
  }
}

function parseLobby(data: unknown): Lobby.State | null {
  if (!isRecord(data) || !Array.isArray(data["participants"])) {
    return null;
  }
  const participants = data["participants"].map(parseParticipant);
  const arena = data["arena"] === null ? null : oneOf(Arena.IDS, data["arena"]);
  if (
    participants.some((entry) => entry === null) ||
    (arena === null && data["arena"] !== null)
  ) {
    return null;
  }
  return {
    participants: participants.filter((entry) => entry !== null),
    arena,
  };
}

function parseParticipant(data: unknown): Lobby.Participant | null {
  if (!isRecord(data)) {
    return null;
  }
  const kind = oneOf(Object.values(Lobby.Kind), data["kind"]);
  const difficulty = oneOf(Bot.DIFFICULTIES, data["difficulty"]);
  if (
    kind === null ||
    difficulty === null ||
    !isCount(data["slot"], Arena.MAX_PLAYERS) ||
    !isCount(data["color"], Lobby.COLORS) ||
    typeof data["name"] !== "string"
  ) {
    return null;
  }
  return {
    slot: data["slot"],
    name: Lobby.cleanName(data["name"]),
    color: data["color"],
    kind,
    difficulty,
  };
}

function parseLayout(data: unknown): LayoutData | null {
  if (!isRecord(data)) {
    return null;
  }
  const id = oneOf(Arena.IDS, data["id"]);
  const portals = data["portals"];
  if (
    id === null ||
    !isCount(data["cols"], BYTE) ||
    !isCount(data["rows"], BYTE) ||
    !isCellList(data["ice"]) ||
    !isCellList(data["closingOrder"]) ||
    !Array.isArray(portals) ||
    !portals.every((pair) => isCellList(pair) && pair.length === PAIR)
  ) {
    return null;
  }
  return {
    id,
    cols: data["cols"],
    rows: data["rows"],
    ice: data["ice"],
    portals: portals.flatMap((pair: number[]) => {
      const [from, to] = pair;
      return from === undefined || to === undefined
        ? []
        : [[from, to] as const];
    }),
    closingOrder: data["closingOrder"],
  };
}
