import {
  BARE,
  merge,
  type Outfit,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import type {
  Judgement,
  MatchEvent,
  Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import type { Look } from "#/src/games/cat-pier/game/lake.ts";
import { Match } from "#/src/games/cat-pier/game/match.ts";
import type { Item } from "#/src/games/cat-pier/game/shop.ts";
import type { Team } from "#/src/games/cat-pier/game/tuning.ts";
import {
  decodeGuest,
  decodeHost,
  encodeGuest,
  encodeHost,
  type GuestMessage,
  type HostMessage,
  type Lobby,
} from "#/src/games/cat-pier/net/protocol.ts";
import {
  activeTeams,
  autoSeats,
  joinTeam,
  laneRole,
  lineup,
  Role,
  ROLES,
  rolesOf,
  toggleRole,
  withoutSlot,
  type Lineup,
} from "#/src/games/cat-pier/session/roles.ts";
import type * as Game from "#/src/kit/game.ts";

type Net = Pick<
  Game.Context,
  "players" | "me" | "host" | "channels" | "onLeave" | "onRejoin"
>;

export interface Options {
  readonly net: Net;
  readonly random: () => number;
  readonly clock: () => number;
}

export interface Mine {
  readonly team: Team | null;
  readonly roles: readonly Role[];
}

const MS = 1000;
const SNAPSHOT_MS = 66;
const LOOK_MS = 50;
const PING_FAST_MS = 400;
const PING_SLOW_MS = 3000;
const FAST_PINGS = 8;
const SAMPLES = 10;
const HALF = 0.5;

interface Sample {
  readonly rtt: number;
  readonly offset: number;
}

export class Session {
  public readonly isHost: boolean;
  private lobbyNow: Lobby;
  private match: Match | null = null;
  private snapshotNow: Snapshot | null = null;
  private readonly eventHandlers: ((event: MatchEvent) => void)[] = [];
  private readonly lobbyHandlers: (() => void)[] = [];
  private readonly outfits = new Map<number, Outfit>();
  private readonly pings = new Map<number, number>();
  private readonly samples: Sample[] = [];
  private offset = 0;
  private pingId = 0;
  private pingTimer = 0;
  private snapshotTimer = 0;
  private withFish = false;
  private lookTimer = 0;
  private lastLook: Look | null = null;
  private disposed = false;
  private readonly toHost: Game.Channel | null;

  public constructor(private readonly options: Options) {
    const net = options.net;
    this.isHost = net.me === net.host;
    this.lobbyNow = {
      seats: autoSeats(net.players.map((p) => p.slot)),
      outfits: [],
      playing: false,
    };
    this.toHost = this.isHost
      ? null
      : (net.channels.find((c) => c.slot === net.host) ?? null);
    if (this.isHost) {
      for (const channel of net.channels) {
        channel.onMessage((data) => {
          const message = decodeGuest(data);
          if (message !== null && !this.disposed) {
            this.handle(channel.slot, message);
          }
        });
      }
      net.onRejoin(() => {
        this.broadcast({ type: "lobby", lobby: this.lobbyNow });
      });
      net.onLeave((slot) => {
        this.outfits.delete(slot);
        this.setLobby({
          ...this.lobbyNow,
          seats: withoutSlot(this.lobbyNow.seats, slot),
        });
      });
    } else {
      this.toHost?.onMessage((data) => {
        const message = decodeHost(data);
        if (message !== null && !this.disposed) {
          this.receive(message);
        }
      });
    }
  }

  public get me(): number {
    return this.options.net.me;
  }

  public name(slot: number): string {
    return (
      this.options.net.players.find((p) => p.slot === slot)?.name ??
      `Cat ${String(slot + 1)}`
    );
  }

  public lobby(): Lobby {
    return this.lobbyNow;
  }

  public lineup(): Lineup {
    return lineup(this.lobbyNow.seats);
  }

  public mine(): Mine {
    return rolesOf(this.lineup(), this.me);
  }

  public seatTeam(): Team | null {
    return this.lobbyNow.seats.find((s) => s.slot === this.me)?.team ?? null;
  }

  public outfitOf(team: Team): Outfit {
    const owners = this.lineup()[team];
    const order = ROLES.map((role) => owners[role]).filter(
      (slot) => slot !== null,
    );
    const others = this.lobbyNow.seats
      .filter((s) => s.team === team)
      .map((s) => s.slot);
    const outfits = [...order, ...others].map(
      (slot) =>
        this.lobbyNow.outfits.find((o) => o.slot === slot)?.outfit ?? BARE,
    );
    return merge(outfits);
  }

  public snapshot(): Snapshot | null {
    return this.snapshotNow;
  }

  public hostNow(): number {
    return this.options.clock() + this.offset;
  }

  public latency(): number | null {
    const best = this.bestSample();
    return best === null ? null : Math.round(best.rtt);
  }

  public onEvent(handler: (event: MatchEvent) => void): void {
    this.eventHandlers.push(handler);
  }

  public onLobby(handler: () => void): void {
    this.lobbyHandlers.push(handler);
  }

  public seat(team: Team, role: Role | null): void {
    this.act({ type: "seat", team, role });
  }

  public outfit(outfit: Outfit): void {
    this.act({ type: "outfit", outfit });
  }

  public look(look: Look): void {
    if (this.isHost) {
      this.act({ type: "look", look });
      return;
    }
    this.lastLook = look;
  }

  public swipe(lane: number, speed: number): void {
    this.act({ type: "swipe", lane, speed, at: this.hostNow() });
  }

  public tap(lane: number): void {
    this.act({ type: "tap", lane, at: this.hostNow() });
  }

  public judge(id: number, judgement: Judgement): void {
    this.act({ type: "judge", id, judgement });
  }

  public stray(): void {
    this.act({ type: "stray" });
  }

  public buy(item: Item): void {
    this.act({ type: "buy", item });
  }

  public ready(ready: boolean): void {
    this.act({ type: "ready", ready });
  }

  public offered(item: Item): boolean {
    return (
      this.match?.offered(item) ?? (this.snapshotNow?.piers.length ?? 0) > 1
    );
  }

  public start(): void {
    if (!this.isHost) {
      return;
    }
    const teams = activeTeams(this.lobbyNow.seats);
    this.match = new Match({
      teams,
      random: this.options.random,
      now: this.options.clock,
      emit: (event) => {
        this.broadcast({ type: "event", event });
        this.dispatch(event);
      },
    });
    this.snapshotNow = this.match.snapshot();
    this.setLobby({ ...this.lobbyNow, playing: true });
    this.sendSnapshot();
  }

  public toSetup(): void {
    if (!this.isHost) {
      return;
    }
    this.match = null;
    this.snapshotNow = null;
    this.setLobby({ ...this.lobbyNow, playing: false });
  }

  public tick(dt: number): void {
    if (this.isHost) {
      this.tickHost(dt);
      return;
    }
    this.tickGuest(dt);
  }

  public dispose(): void {
    this.disposed = true;
    this.eventHandlers.length = 0;
    this.lobbyHandlers.length = 0;
  }

  private tickHost(dt: number): void {
    const match = this.match;
    if (match === null) {
      return;
    }
    const roles = this.lineup();
    for (const team of match.teams()) {
      const eyes = roles[team][Role.Eyes];
      match.setAssist(
        team,
        eyes !== null &&
          (roles[team][Role.PawOne] === eyes ||
            roles[team][Role.PawTwo] === eyes),
      );
    }
    match.update(dt);
    this.snapshotNow = match.snapshot();
    this.snapshotTimer -= dt * MS;
    if (this.snapshotTimer <= 0) {
      this.snapshotTimer = SNAPSHOT_MS;
      this.sendSnapshot();
    }
  }

  private tickGuest(dt: number): void {
    this.pingTimer -= dt * MS;
    if (this.pingTimer <= 0) {
      this.pingTimer = this.pingId < FAST_PINGS ? PING_FAST_MS : PING_SLOW_MS;
      this.pingId += 1;
      this.pings.set(this.pingId, this.options.clock());
      this.act({ type: "ping", id: this.pingId });
    }
    this.lookTimer -= dt * MS;
    if (this.lastLook !== null && this.lookTimer <= 0) {
      this.lookTimer = LOOK_MS;
      this.act({ type: "look", look: this.lastLook });
      this.lastLook = null;
    }
  }

  private sendSnapshot(): void {
    if (this.match === null) {
      return;
    }
    this.withFish = !this.withFish;
    const data = encodeHost({
      type: "snapshot",
      snapshot: this.match.snapshot(),
      withFish: this.withFish,
    });
    for (const channel of this.options.net.channels) {
      channel.sendUnordered(data);
    }
  }

  private broadcast(message: HostMessage): void {
    const data = encodeHost(message);
    for (const channel of this.options.net.channels) {
      channel.send(data);
    }
  }

  private dispatch(event: MatchEvent): void {
    for (const handler of this.eventHandlers) {
      handler(event);
    }
  }

  private setLobby(lobby: Lobby): void {
    this.lobbyNow = lobby;
    if (this.isHost) {
      this.broadcast({ type: "lobby", lobby });
    }
    for (const handler of this.lobbyHandlers) {
      handler();
    }
  }

  private act(message: GuestMessage): void {
    if (this.isHost) {
      this.handle(this.me, message);
      return;
    }
    this.toHost?.send(encodeGuest(message));
  }

  private receive(message: HostMessage): void {
    switch (message.type) {
      case "lobby":
        if (!message.lobby.playing) {
          this.snapshotNow = null;
        }
        this.setLobby(message.lobby);
        break;
      case "snapshot":
        if (this.lobbyNow.playing) {
          this.snapshotNow = message.withFish
            ? message.snapshot
            : {
                ...message.snapshot,
                fish: this.snapshotNow?.fish ?? [],
              };
        }
        break;
      case "event":
        this.dispatch(message.event);
        break;
      case "pong":
        this.pong(message.id, message.host);
        break;
    }
  }

  private pong(id: number, host: number): void {
    const sent = this.pings.get(id);
    if (sent === undefined) {
      return;
    }
    this.pings.delete(id);
    const now = this.options.clock();
    const rtt = now - sent;
    this.samples.push({ rtt, offset: host - (sent + now) * HALF });
    if (this.samples.length > SAMPLES) {
      this.samples.shift();
    }
    this.offset = this.bestSample()?.offset ?? 0;
  }

  private bestSample(): Sample | null {
    let best: Sample | null = null;
    for (const sample of this.samples) {
      if (best === null || sample.rtt < best.rtt) {
        best = sample;
      }
    }
    return best;
  }

  private teamOf(slot: number): Team | null {
    return this.lobbyNow.seats.find((s) => s.slot === slot)?.team ?? null;
  }

  private handle(slot: number, message: GuestMessage): void {
    const roles = rolesOf(this.lineup(), slot);
    const match = this.match;
    switch (message.type) {
      case "ping":
        this.options.net.channels
          .find((c) => c.slot === slot)
          ?.send(
            encodeHost({
              type: "pong",
              id: message.id,
              host: this.options.clock(),
            }),
          );
        break;
      case "seat":
        if (!this.lobbyNow.playing) {
          const seats =
            message.role === null
              ? joinTeam(this.lobbyNow.seats, slot, message.team)
              : toggleRole(
                  this.lobbyNow.seats,
                  slot,
                  message.team,
                  message.role,
                );
          this.setLobby({ ...this.lobbyNow, seats });
        }
        break;
      case "outfit":
        this.outfits.set(slot, message.outfit);
        this.setLobby({
          ...this.lobbyNow,
          outfits: [...this.outfits].map(([s, outfit]) => ({
            slot: s,
            outfit,
          })),
        });
        break;
      case "look":
        if (
          match !== null &&
          roles.team !== null &&
          roles.roles.includes(Role.Eyes)
        ) {
          match.setLook(roles.team, message.look);
        }
        break;
      case "swipe":
        if (
          match !== null &&
          roles.team !== null &&
          roles.roles.includes(laneRole(message.lane))
        ) {
          match.swipe(roles.team, message.lane, message.speed, message.at);
        }
        break;
      case "tap":
        if (
          match !== null &&
          roles.team !== null &&
          roles.roles.includes(laneRole(message.lane))
        ) {
          match.tap(roles.team, message.lane, message.at);
        }
        break;
      case "judge":
        if (match !== null && roles.team !== null) {
          match.judge(roles.team, message.id, message.judgement);
        }
        break;
      case "stray":
        if (match !== null && roles.team !== null) {
          match.stray(roles.team);
        }
        break;
      case "buy":
        this.shop(slot, (team, shop) => shop.buy(team, message.item));
        break;
      case "ready":
        this.shop(slot, (team, shop) => {
          shop.setReady(team, message.ready);
        });
        break;
    }
  }

  private shop(slot: number, action: (team: Team, match: Match) => void): void {
    const team = this.teamOf(slot);
    if (this.match !== null && team !== null) {
      action(team, this.match);
    }
  }
}
