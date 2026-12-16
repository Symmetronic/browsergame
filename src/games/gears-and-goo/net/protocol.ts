import { Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import {
  Card,
  Kind,
  Role,
  Style,
} from "#/src/games/gears-and-goo/game/rules.ts";
import {
  BASE_TARGET,
  Command,
  NO_TARGET,
  type Order,
  type World,
} from "#/src/games/gears-and-goo/game/world.ts";
import { Reader, Writer } from "#/src/kit/binary.ts";

export enum Mode {
  Free = "free",
  Duel = "duel",
  Pairs = "pairs",
}

export interface Entrant {
  readonly name: string;
  readonly slot: number | null;
  readonly difficulty: Difficulty;
  readonly team: number;
}

export interface Lineup {
  readonly mode: Mode;
  readonly entrants: readonly Entrant[];
}

export interface UnitView {
  readonly id: number;
  readonly kind: Kind;
  readonly owner: number;
  readonly x: number;
  readonly y: number;
  readonly health: number;
  readonly shield: number;
  readonly charging: boolean;
  readonly moving: boolean;
  readonly face: number;
  readonly shots: number;
  readonly target: number;
}

export interface BaseView {
  readonly owner: number;
  readonly style: Style | null;
  readonly role: Role;
  readonly level: number;
  readonly tower: number;
  readonly hold: number;
  readonly attackers: number;
  readonly shots: number;
  readonly target: number;
  readonly lane: number | null;
}

export interface PlayerView {
  readonly ore: number;
  readonly alive: boolean;
  readonly cards: ReadonlySet<Card>;
  readonly units: number;
}

export interface Picture {
  readonly tick: number;
  readonly winner: number | null;
  readonly wave: number;
  readonly waveIn: number;
  readonly players: readonly PlayerView[];
  readonly bases: readonly BaseView[];
  readonly units: readonly UnitView[];
}

export enum Topic {
  Lineup = "lineup",
  Start = "start",
  Picture = "picture",
  Order = "order",
}

export type Message =
  | { readonly type: Topic.Lineup; readonly lineup: Lineup }
  | {
      readonly type: Topic.Start;
      readonly lineup: Lineup;
      readonly seed: number;
    }
  | { readonly type: Topic.Picture; readonly picture: Picture }
  | { readonly type: Topic.Order; readonly order: Order };

const TOPICS = [Topic.Lineup, Topic.Start, Topic.Picture, Topic.Order] as const;
const MODES = [Mode.Free, Mode.Duel, Mode.Pairs] as const;
const DIFFICULTIES = [
  Difficulty.Easy,
  Difficulty.Normal,
  Difficulty.Hard,
] as const;
const KIND_LIST = [
  Kind.Skitter,
  Kind.Spitter,
  Kind.Crusher,
  Kind.Gooling,
  Kind.Glider,
  Kind.Lancer,
  Kind.Walker,
] as const;
const ROLE_LIST = [Role.Runner, Role.Shooter, Role.Tank] as const;
const STYLE_LIST = [Style.Gears, Style.Goo] as const;
const CARD_LIST = Object.values(Card);
const COMMANDS = [
  Command.Specialize,
  Command.SetRole,
  Command.Upgrade,
  Command.Tower,
  Command.Research,
  Command.Route,
] as const;

const SCALE = {
  position: 8,
  fraction: 255,
  byte: 256,
  nameLength: 24,
} as const;
const FLAG = { charging: 1, moving: 2, left: 4 } as const;
const NONE = 255;

function index<T>(list: readonly T[], value: T): number {
  return Math.max(0, list.indexOf(value));
}

function pick<T>(list: readonly [T, ...T[]], position: number): T {
  return list[position] ?? list[0];
}

function fraction(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * SCALE.fraction);
}

function writeText(writer: Writer, text: string): void {
  const bytes = new TextEncoder().encode(text.slice(0, SCALE.nameLength));
  writer.u8(bytes.length);
  writer.raw(bytes);
}

function readText(reader: Reader): string {
  const length = reader.u8();
  const bytes = reader.rest().slice(0, length);
  for (let skip = 0; skip < length; skip += 1) {
    reader.u8();
  }
  return new TextDecoder().decode(bytes);
}

function writeLineup(writer: Writer, lineup: Lineup): void {
  writer.u8(index(MODES, lineup.mode));
  writer.u8(lineup.entrants.length);
  for (const entrant of lineup.entrants) {
    writeText(writer, entrant.name);
    writer.u8(entrant.slot ?? NONE);
    writer.u8(index(DIFFICULTIES, entrant.difficulty));
    writer.u8(entrant.team);
  }
}

function readLineup(reader: Reader): Lineup {
  const mode = pick(MODES, reader.u8());
  const count = reader.u8();
  const entrants: Entrant[] = [];
  for (let position = 0; position < count; position += 1) {
    const name = readText(reader);
    const slot = reader.u8();
    entrants.push({
      name,
      slot: slot === NONE ? null : slot,
      difficulty: pick(DIFFICULTIES, reader.u8()),
      team: reader.u8(),
    });
  }
  return { mode, entrants };
}

function writeCards(writer: Writer, cards: ReadonlySet<Card>): void {
  let mask = 0;
  for (const [position, card] of CARD_LIST.entries()) {
    if (cards.has(card)) {
      mask |= 1 << position;
    }
  }
  writer.u16(mask);
}

function readCards(reader: Reader): Set<Card> {
  const mask = reader.u16();
  return new Set(
    CARD_LIST.filter((_, position) => (mask & (1 << position)) !== 0),
  );
}

export function capture(world: World): Picture {
  return {
    tick: world.tick,
    winner: world.outcome?.winner ?? null,
    wave: world.wave,
    waveIn: world.waveIn(),
    players: world.players.map((player) => ({
      ore: Math.floor(player.ore),
      alive: player.alive,
      cards: new Set(player.cards),
      units: Math.ceil(player.army),
    })),
    bases: world.bases.map((base) => ({
      owner: base.owner,
      style: base.style,
      role: base.role,
      level: base.level,
      tower: base.tower
        ? Math.max(1 / SCALE.fraction, base.towerHealth / base.towerMax)
        : 0,
      hold: base.hold,
      attackers: base.attackers,
      shots: base.towerShots % SCALE.byte,
      target: base.towerTarget,
      lane: base.lane,
    })),
    units: world.units.map((unit) => ({
      id: unit.id,
      kind: unit.kind,
      owner: unit.owner,
      x: unit.x,
      y: unit.y,
      health: unit.health / unit.maxHealth,
      shield: unit.maxShield > 0 ? unit.shield / unit.maxShield : 0,
      charging: unit.charge > 0,
      moving: unit.moving,
      face: unit.face,
      shots: unit.shots % SCALE.byte,
      target: unit.target,
    })),
  };
}

function writePicture(writer: Writer, picture: Picture): void {
  writer.u32(picture.tick);
  writer.u8(picture.winner ?? NONE);
  writer.u16(picture.wave);
  writer.u16(picture.waveIn);
  writer.u8(picture.players.length);
  for (const player of picture.players) {
    writer.u32(player.ore);
    writer.u8(player.alive ? 1 : 0);
    writeCards(writer, player.cards);
    writer.u8(player.units);
  }
  writer.u8(picture.bases.length);
  for (const base of picture.bases) {
    writer.u8(base.owner);
    writer.u8(base.style === null ? NONE : index(STYLE_LIST, base.style));
    writer.u8(index(ROLE_LIST, base.role));
    writer.u8(base.level);
    writer.u8(base.tower > 0 ? Math.max(1, fraction(base.tower)) : 0);
    writer.u8(fraction(base.hold));
    writer.u8(base.attackers);
    writer.u8(base.shots);
    writer.u16(base.target);
    writer.u8(base.lane ?? NONE);
  }
  writer.u16(picture.units.length);
  for (const unit of picture.units) {
    let flags = 0;
    flags |= unit.charging ? FLAG.charging : 0;
    flags |= unit.moving ? FLAG.moving : 0;
    flags |= unit.face < 0 ? FLAG.left : 0;
    writer.u16(unit.id);
    writer.u8(index(KIND_LIST, unit.kind));
    writer.u8(unit.owner);
    writer.u16(Math.max(0, Math.round(unit.x * SCALE.position)));
    writer.u16(Math.max(0, Math.round(unit.y * SCALE.position)));
    writer.u8(fraction(unit.health));
    writer.u8(fraction(unit.shield));
    writer.u8(flags);
    writer.u8(unit.shots);
    writer.u16(unit.target);
  }
}

function readPicture(reader: Reader): Picture {
  const tick = reader.u32();
  const winner = reader.u8();
  const wave = reader.u16();
  const waveIn = reader.u16();
  const players: PlayerView[] = [];
  const playerCount = reader.u8();
  for (let position = 0; position < playerCount; position += 1) {
    players.push({
      ore: reader.u32(),
      alive: reader.u8() === 1,
      cards: readCards(reader),
      units: reader.u8(),
    });
  }
  const bases: BaseView[] = [];
  const baseCount = reader.u8();
  for (let position = 0; position < baseCount; position += 1) {
    const owner = reader.u8();
    const style = reader.u8();
    const role = pick(ROLE_LIST, reader.u8());
    const level = reader.u8();
    const tower = reader.u8() / SCALE.fraction;
    const hold = reader.u8() / SCALE.fraction;
    const attackers = reader.u8();
    const shots = reader.u8();
    const target = reader.u16();
    const lane = reader.u8();
    bases.push({
      owner,
      style: style === NONE ? null : pick(STYLE_LIST, style),
      role,
      level,
      tower,
      hold,
      attackers,
      shots,
      target,
      lane: lane === NONE ? null : lane,
    });
  }
  const units: UnitView[] = [];
  const unitCount = reader.u16();
  for (let position = 0; position < unitCount; position += 1) {
    const id = reader.u16();
    const kind = pick(KIND_LIST, reader.u8());
    const owner = reader.u8();
    const x = reader.u16() / SCALE.position;
    const y = reader.u16() / SCALE.position;
    const health = reader.u8() / SCALE.fraction;
    const shield = reader.u8() / SCALE.fraction;
    const flags = reader.u8();
    units.push({
      id,
      kind,
      owner,
      x,
      y,
      health,
      shield,
      charging: (flags & FLAG.charging) !== 0,
      moving: (flags & FLAG.moving) !== 0,
      face: (flags & FLAG.left) === 0 ? 1 : -1,
      shots: reader.u8(),
      target: reader.u16(),
    });
  }
  return {
    tick,
    winner: winner === NONE ? null : winner,
    wave,
    waveIn,
    players,
    bases,
    units,
  };
}

function writeOrder(writer: Writer, order: Order): void {
  writer.u8(index(COMMANDS, order.type));
  switch (order.type) {
    case Command.Specialize: {
      writer.u8(order.base);
      writer.u8(index(STYLE_LIST, order.style));
      return;
    }
    case Command.SetRole: {
      writer.u8(order.base);
      writer.u8(index(ROLE_LIST, order.role));
      return;
    }
    case Command.Upgrade:
    case Command.Tower: {
      writer.u8(order.base);
      return;
    }
    case Command.Research: {
      writer.u8(index(CARD_LIST, order.card));
      return;
    }
    case Command.Route: {
      writer.u8(order.base);
      writer.u8(order.toward ?? NONE);
      return;
    }
  }
}

function readOrder(reader: Reader): Order {
  const type = pick(COMMANDS, reader.u8());
  switch (type) {
    case Command.Specialize: {
      return { type, base: reader.u8(), style: pick(STYLE_LIST, reader.u8()) };
    }
    case Command.SetRole: {
      return { type, base: reader.u8(), role: pick(ROLE_LIST, reader.u8()) };
    }
    case Command.Upgrade:
    case Command.Tower: {
      return { type, base: reader.u8() };
    }
    case Command.Research: {
      return { type, card: CARD_LIST[reader.u8()] ?? Card.PlatedHulls };
    }
    case Command.Route: {
      const base = reader.u8();
      const toward = reader.u8();
      return { type, base, toward: toward === NONE ? null : toward };
    }
  }
}

export function encode(message: Message): Uint8Array {
  const writer = new Writer();
  writer.u8(index(TOPICS, message.type));
  switch (message.type) {
    case Topic.Lineup: {
      writeLineup(writer, message.lineup);
      break;
    }
    case Topic.Start: {
      writer.u32(message.seed);
      writeLineup(writer, message.lineup);
      break;
    }
    case Topic.Picture: {
      writePicture(writer, message.picture);
      break;
    }
    case Topic.Order: {
      writeOrder(writer, message.order);
      break;
    }
  }
  return writer.finish();
}

export function decode(data: Uint8Array): Message {
  const reader = new Reader(data);
  const topic = pick(TOPICS, reader.u8());
  switch (topic) {
    case Topic.Lineup: {
      return { type: Topic.Lineup, lineup: readLineup(reader) };
    }
    case Topic.Start: {
      const seed = reader.u32();
      return { type: Topic.Start, seed, lineup: readLineup(reader) };
    }
    case Topic.Picture: {
      return { type: Topic.Picture, picture: readPicture(reader) };
    }
    case Topic.Order: {
      return { type: Topic.Order, order: readOrder(reader) };
    }
  }
}

export function isBaseTarget(target: number): boolean {
  return target !== NO_TARGET && (target & BASE_TARGET) !== 0;
}

export function baseOfTarget(target: number): number {
  return target & ~BASE_TARGET;
}
