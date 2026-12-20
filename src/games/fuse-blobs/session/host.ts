import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Random from "#/src/games/fuse-blobs/game/random.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import * as Connection from "#/src/games/fuse-blobs/net/connection.ts";
import * as Protocol from "#/src/games/fuse-blobs/net/protocol.ts";
import * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";

export interface Options {
  readonly net: Session.Net;
  readonly clock: () => number;
  readonly seed?: Random.Seed;
}

const MAX_QUEUE = 4;

const MAX_CATCH_UP_TICKS = 10;

const NEVER = -1;

class Guest {
  public processed = NEVER;
  public acked = NEVER;
  private queue: Round.Input[] = [];
  private lastQueued = NEVER;
  private knownRound = NEVER;
  private lastEmote = -Infinity;
  private lastDirection: Arena.Direction | null = null;

  public constructor(public readonly connection: Connection.ToGuest) {}

  public get slot(): number {
    return this.connection.slot;
  }

  public reset(): void {
    this.processed = NEVER;
    this.acked = NEVER;
    this.queue = [];
    this.lastQueued = NEVER;
    this.knownRound = NEVER;
  }

  public learnsRound(round: number): boolean {
    if (this.knownRound === round) {
      return false;
    }
    this.knownRound = round;
    return true;
  }

  public mayEmote(now: number): boolean {
    if (now - this.lastEmote < Session.EMOTE_COOLDOWN_MS) {
      return false;
    }
    this.lastEmote = now;
    return true;
  }

  public receive(message: Protocol.Inputs): void {
    this.acked = Math.max(this.acked, message.ack);
    message.samples.forEach((sample, index) => {
      const sequence = message.first + index;
      if (sequence > this.lastQueued) {
        this.lastQueued = sequence;
        this.queue.push(sample);
      }
    });
    while (this.queue.length > MAX_QUEUE) {
      const [oldest, next, ...rest] = this.queue;
      this.processed += 1;
      this.queue =
        next === undefined
          ? rest
          : [{ ...next, bomb: next.bomb || oldest?.bomb === true }, ...rest];
    }
  }

  public nextInput(): Round.Input {
    const input = this.queue.shift();
    if (input === undefined) {
      return { direction: this.lastDirection, bomb: false };
    }
    this.processed += 1;
    this.lastDirection = input.direction;
    return input;
  }
}

export function create(options: Options): Session.Session {
  return new Host(options);
}

class Host implements Session.Session {
  public readonly role = Session.Role.Host;
  public readonly controls: Session.HostControls;
  private setupState: Setup.State;
  private match: Match.State | null = null;
  private previous: Match.State | null = null;
  private readonly guests = new Set<Guest>();
  private readonly brains = new Map<number, Bot.Brain>();
  private readonly handlers: ((event: Session.Event) => void)[] = [];
  private readonly mySlot: number;
  private readonly steering = new Session.Steering();
  private bombQueued = false;
  private lastTick: number | null = null;
  private hostTick = 0;
  private roundStartTick = 0;
  private tileChanged: number[] = [];
  private seed: Random.Seed;
  private lastEmote = -Infinity;

  public constructor(private readonly options: Options) {
    const { net } = options;
    this.seed = options.seed ?? Random.fresh();
    this.mySlot = net.me;
    this.setupState = Setup.create(net.players);
    for (const channel of net.channels) {
      this.welcome(Connection.toGuest(channel));
    }
    net.onLeave((slot) => {
      this.drop(slot);
    });
    net.onRejoin((slot) => {
      this.rejoin(slot);
    });
    this.controls = {
      addBot: (difficulty) => {
        this.changeSetup(Setup.addBot(this.setupState, difficulty));
      },
      removeBot: (slot) => {
        this.brains.delete(slot);
        this.changeSetup(Setup.removeBot(this.setupState, slot));
      },
      setDifficulty: (slot, difficulty) => {
        this.changeSetup(
          Setup.setDifficulty(this.setupState, slot, difficulty),
        );
        this.brains.delete(slot);
      },
      setArena: (arena) => {
        this.changeSetup(Setup.setArena(this.setupState, arena));
      },
      start: () => {
        this.start();
      },
      backToSetup: () => {
        this.match = null;
        this.previous = null;
        this.changeSetup(this.setupState);
      },
    };
    this.changeSetup(this.setupState);
  }

  public me(): number {
    return this.mySlot;
  }

  public setup(): Setup.State {
    return this.setupState;
  }

  public playing(): boolean {
    return this.match !== null;
  }

  public latency(): number | null {
    return null;
  }

  public view(now: number): Session.View | null {
    const match = this.match;
    if (match === null) {
      return null;
    }
    const since = this.lastTick === null ? 0 : now - this.lastTick;
    const alpha = Math.min(1, Math.max(0, since / Session.TICK_MS));
    const before =
      this.previous?.roundNumber === match.roundNumber
        ? this.previous.round
        : match.round;
    return {
      me: this.mySlot,
      roundNumber: match.roundNumber,
      phase: match.phase,
      phaseTick: match.phaseTick,
      scores: match.scores,
      roundWinner: match.roundWinner,
      round: {
        ...match.round,
        players: match.round.players.map((player) =>
          player.slot === this.mySlot
            ? blend([player], this.ahead(match.round, player), alpha)
            : blend(before.players, player, alpha),
        ),
      },
      pendingBombs: [],
    };
  }

  private ahead(round: Round.State, player: Round.Player): Round.Player {
    if (!player.alive) {
      return player;
    }
    return (
      Round.predict(round, player.slot, [
        { direction: this.steering.current(), bomb: false },
      ]) ?? player
    );
  }

  public steer(direction: Arena.Direction | null): void {
    this.steering.steer(direction);
  }

  public bomb(): void {
    this.bombQueued = true;
  }

  public emote(emote: number): void {
    const now = this.options.clock();
    if (now - this.lastEmote < Session.EMOTE_COOLDOWN_MS) {
      return;
    }
    this.lastEmote = now;
    this.shareEmote(this.mySlot, emote);
  }

  public onEvent(handler: (event: Session.Event) => void): void {
    this.handlers.push(handler);
  }

  public advance(now: number): void {
    if (this.match === null) {
      this.lastTick = null;
      return;
    }
    if (
      this.lastTick === null ||
      now - this.lastTick > Session.TICK_MS * MAX_CATCH_UP_TICKS
    ) {
      this.lastTick = now - Session.TICK_MS;
    }
    while (now - this.lastTick >= Session.TICK_MS) {
      this.lastTick += Session.TICK_MS;
      this.tick();
    }
  }

  private emit(event: Session.Event): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }

  private changeSetup(state: Setup.State): void {
    this.setupState = state;
    this.broadcast({
      type: "setup",
      setup: state,
      playing: this.match !== null,
    });
    this.emit({ type: "setup" });
  }

  private broadcast(message: Protocol.HostControl): void {
    for (const guest of this.guests) {
      guest.connection.send(message);
    }
  }

  private start(): void {
    if (!Setup.canStart(this.setupState)) {
      return;
    }
    const slots = this.setupState.participants.map((entry) => entry.slot);
    const draw = Random.next(this.seed);
    this.seed = draw.seed;
    this.match = Match.create(slots, this.setupState.arena, draw.seed);
    this.previous = null;
    this.brains.clear();
    this.beginRound(this.match);
    this.changeSetup(this.setupState);
  }

  private beginRound(match: Match.State): void {
    this.roundStartTick = this.hostTick;
    this.tileChanged = match.round.tiles.map(() => this.hostTick);
    this.brains.clear();
    for (const guest of this.guests) {
      this.sendRound(guest, match);
    }
  }

  private sendRound(guest: Guest, match: Match.State): void {
    if (!guest.learnsRound(match.roundNumber)) {
      return;
    }
    guest.connection.send({
      type: "round",
      round: match.roundNumber,
      layout: Protocol.layoutData(match.round.layout),
    });
  }

  private tick(): void {
    const match = this.match;
    if (match === null) {
      return;
    }
    const inputs = new Map<number, Round.Input>();
    inputs.set(this.mySlot, {
      direction: this.steering.take(),
      bomb: this.bombQueued,
    });
    this.bombQueued = false;
    for (const guest of this.guests) {
      inputs.set(guest.slot, guest.nextInput());
    }
    for (const entry of this.setupState.participants) {
      if (entry.kind === Setup.Kind.Bot) {
        inputs.set(entry.slot, this.botInput(entry, match.round));
      }
    }
    const next = Match.step(match, inputs);
    this.hostTick += 1;
    this.previous = match;
    this.match = next;
    if (next.roundNumber === match.roundNumber) {
      this.trackTiles(match.round.tiles, next.round.tiles);
    } else {
      this.beginRound(next);
    }
    if (this.hostTick % Session.SNAPSHOT_EVERY === 0) {
      this.sendSnapshots(next);
    }
  }

  private botInput(entry: Setup.Participant, round: Round.State): Round.Input {
    const brain =
      this.brains.get(entry.slot) ??
      Bot.create(entry.difficulty, this.seed + entry.slot);
    const decision = Bot.think(brain, round, entry.slot);
    this.brains.set(entry.slot, decision.brain);
    return decision.input;
  }

  private trackTiles(
    before: readonly Arena.Tile[],
    after: readonly Arena.Tile[],
  ): void {
    after.forEach((tile, cell) => {
      if (before[cell] !== tile) {
        this.tileChanged[cell] = this.hostTick;
      }
    });
  }

  private sendSnapshots(match: Match.State): void {
    for (const guest of this.guests) {
      this.sendRound(guest, match);
      guest.connection.sendSnapshot(this.snapshotFor(guest, match));
    }
  }

  private snapshotFor(guest: Guest, match: Match.State): Protocol.Snapshot {
    return {
      type: "snapshot",
      tick: this.hostTick,
      round: match.roundNumber,
      ack: guest.processed,
      phase: match.phase,
      phaseTick: match.phaseTick,
      roundTick: match.round.tick,
      closed: match.round.closed,
      roundWinner: match.roundWinner,
      scores: match.scores,
      players: match.round.players,
      bombs: match.round.bombs,
      blasts: match.round.blasts,
      tiles: this.tilesFor(guest, match.round.tiles),
    };
  }

  private tilesFor(
    guest: Guest,
    tiles: readonly Arena.Tile[],
  ): Protocol.TileUpdate {
    if (guest.acked < this.roundStartTick) {
      return { kind: "full", tiles };
    }
    const changes = tiles.flatMap((tile, cell) =>
      (this.tileChanged[cell] ?? 0) > guest.acked
        ? [[cell, tile] as const]
        : [],
    );
    return changes.length === 0
      ? { kind: "none" }
      : { kind: "changes", changes };
  }

  private welcome(connection: Connection.ToGuest): void {
    const guest = new Guest(connection);
    this.guests.add(guest);
    connection.onMessage((message) => {
      this.receive(guest, message);
    });
  }

  private receive(guest: Guest, message: Protocol.GuestMessage): void {
    switch (message.type) {
      case "inputs": {
        this.queueInputs(guest, message);
        return;
      }
      case "emote": {
        if (guest.mayEmote(this.options.clock())) {
          this.shareEmote(guest.slot, message.emote);
        }
        return;
      }
    }
  }

  private queueInputs(guest: Guest, message: Protocol.Inputs): void {
    guest.receive(message);
  }

  private shareEmote(slot: number, emote: number): void {
    this.broadcast({ type: "emote", slot, emote });
    this.emit({ type: "emote", slot, emote });
  }

  private rejoin(slot: number): void {
    for (const guest of this.guests) {
      if (guest.slot !== slot) {
        continue;
      }
      guest.reset();
      guest.connection.send({
        type: "setup",
        setup: this.setupState,
        playing: this.match !== null,
      });
      if (this.match !== null) {
        this.sendRound(guest, this.match);
      }
    }
  }

  private drop(slot: number): void {
    if (slot === this.mySlot) {
      return;
    }
    for (const guest of this.guests) {
      if (guest.slot === slot) {
        this.guests.delete(guest);
      }
    }
    this.brains.delete(slot);
    const stillPlaying = this.match?.round.players.some(
      (player) => player.slot === slot,
    );
    this.changeSetup(
      stillPlaying === true
        ? Setup.replaceWithBot(this.setupState, slot)
        : Setup.remove(this.setupState, slot),
    );
  }
}

function blend(
  before: readonly Round.Player[],
  after: Round.Player,
  alpha: number,
): Round.Player {
  const from = before.find((player) => player.slot === after.slot);
  if (
    from === undefined ||
    Math.abs(from.x - after.x) + Math.abs(from.y - after.y) > 1
  ) {
    return after;
  }
  return {
    ...after,
    x: from.x + (after.x - from.x) * alpha,
    y: from.y + (after.y - from.y) * alpha,
  };
}
