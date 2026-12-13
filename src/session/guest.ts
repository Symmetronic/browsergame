import * as Arena from "#/src/game/arena.ts";
import * as Match from "#/src/game/match.ts";
import * as Round from "#/src/game/round.ts";
import * as Connection from "#/src/net/connection.ts";
import type * as Peer from "#/src/net/peer.ts";
import * as Protocol from "#/src/net/protocol.ts";
import * as Lobby from "#/src/session/lobby.ts";
import * as Session from "#/src/session/session.ts";

export interface Options {
  readonly name: string;
  readonly color: number;
  readonly link: Peer.Link;
  readonly roomCode: string;
  readonly clock: Connection.Clock;
}

const INTERPOLATION_TICKS = 3;

const BUFFERED_SNAPSHOTS = 12;

const MAX_UNACKED = 16;

const CLOCK_DRIFT = 0.02;

const CORRECTION_TIME_CONSTANT_MS = 90;

const TELEPORT_DISTANCE = 1.5;

const SEND_EVERY = 2;

const MAX_CATCH_UP_TICKS = 10;

interface Sample {
  readonly sequence: number;
  readonly input: Round.Input;
}

interface Buffered {
  readonly tick: number;
  readonly players: readonly Round.Player[];
}

interface Pending {
  readonly cell: number;
  readonly sequence: number;
}

export function create(options: Options): Session.Session {
  return new Guest(options);
}

class Guest implements Session.Session {
  public readonly role = Session.Role.Guest;
  public readonly roomCode: string;
  public readonly controls = null;
  private readonly connection: Connection.ToHost;
  private readonly handlers: ((event: Session.Event) => void)[] = [];
  private mySlot: number | null = null;
  private lobbyState: Lobby.State = Lobby.create();
  private isPlaying = false;
  private layout: Protocol.LayoutData | null = null;
  private roundNumber = 0;
  private tiles: Arena.Tile[] = [];
  private latest: Protocol.Snapshot | null = null;
  private buffer: Buffered[] = [];
  private offset: number | null = null;
  private samples: Sample[] = [];
  private nextSequence = 0;
  private lastLocalTick: number | null = null;
  private localTicks = 0;
  private readonly steering = new Session.Steering();
  private bombQueued = false;
  private predicted: Round.Player | null = null;
  private correction = { x: 0, y: 0, at: 0 };
  private pending: Pending[] = [];
  private lastPing = -Infinity;
  private roundTrip: number | null = null;
  private ended = false;

  public constructor(private readonly options: Options) {
    this.roomCode = options.roomCode;
    this.connection = Connection.toHost(options.link, options.clock);
    this.connection.onMessage((message) => {
      this.receive(message);
    });
    this.connection.onClose(() => {
      this.end(Session.Ending.HostLeft);
    });
    this.connection.send({
      type: "hello",
      name: options.name,
      color: options.color,
      version: Protocol.VERSION,
    });
  }

  public me(): number | null {
    return this.mySlot;
  }

  public lobby(): Lobby.State {
    return this.lobbyState;
  }

  public playing(): boolean {
    return this.isPlaying;
  }

  public latency(): number | null {
    return this.roundTrip;
  }

  public view(now: number): Session.View | null {
    const latest = this.latest;
    const layout = this.layout;
    if (latest === null || layout === null || this.tiles.length === 0) {
      return null;
    }
    const renderTick = this.hostTicksAt(now) - INTERPOLATION_TICKS;
    const players = this.interpolate(renderTick).map((player) =>
      player.slot === this.mySlot ? this.ownPlayer(player, now) : player,
    );
    const known = new Set(latest.bombs.map((bomb) => bomb.cell));
    const pendingBombs = this.pending
      .map((entry) => entry.cell)
      .filter((cell) => !known.has(cell));
    return {
      me: this.mySlot,
      roundNumber: latest.round,
      phase: latest.phase,
      phaseTick: latest.phaseTick,
      scores: latest.scores,
      roundWinner: latest.roundWinner,
      round: {
        ...this.roundState(latest, layout),
        players,
      },
      pendingBombs,
    };
  }

  public steer(direction: Arena.Direction | null): void {
    this.steering.steer(direction);
  }

  public bomb(): void {
    this.bombQueued = true;
  }

  public emote(emote: number): void {
    this.connection.send({ type: "emote", emote });
  }

  public onEvent(handler: (event: Session.Event) => void): void {
    this.handlers.push(handler);
  }

  public advance(now: number): void {
    if (this.ended) {
      return;
    }
    if (now - this.connection.lastHeard() > Session.TIMEOUT_MS) {
      this.end(Session.Ending.ConnectionLost);
      return;
    }
    if (now - this.lastPing >= Session.PING_EVERY_MS) {
      this.lastPing = now;
      this.connection.send({ type: "ping", time: now });
    }
    if (!this.isPlaying || this.latest === null) {
      this.lastLocalTick = null;
      return;
    }
    if (
      this.lastLocalTick === null ||
      now - this.lastLocalTick > Session.TICK_MS * MAX_CATCH_UP_TICKS
    ) {
      this.lastLocalTick = now - Session.TICK_MS;
    }
    while (now - this.lastLocalTick >= Session.TICK_MS) {
      this.lastLocalTick += Session.TICK_MS;
      this.localTick(now);
    }
  }

  public leave(): void {
    this.ended = true;
    this.connection.close();
  }

  private emit(event: Session.Event): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }

  private end(ending: Session.Ending): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    this.connection.close();
    this.emit({ type: "ended", ending });
  }

  private receive(message: Protocol.HostMessage): void {
    switch (message.type) {
      case "welcome": {
        this.mySlot = message.slot;
        return;
      }
      case "lobby": {
        this.lobbyState = message.lobby;
        this.isPlaying = message.playing;
        if (!message.playing) {
          this.latest = null;
          this.layout = null;
        }
        this.emit({ type: "lobby" });
        return;
      }
      case "round": {
        this.startRound(message.round, message.layout);
        return;
      }
      case "snapshot": {
        this.applySnapshot(message);
        return;
      }
      case "emote": {
        this.emit({ type: "emote", slot: message.slot, emote: message.emote });
        return;
      }
      case "pong": {
        this.roundTrip = this.options.clock() - message.time;
        return;
      }
      case "bye": {
        this.end(
          message.reason === Protocol.ByeReason.Full
            ? Session.Ending.RoomFull
            : Session.Ending.Outdated,
        );
        return;
      }
    }
  }

  private startRound(round: number, layout: Protocol.LayoutData): void {
    this.roundNumber = round;
    this.layout = layout;
    this.tiles = [];
    this.buffer = [];
    this.pending = [];
    this.predicted = null;
    this.correction = { x: 0, y: 0, at: 0 };
  }

  private applySnapshot(snapshot: Protocol.Snapshot): void {
    if (
      snapshot.round !== this.roundNumber ||
      (this.latest !== null &&
        this.latest.round === snapshot.round &&
        snapshot.tick <= this.latest.tick)
    ) {
      return;
    }
    if (snapshot.tiles.kind === "full") {
      this.tiles = [...snapshot.tiles.tiles];
    } else if (snapshot.tiles.kind === "changes") {
      for (const [cell, tile] of snapshot.tiles.changes) {
        this.tiles[cell] = tile;
      }
    }
    if (this.tiles.length === 0) {
      return;
    }
    const now = this.options.clock();
    this.trackClock(snapshot.tick, now);
    this.latest = snapshot;
    this.buffer = [
      ...this.buffer.slice(1 - BUFFERED_SNAPSHOTS),
      { tick: snapshot.tick, players: snapshot.players },
    ];
    this.samples = this.samples.filter(
      (sample) => sample.sequence > snapshot.ack,
    );
    this.pending = this.pending.filter(
      (entry) => entry.sequence > snapshot.ack,
    );
    this.reconcile(now);
  }

  private trackClock(hostTick: number, now: number): void {
    const sample = hostTick - now / Session.TICK_MS;
    if (this.offset === null || sample > this.offset) {
      this.offset = sample;
    } else {
      this.offset += (sample - this.offset) * CLOCK_DRIFT;
    }
  }

  private hostTicksAt(now: number): number {
    return now / Session.TICK_MS + (this.offset ?? 0);
  }

  private localTick(now: number): void {
    const latest = this.latest;
    const accepting =
      latest !== null &&
      (latest.phase === Match.Phase.Playing ||
        latest.phase === Match.Phase.Ending);
    const input: Round.Input = accepting
      ? { direction: this.steering.take(), bomb: this.bombQueued }
      : Round.IDLE;
    this.bombQueued = false;
    const sequence = this.nextSequence;
    this.nextSequence += 1;
    this.samples = [...this.samples, { sequence, input }].slice(-MAX_UNACKED);
    if (input.bomb && this.predicted?.alive === true && this.layout !== null) {
      this.pending.push({
        cell: Round.cellUnder(this.layout, this.predicted),
        sequence,
      });
    }
    this.predicted = this.predict();
    this.localTicks += 1;
    if (this.localTicks % SEND_EVERY === 0 || input.bomb) {
      const first = this.samples[0]?.sequence ?? sequence;
      this.connection.sendInputs({
        type: "inputs",
        ack: latest?.tick ?? 0,
        first,
        samples: this.samples.map((sample) => sample.input),
      });
    }
    this.decayCorrection(now);
  }

  private reconcile(now: number): void {
    const before = this.displayed(now);
    this.predicted = this.predict();
    const after = this.leading(now);
    if (before === null || after === null) {
      return;
    }
    const dx = before.x - after.x;
    const dy = before.y - after.y;
    this.correction =
      Math.hypot(dx, dy) > TELEPORT_DISTANCE
        ? { x: 0, y: 0, at: now }
        : { x: dx, y: dy, at: now };
  }

  private predict(): Round.Player | null {
    const latest = this.latest;
    const layout = this.layout;
    if (latest === null || layout === null || this.mySlot === null) {
      return null;
    }
    return Round.predict(
      this.roundState(latest, layout),
      this.mySlot,
      this.samples.map((sample) => sample.input),
    );
  }

  private decayCorrection(now: number): void {
    const factor = this.fade(now);
    this.correction = {
      x: this.correction.x * factor,
      y: this.correction.y * factor,
      at: now,
    };
  }

  private fade(now: number): number {
    return Math.exp(-(now - this.correction.at) / CORRECTION_TIME_CONSTANT_MS);
  }

  private displayed(now: number): { x: number; y: number } | null {
    const leading = this.leading(now);
    if (leading === null) {
      return null;
    }
    const factor = this.fade(now);
    return {
      x: leading.x + this.correction.x * factor,
      y: leading.y + this.correction.y * factor,
    };
  }

  private leading(now: number): { x: number; y: number } | null {
    const predicted = this.predicted;
    if (predicted === null) {
      return null;
    }
    const ahead = this.ahead(predicted);
    if (
      this.lastLocalTick === null ||
      Math.abs(ahead.x - predicted.x) + Math.abs(ahead.y - predicted.y) >
        TELEPORT_DISTANCE
    ) {
      return predicted;
    }
    const alpha = Math.min(
      1,
      Math.max(0, (now - this.lastLocalTick) / Session.TICK_MS),
    );
    return {
      x: predicted.x + (ahead.x - predicted.x) * alpha,
      y: predicted.y + (ahead.y - predicted.y) * alpha,
    };
  }

  private ahead(predicted: Round.Player): Round.Player {
    const latest = this.latest;
    const layout = this.layout;
    if (latest === null || layout === null || !predicted.alive) {
      return predicted;
    }
    const state = this.roundState(latest, layout);
    return (
      Round.predict(
        {
          ...state,
          players: state.players.map((player) =>
            player.slot === predicted.slot ? predicted : player,
          ),
        },
        predicted.slot,
        [{ direction: this.steering.current(), bomb: false }],
      ) ?? predicted
    );
  }

  private ownPlayer(fallback: Round.Player, now: number): Round.Player {
    const authoritative = this.latest?.players.find(
      (player) => player.slot === this.mySlot,
    );
    const shown = this.displayed(now);
    if (
      this.predicted === null ||
      shown === null ||
      authoritative?.alive !== true
    ) {
      return authoritative ?? fallback;
    }
    return { ...this.predicted, x: shown.x, y: shown.y };
  }

  private interpolate(renderTick: number): readonly Round.Player[] {
    const newest = this.buffer.at(-1);
    if (newest === undefined) {
      return [];
    }
    const later = this.buffer.findIndex((entry) => entry.tick >= renderTick);
    const after = this.buffer[later];
    const before = this.buffer[later - 1];
    if (after === undefined) {
      return newest.players;
    }
    if (before === undefined) {
      return after.players;
    }
    const alpha = (renderTick - before.tick) / (after.tick - before.tick);
    return after.players.map((player) => {
      const from = before.players.find((entry) => entry.slot === player.slot);
      if (
        from === undefined ||
        Math.abs(from.x - player.x) + Math.abs(from.y - player.y) >
          TELEPORT_DISTANCE
      ) {
        return player;
      }
      return {
        ...player,
        x: from.x + (player.x - from.x) * alpha,
        y: from.y + (player.y - from.y) * alpha,
      };
    });
  }

  private roundState(
    snapshot: Protocol.Snapshot,
    layout: Protocol.LayoutData,
  ): Round.State {
    return {
      layout: Protocol.layoutFrom(layout, this.tiles),
      tiles: this.tiles,
      players: snapshot.players,
      bombs: snapshot.bombs,
      blasts: snapshot.blasts,
      tick: snapshot.roundTick,
      closed: snapshot.closed,
      seed: 0,
    };
  }
}
