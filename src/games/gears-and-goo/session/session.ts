import { Bot, Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import {
  TICK,
  World,
  type Order,
} from "#/src/games/gears-and-goo/game/world.ts";
import {
  Mode,
  Topic,
  capture,
  decode,
  encode,
  type Entrant,
  type Lineup,
  type Picture,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import type * as Game from "#/src/kit/game.ts";

export type Net = Pick<
  Game.Context,
  "players" | "me" | "host" | "channels" | "onLeave"
>;

export interface Listener {
  readonly lineup: (lineup: Lineup) => void;
  readonly start: (lineup: Lineup, seat: number, seed: number) => void;
  readonly picture: (picture: Picture) => void;
}

export interface Session {
  readonly order: (order: Order) => void;
  readonly dispose: () => void;
}

const PICTURE_EVERY = 2;
const MAX_ENTRANTS = 8;
const MAX_CATCH_UP = 5;
const MILLISECONDS = 1000;
const SEED_RANGE = 0xffffffff;

function teamFor(mode: Mode, position: number): number {
  switch (mode) {
    case Mode.Free: {
      return position;
    }
    case Mode.Duel: {
      return position % (1 + 1);
    }
    case Mode.Pairs: {
      return Math.floor(position / (1 + 1));
    }
  }
}

function seating(mode: Mode, count: number): number[] {
  return Array.from({ length: count }, (_, position) => position).sort(
    (a, b) => teamFor(mode, a) - teamFor(mode, b),
  );
}

function arrange(mode: Mode, entrants: readonly Entrant[]): Lineup {
  return {
    mode,
    entrants: seating(mode, entrants.length).flatMap((position) => {
      const entrant = entrants[position];
      return entrant === undefined
        ? []
        : [{ ...entrant, team: teamFor(mode, position) }];
    }),
  };
}

function seatOf(lineup: Lineup, slot: number): number {
  return lineup.entrants.findIndex((entrant) => entrant.slot === slot);
}

export class Host implements Session {
  private entrants: Entrant[];
  private mode = Mode.Free;
  private world: World | null = null;
  private bots = new Map<number, Bot>();
  private lineup: Lineup;
  private carry = 0;

  public constructor(
    private readonly net: Net,
    private readonly listener: Listener,
  ) {
    this.entrants = net.players.map((player) => ({
      name: player.name,
      slot: player.slot,
      difficulty: Difficulty.Normal,
      team: 0,
    }));
    if (this.entrants.length === 1) {
      this.entrants.push(this.botEntrant(Difficulty.Normal));
    }
    this.lineup = arrange(this.mode, this.entrants);
    for (const channel of net.channels) {
      channel.onMessage((data) => {
        this.receive(channel.slot, data);
      });
    }
    net.onLeave((slot) => {
      this.leave(slot);
    });
  }

  public get current(): Lineup {
    return this.lineup;
  }

  public get running(): World | null {
    return this.world;
  }

  public announce(): void {
    this.publish();
  }

  public addBot(difficulty: Difficulty): void {
    if (this.entrants.length < MAX_ENTRANTS) {
      this.entrants.push(this.botEntrant(difficulty));
      this.publish();
    }
  }

  public removeBot(seat: number): void {
    const position = this.source(seat);
    const entrant = this.entrants[position];
    if (entrant?.slot === null && this.entrants.length > 1) {
      this.entrants.splice(position, 1);
      this.publish();
    }
  }

  public cycleBot(seat: number): void {
    const position = this.source(seat);
    const entrant = this.entrants[position];
    if (entrant?.slot !== null) {
      return;
    }
    const order = [Difficulty.Easy, Difficulty.Normal, Difficulty.Hard];
    const next =
      order[(order.indexOf(entrant.difficulty) + 1) % order.length] ??
      Difficulty.Normal;
    this.entrants[position] = {
      ...entrant,
      difficulty: next,
      name: this.botName(next),
    };
    this.publish();
  }

  public setMode(mode: Mode): void {
    this.mode = mode;
    this.publish();
  }

  private source(seat: number): number {
    return seating(this.mode, this.entrants.length)[seat] ?? -1;
  }

  public start(): void {
    if (this.entrants.length < 1 + 1) {
      return;
    }
    this.lineup = arrange(this.mode, this.entrants);
    const seed = Math.floor(Math.random() * SEED_RANGE);
    this.world = new World(this.lineup.entrants, seed);
    this.bots = new Map();
    for (const [seat, entrant] of this.lineup.entrants.entries()) {
      if (entrant.slot === null) {
        this.bots.set(seat, new Bot(seat, entrant.difficulty, seed + seat));
      }
    }
    this.carry = 0;
    this.broadcast(encode({ type: Topic.Start, lineup: this.lineup, seed }));
    this.listener.start(this.lineup, seatOf(this.lineup, this.net.me), seed);
    this.listener.picture(capture(this.world));
  }

  public advance(milliseconds: number): void {
    const world = this.world;
    if (world === null) {
      return;
    }
    this.carry = Math.min(
      this.carry + milliseconds / MILLISECONDS,
      TICK * MAX_CATCH_UP,
    );
    while (this.carry >= TICK) {
      this.carry -= TICK;
      this.step(world);
    }
  }

  private step(world: World): void {
    if (world.outcome !== null) {
      return;
    }
    for (const [seat, bot] of this.bots) {
      for (const order of bot.think(world)) {
        world.perform(seat, order);
      }
    }
    world.step();
    if (world.tick % PICTURE_EVERY === 0 || world.finished()) {
      const picture = capture(world);
      this.broadcast(encode({ type: Topic.Picture, picture }), true);
      this.listener.picture(picture);
    }
  }

  public order(order: Order): void {
    const seat = seatOf(this.lineup, this.net.me);
    this.world?.perform(seat, order);
  }

  public dispose(): void {
    this.world = null;
  }

  private botEntrant(difficulty: Difficulty): Entrant {
    return { name: this.botName(difficulty), slot: null, difficulty, team: 0 };
  }

  private botName(difficulty: Difficulty): string {
    switch (difficulty) {
      case Difficulty.Easy: {
        return "Easy bot";
      }
      case Difficulty.Normal: {
        return "Normal bot";
      }
      case Difficulty.Hard: {
        return "Hard bot";
      }
    }
  }

  private publish(): void {
    this.lineup = arrange(this.mode, this.entrants);
    if (this.world === null) {
      this.broadcast(encode({ type: Topic.Lineup, lineup: this.lineup }));
    }
    this.listener.lineup(this.lineup);
  }

  private broadcast(data: Uint8Array, unordered = false): void {
    for (const channel of this.net.channels) {
      if (unordered) {
        channel.sendUnordered(data);
      } else {
        channel.send(data);
      }
    }
  }

  private receive(slot: number, data: Uint8Array): void {
    const message = decode(data);
    if (message.type !== Topic.Order) {
      return;
    }
    const seat = seatOf(this.lineup, slot);
    if (seat >= 0 && !this.bots.has(seat)) {
      this.world?.perform(seat, message.order);
    }
  }

  private leave(slot: number): void {
    if (this.world === null) {
      this.entrants = this.entrants.filter((entrant) => entrant.slot !== slot);
      this.publish();
      return;
    }
    const seat = seatOf(this.lineup, slot);
    if (seat >= 0) {
      this.bots.set(seat, new Bot(seat, Difficulty.Normal, seat));
    }
  }
}

export class Guest implements Session {
  private lineup: Lineup | null = null;
  private latest = -1;

  public constructor(
    private readonly net: Net,
    private readonly listener: Listener,
  ) {
    for (const channel of net.channels) {
      channel.onMessage((data) => {
        this.receive(data);
      });
    }
  }

  public order(order: Order): void {
    const data = encode({ type: Topic.Order, order });
    for (const channel of this.net.channels) {
      channel.send(data);
    }
  }

  public dispose(): void {
    this.lineup = null;
  }

  private receive(data: Uint8Array): void {
    const message = decode(data);
    switch (message.type) {
      case Topic.Lineup: {
        this.listener.lineup(message.lineup);
        return;
      }
      case Topic.Start: {
        this.lineup = message.lineup;
        this.latest = -1;
        this.listener.start(
          message.lineup,
          seatOf(message.lineup, this.net.me),
          message.seed,
        );
        return;
      }
      case Topic.Picture: {
        if (this.lineup !== null && message.picture.tick > this.latest) {
          this.latest = message.picture.tick;
          this.listener.picture(message.picture);
        }
        return;
      }
      case Topic.Order: {
        return;
      }
    }
  }
}
