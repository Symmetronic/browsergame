import * as Connection from "#/src/platform/connection.ts";
import * as Failure from "#/src/platform/failure.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import type * as Peer from "#/src/platform/peer.ts";
import * as Protocol from "#/src/platform/protocol.ts";
import * as Session from "#/src/platform/session.ts";

export interface Options {
  readonly name: string;
  readonly link: Peer.Link;
  readonly roomCode: string;
  readonly token: string;
  readonly clock: Connection.Clock;
  readonly reconnect: () => Promise<Peer.Link>;
}

class Reconnecting {
  private next: number;
  private trying = false;

  public constructor(public readonly since: number) {
    this.next = since;
  }

  public due(now: number): boolean {
    return !this.trying && now >= this.next;
  }

  public start(): void {
    this.trying = true;
  }

  public failed(now: number): void {
    this.trying = false;
    this.next = now + Session.RETRY_MS;
  }
}

export function create(options: Options): Session.Session {
  return new Guest(options);
}

class Guest implements Session.Session {
  public readonly role = Session.Role.Guest;
  public readonly controls = null;
  private connection: Connection.Connection;
  private readonly handlers: ((event: Session.Event) => void)[] = [];
  private mySlot: number | null = null;
  private state: Lobby.State = Lobby.create(null);
  private link: Session.MatchLink | null = null;
  private lastPing = -Infinity;
  private roundTrip: number | null = null;
  private known: readonly Session.Quality[] = [];
  private reconnecting: Reconnecting | null = null;
  private ended = false;

  public constructor(private readonly options: Options) {
    this.connection = this.bind(options.link);
  }

  public roomCode(): string {
    return this.options.roomCode;
  }

  public me(): number | null {
    return this.mySlot;
  }

  public lobby(): Lobby.State {
    return this.state;
  }

  public latency(): number | null {
    return this.roundTrip;
  }

  public quality(): readonly Session.Quality[] {
    return this.known;
  }

  public trouble(now: number): Session.Trouble | null {
    if (this.reconnecting !== null) {
      return {
        kind: "reconnecting",
        left: Math.max(0, this.reconnecting.since + Session.RESERVE_MS - now),
      };
    }
    if (now - this.connection.lastHeard() > Session.QUIET_MS) {
      return { kind: "quiet" };
    }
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
    if (this.ended) {
      return;
    }
    const reconnecting = this.reconnecting;
    if (reconnecting !== null) {
      if (now - reconnecting.since > Session.RESERVE_MS) {
        this.end(Session.Ending.ConnectionLost);
      } else if (reconnecting.due(now)) {
        this.retry(reconnecting);
      }
      return;
    }
    if (now - this.connection.lastHeard() > Session.TIMEOUT_MS) {
      this.lost(this.connection);
      return;
    }
    if (now - this.lastPing >= Session.PING_EVERY_MS) {
      this.lastPing = now;
      this.connection.sendControl({
        type: "ping",
        time: now,
        rtt: this.roundTrip,
      });
    }
  }

  public leave(): void {
    this.ended = true;
    this.link?.close();
    const connection = this.connection;
    connection.sendControl({ type: "bye" });
    setTimeout(() => {
      connection.close();
    }, Session.BYE_MS);
  }

  private bind(link: Peer.Link): Connection.Connection {
    const connection = Connection.create(link, this.options.clock);
    connection.onControl((data) => {
      const message = Protocol.parseHost(data);
      if (message !== null && this.connection === connection) {
        this.receive(message);
      }
    });
    connection.onGame((number, data) => {
      if (
        this.connection === connection &&
        this.link?.match.number === number
      ) {
        this.link.deliver(Lobby.HOST_SLOT, data);
      }
    });
    connection.onClose(() => {
      this.lost(connection);
    });
    connection.sendControl({
      type: "hello",
      name: this.options.name,
      version: Protocol.VERSION,
      token: this.options.token,
    });
    return connection;
  }

  private lost(connection: Connection.Connection): void {
    if (
      this.ended ||
      this.connection !== connection ||
      this.reconnecting !== null
    ) {
      return;
    }
    connection.close();
    if (this.mySlot === null) {
      this.end(Session.Ending.ConnectionLost);
      return;
    }
    const now = this.options.clock();
    this.reconnecting = new Reconnecting(now);
    this.emit({ type: "quality" });
  }

  private retry(reconnecting: Reconnecting): void {
    reconnecting.start();
    this.options.reconnect().then(
      (link) => {
        if (this.ended || this.reconnecting !== reconnecting) {
          link.close();
          return;
        }
        this.reconnecting = null;
        this.connection = this.bind(link);
        this.emit({ type: "quality" });
      },
      (error: unknown) => {
        reconnecting.failed(this.options.clock());
        if (
          error instanceof Failure.NetworkError &&
          error.failure === Failure.Failure.RoomNotFound
        ) {
          this.end(Session.Ending.HostLeft);
        }
      },
    );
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
    this.reconnecting = null;
    this.link?.close();
    this.connection.close();
    this.emit({ type: "ended", ending });
  }

  private receive(message: Protocol.HostMessage): void {
    switch (message.type) {
      case "welcome": {
        if (this.mySlot !== null && this.mySlot !== message.slot) {
          this.link?.close();
          this.link = null;
        }
        this.mySlot = message.slot;
        return;
      }
      case "lobby": {
        this.apply(message.lobby);
        return;
      }
      case "pong": {
        this.roundTrip = this.options.clock() - message.time;
        return;
      }
      case "quality": {
        this.known = message.quality;
        this.emit({ type: "quality" });
        return;
      }
      case "bye": {
        this.end(endingOf(message.reason));
        return;
      }
    }
  }

  private apply(state: Lobby.State): void {
    this.state = state;
    const match = state.match;
    if (this.link !== null && this.link.match.number !== match?.number) {
      this.link.close();
      this.link = null;
    }
    const me = this.mySlot;
    if (
      this.link === null &&
      match !== null &&
      me !== null &&
      match.slots.includes(me)
    ) {
      this.link = new Session.MatchLink({
        lobby: state,
        match,
        me,
        host: Lobby.HOST_SLOT,
        peers: [
          {
            slot: Lobby.HOST_SLOT,
            send: (data) => {
              this.connection.sendGame(match.number, data);
            },
            sendUnordered: (data) => {
              this.connection.sendGameUnordered(match.number, data);
            },
          },
        ],
        backToLobby: null,
      });
    }
    for (const player of this.link?.match.players ?? []) {
      if (Lobby.player(state, player.slot) === null) {
        this.link?.left(player.slot);
      }
    }
    this.emit({ type: "lobby" });
  }
}

function endingOf(reason: Protocol.ByeReason): Session.Ending {
  switch (reason) {
    case Protocol.ByeReason.Full: {
      return Session.Ending.RoomFull;
    }
    case Protocol.ByeReason.Version: {
      return Session.Ending.Outdated;
    }
    case Protocol.ByeReason.Closed: {
      return Session.Ending.HostLeft;
    }
  }
}
