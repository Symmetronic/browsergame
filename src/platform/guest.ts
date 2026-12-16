import * as Connection from "#/src/platform/connection.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import type * as Peer from "#/src/platform/peer.ts";
import * as Protocol from "#/src/platform/protocol.ts";
import * as Session from "#/src/platform/session.ts";

export interface Options {
  readonly name: string;
  readonly link: Peer.Link;
  readonly roomCode: string;
  readonly clock: Connection.Clock;
}

export function create(options: Options): Session.Session {
  return new Guest(options);
}

class Guest implements Session.Session {
  public readonly role = Session.Role.Guest;
  public readonly controls = null;
  private readonly connection: Connection.Connection;
  private readonly handlers: ((event: Session.Event) => void)[] = [];
  private mySlot: number | null = null;
  private state: Lobby.State = Lobby.create(null);
  private link: Session.MatchLink | null = null;
  private lastPing = -Infinity;
  private roundTrip: number | null = null;
  private ended = false;

  public constructor(private readonly options: Options) {
    this.connection = Connection.create(options.link, options.clock);
    this.connection.onControl((data) => {
      const message = Protocol.parseHost(data);
      if (message !== null) {
        this.receive(message);
      }
    });
    this.connection.onGame((number, data) => {
      if (this.link?.match.number === number) {
        this.link.deliver(Lobby.HOST_SLOT, data);
      }
    });
    this.connection.onClose(() => {
      this.end(Session.Ending.HostLeft);
    });
    this.connection.sendControl({
      type: "hello",
      name: options.name,
      version: Protocol.VERSION,
    });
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
    if (now - this.connection.lastHeard() > Session.TIMEOUT_MS) {
      this.end(Session.Ending.ConnectionLost);
      return;
    }
    if (now - this.lastPing >= Session.PING_EVERY_MS) {
      this.lastPing = now;
      this.connection.sendControl({ type: "ping", time: now });
    }
  }

  public leave(): void {
    this.ended = true;
    this.link?.close();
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
    this.link?.close();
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
        this.apply(message.lobby);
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
