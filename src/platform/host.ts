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
  private assigned: number | null = null;

  public constructor(public readonly connection: Connection.Connection) {}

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
  private readonly remotes = new Set<Remote>();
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

  public match(): Session.Match | null {
    return this.link?.match ?? null;
  }

  public onEvent(handler: (event: Session.Event) => void): void {
    this.handlers.push(handler);
  }

  public advance(now: number): void {
    for (const remote of this.remotes) {
      if (now - remote.connection.lastHeard() > Session.TIMEOUT_MS) {
        remote.connection.close();
        this.drop(remote);
      }
    }
  }

  public leave(): void {
    this.left = true;
    this.link?.close();
    for (const remote of this.remotes) {
      remote.connection.close();
    }
    this.remotes.clear();
    this.room?.close();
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
      peers: [...this.remotes].flatMap((remote) => {
        const slot = remote.slot;
        if (slot === null || !match.slots.includes(slot)) {
          return [];
        }
        return [
          {
            slot,
            send: (data: Uint8Array) => {
              remote.connection.sendGame(match.number, data);
            },
            sendUnordered: (data: Uint8Array) => {
              remote.connection.sendGameUnordered(match.number, data);
            },
          },
        ];
      }),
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
      if (remote.slot !== null && this.link?.match.number === number) {
        this.link.deliver(remote.slot, data);
      }
    });
    remote.connection.onClose(() => {
      this.drop(remote);
    });
  }

  private receive(remote: Remote, message: Protocol.GuestMessage): void {
    switch (message.type) {
      case "hello": {
        this.admit(remote, message.name, message.version);
        return;
      }
      case "ping": {
        remote.connection.sendControl({ type: "pong", time: message.time });
        return;
      }
    }
  }

  private admit(remote: Remote, name: string, version: number): void {
    if (remote.slot !== null) {
      return;
    }
    if (version !== Protocol.VERSION) {
      this.refuse(remote, Protocol.ByeReason.Version);
      return;
    }
    const joined = Lobby.join(this.state, name);
    if (joined === null) {
      this.refuse(remote, Protocol.ByeReason.Full);
      return;
    }
    remote.assign(joined.slot);
    remote.connection.sendControl({ type: "welcome", slot: joined.slot });
    this.change(joined.state);
  }

  private refuse(remote: Remote, reason: Protocol.ByeReason): void {
    remote.connection.sendControl({ type: "bye", reason });
    this.remotes.delete(remote);
    setTimeout(() => {
      remote.connection.close();
    }, Session.PING_EVERY_MS);
  }

  private drop(remote: Remote): void {
    if (!this.remotes.delete(remote) || remote.slot === null) {
      return;
    }
    const slot = remote.slot;
    this.state = Lobby.leave(this.state, slot);
    this.link?.left(slot);
    this.change(this.state);
  }
}
