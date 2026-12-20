import * as Connection from "#/src/platform/connection.ts";
import * as Failure from "#/src/platform/failure.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import type * as Peer from "#/src/platform/peer.ts";
import * as Protocol from "#/src/platform/protocol.ts";
import * as RoomCode from "#/src/platform/room-code.ts";
import * as Session from "#/src/platform/session.ts";

export interface Options {
  readonly name: string;
  readonly game: string | null;
  readonly clock: Connection.Clock;
  readonly openRoom: (roomCode: string) => Promise<Peer.Room>;
  readonly roomCode?: () => string;
}

const ROOM_ATTEMPTS = 3;

class Remote {
  private measured: number | null = null;
  private relayed = false;
  private assigned: number | null = null;

  public constructor(public readonly connection: Connection.Connection) {}

  public get rtt(): number | null {
    return this.measured;
  }

  public get relay(): boolean {
    return this.relayed;
  }

  public measure(rtt: number | null): void {
    this.measured = rtt;
  }

  public route(relayed: boolean): void {
    this.relayed = relayed;
  }

  public get slot(): number | null {
    return this.assigned;
  }

  public assign(slot: number): void {
    this.assigned = slot;
  }
}

export function create(options: Options): Session.Session {
  return new Host(options);
}

class Host implements Session.Session {
  public readonly role = Session.Role.Host;
  public readonly controls: Session.HostControls;
  private state: Lobby.State;
  private room: Peer.Room | null = null;
  private code: string | null = null;
  private opening: Promise<string> | null = null;
  private link: Session.MatchLink | null = null;
  private left = false;
  private lastQuality = -Infinity;
  private readonly remotes = new Set<Remote>();
  private readonly tokens = new Map<number, string>();
  private readonly reserved = new Map<number, number>();
  private readonly handlers: ((event: Session.Event) => void)[] = [];

  public constructor(private readonly options: Options) {
    const joined = Lobby.join(Lobby.create(options.game), options.name);
    this.state = joined?.state ?? Lobby.create(options.game);
    this.controls = {
      selectGame: (game) => {
        this.change(Lobby.selectGame(this.state, game));
      },
      start: () => {
        this.start();
      },
      invite: () => this.invite(),
    };
  }

  public roomCode(): string | null {
    return this.code;
  }

  public me(): number {
    return Lobby.HOST_SLOT;
  }

  public lobby(): Lobby.State {
    return this.state;
  }

  public latency(): null {
    return null;
  }

  public quality(): readonly Session.Quality[] {
    return [...this.remotes].flatMap((remote) =>
      remote.slot === null
        ? []
        : [{ slot: remote.slot, rtt: remote.rtt, relay: remote.relay }],
    );
  }

  public trouble(): Session.Trouble | null {
    const names = this.state.away.flatMap(
      (slot) => Lobby.player(this.state, slot)?.name ?? [],
    );
    return names.length === 0 ? null : { kind: "waiting", names };
  }

  public match(): Session.Match | null {
    return this.link?.match ?? null;
  }

  public onEvent(handler: (event: Session.Event) => void): void {
    this.handlers.push(handler);
  }

  public advance(now: number): void {
    for (const remote of this.remotes) {
      if (now - remote.connection.lastHeard() > Session.TIMEOUT_MS) {
        this.lose(remote);
        remote.connection.close();
      }
    }
    for (const [slot, since] of this.reserved) {
      if (now - since > Session.RESERVE_MS) {
        this.release(slot);
      }
    }
    if (now - this.lastQuality >= Session.QUALITY_EVERY_MS) {
      this.lastQuality = now;
      this.shareQuality();
    }
  }

  public leave(): void {
    this.left = true;
    this.link?.close();
    const remotes = [...this.remotes];
    this.remotes.clear();
    for (const remote of remotes) {
      remote.connection.sendControl({
        type: "bye",
        reason: Protocol.ByeReason.Closed,
      });
    }
    setTimeout(() => {
      for (const remote of remotes) {
        remote.connection.close();
      }
      this.room?.close();
    }, Session.BYE_MS);
  }

  private invite(): Promise<string> {
    if (this.code !== null) {
      return Promise.resolve(this.code);
    }
    this.opening ??= this.open().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async open(): Promise<string> {
    const generate = this.options.roomCode ?? (() => RoomCode.create());
    for (let attempt = 0; attempt < ROOM_ATTEMPTS; attempt++) {
      const code = generate();
      try {
        const room = await this.options.openRoom(code);
        if (this.left) {
          room.close();
          throw new Failure.NetworkError(Failure.Failure.Unreachable);
        }
        this.room = room;
        this.code = code;
        room.onGuest((link) => {
          this.welcome(link);
        });
        this.emit({ type: "lobby" });
        return code;
      } catch (error) {
        if (
          !(error instanceof Failure.NetworkError) ||
          error.failure !== Failure.Failure.RoomTaken
        ) {
          throw error;
        }
      }
    }
    throw new Failure.NetworkError(Failure.Failure.RoomTaken);
  }

  private emit(event: Session.Event): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }

  private change(state: Lobby.State): void {
    this.state = state;
    for (const remote of this.remotes) {
      if (remote.slot !== null) {
        remote.connection.sendControl({ type: "lobby", lobby: state });
      }
    }
    this.emit({ type: "lobby" });
  }

  private shareQuality(): void {
    const quality = this.quality();
    for (const remote of this.remotes) {
      void remote.connection.relayed().then((relayed) => {
        remote.route(relayed);
      });
      if (remote.slot !== null) {
        remote.connection.sendControl({ type: "quality", quality });
      }
    }
    this.emit({ type: "quality" });
  }

  private remoteAt(slot: number): Remote | null {
    return [...this.remotes].find((remote) => remote.slot === slot) ?? null;
  }

  private start(): void {
    const state = Lobby.startMatch(this.state);
    const match = state.match;
    if (match === null || this.link !== null) {
      return;
    }
    this.link = new Session.MatchLink({
      lobby: state,
      match,
      me: Lobby.HOST_SLOT,
      host: Lobby.HOST_SLOT,
      peers: match.slots
        .filter((slot) => slot !== Lobby.HOST_SLOT)
        .map((slot) => ({
          slot,
          send: (data: Uint8Array) => {
            this.remoteAt(slot)?.connection.sendGame(match.number, data);
          },
          sendUnordered: (data: Uint8Array) => {
            this.remoteAt(slot)?.connection.sendGameUnordered(
              match.number,
              data,
            );
          },
        })),
      backToLobby: () => {
        this.end(match.number);
      },
    });
    this.change(state);
  }

  private end(number: number): void {
    if (this.state.match?.number !== number) {
      return;
    }
    this.link?.close();
    this.link = null;
    this.change(Lobby.endMatch(this.state));
  }

  private welcome(link: Peer.Link): void {
    if (this.left) {
      link.close();
      return;
    }
    const remote = new Remote(Connection.create(link, this.options.clock));
    this.remotes.add(remote);
    remote.connection.onControl((data) => {
      const message = Protocol.parseGuest(data);
      if (message !== null) {
        this.receive(remote, message);
      }
    });
    remote.connection.onGame((number, data) => {
      if (
        remote.slot !== null &&
        this.remotes.has(remote) &&
        this.link?.match.number === number
      ) {
        this.link.deliver(remote.slot, data);
      }
    });
    remote.connection.onClose(() => {
      this.lose(remote);
    });
  }

  private receive(remote: Remote, message: Protocol.GuestMessage): void {
    switch (message.type) {
      case "hello": {
        this.admit(remote, message);
        return;
      }
      case "ping": {
        remote.measure(message.rtt);
        remote.connection.sendControl({ type: "pong", time: message.time });
        return;
      }
      case "bye": {
        const slot = remote.slot;
        this.remotes.delete(remote);
        remote.connection.close();
        if (slot !== null) {
          this.release(slot);
        }
        return;
      }
    }
  }

  private admit(
    remote: Remote,
    hello: Extract<Protocol.GuestMessage, { readonly type: "hello" }>,
  ): void {
    if (remote.slot !== null) {
      return;
    }
    if (hello.version !== Protocol.VERSION) {
      this.refuse(remote, Protocol.ByeReason.Version);
      return;
    }
    const returning = [...this.tokens].find(
      ([, token]) => token === hello.token,
    )?.[0];
    if (returning !== undefined) {
      this.readmit(remote, returning);
      return;
    }
    const joined = Lobby.join(this.state, hello.name);
    if (joined === null) {
      this.refuse(remote, Protocol.ByeReason.Full);
      return;
    }
    remote.assign(joined.slot);
    this.tokens.set(joined.slot, hello.token);
    remote.connection.sendControl({ type: "welcome", slot: joined.slot });
    this.change(joined.state);
  }

  private readmit(remote: Remote, slot: number): void {
    const stale = this.remoteAt(slot);
    if (stale !== null) {
      this.remotes.delete(stale);
      stale.connection.close();
    }
    this.reserved.delete(slot);
    remote.assign(slot);
    remote.connection.sendControl({ type: "welcome", slot });
    this.change(Lobby.markBack(this.state, slot));
    this.link?.rejoined(slot);
  }

  private refuse(remote: Remote, reason: Protocol.ByeReason): void {
    remote.connection.sendControl({ type: "bye", reason });
    this.remotes.delete(remote);
    setTimeout(() => {
      remote.connection.close();
    }, Session.PING_EVERY_MS);
  }

  private lose(remote: Remote): void {
    if (!this.remotes.delete(remote) || remote.slot === null) {
      return;
    }
    this.reserved.set(remote.slot, this.options.clock());
    this.change(Lobby.markAway(this.state, remote.slot));
  }

  private release(slot: number): void {
    this.reserved.delete(slot);
    this.tokens.delete(slot);
    if (Lobby.player(this.state, slot) === null) {
      return;
    }
    this.state = Lobby.leave(this.state, slot);
    this.link?.left(slot);
    this.change(this.state);
  }
}
