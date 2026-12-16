import * as Dom from "#/src/kit/dom.ts";
import type * as Game from "#/src/kit/game.ts";
import * as Failure from "#/src/platform/failure.ts";
import * as Guest from "#/src/platform/guest.ts";
import * as Host from "#/src/platform/host.ts";
import * as Peer from "#/src/platform/peer.ts";
import * as Profile from "#/src/platform/profile.ts";
import * as RoomCode from "#/src/platform/room-code.ts";
import * as Screens from "#/src/platform/screens.ts";
import * as Session from "#/src/platform/session.ts";

const ROOM_PARAMETER = "room";

const BACKGROUND_TICK_MS = 100;

const ENDING_TEXT: Readonly<Record<Session.Ending, string>> = {
  [Session.Ending.HostLeft]: "The host left.",
  [Session.Ending.RoomFull]: "That room is full.",
  [Session.Ending.Outdated]: "That room runs a different version. Reload!",
  [Session.Ending.ConnectionLost]: "Connection lost.",
};

const FAILURE_TEXT: Readonly<Record<Failure.Failure, string>> = {
  [Failure.Failure.RoomTaken]: "Couldn't create a room. Try again!",
  [Failure.Failure.RoomNotFound]: "No room with that code.",
  [Failure.Failure.Unreachable]: "Couldn't reach the server.",
};

interface Running {
  readonly number: number;
  readonly name: string;
  readonly root: HTMLElement;
  handle: Game.Running | null;
}

export function start(
  root: HTMLElement,
  games: readonly Game.Manifest[],
): void {
  new App(root, games).run();
}

class App {
  private name = Profile.loadName();
  private session: Session.Session | null = null;
  private attempt = 0;
  private screen: HTMLElement | null = null;
  private running: Running | null = null;
  private inviting = false;
  private readonly shell = Dom.element("div", { className: "arcade" });

  public constructor(
    private readonly root: HTMLElement,
    private readonly games: readonly Game.Manifest[],
  ) {
    root.append(this.shell);
  }

  public run(): void {
    setInterval(() => {
      this.session?.advance(performance.now());
    }, BACKGROUND_TICK_MS);
    const code = this.takeRoomFromLink();
    if (code === null) {
      this.showMenu(null);
    } else {
      this.join(code);
    }
  }

  private takeRoomFromLink(): string | null {
    const url = new URL(window.location.href);
    const code = RoomCode.normalize(url.searchParams.get(ROOM_PARAMETER) ?? "");
    if (url.searchParams.has(ROOM_PARAMETER)) {
      url.searchParams.delete(ROOM_PARAMETER);
      window.history.replaceState(null, "", url);
    }
    return code;
  }

  private show(screen: HTMLElement | null): void {
    this.screen?.remove();
    this.screen = screen;
    if (screen !== null) {
      this.shell.append(screen);
    }
  }

  private showMenu(roomCode: string | null): void {
    this.stopGame();
    this.show(
      Screens.menu({
        name: this.name,
        roomCode,
        onName: (name) => {
          this.name = name;
          Profile.saveName(name);
        },
        onPlay: () => {
          this.play();
        },
        onJoin: (input) => {
          const normalized = RoomCode.normalize(input);
          if (normalized === null) {
            Screens.toast(
              `Room codes have ${String(RoomCode.LENGTH)} letters.`,
            );
            return;
          }
          this.join(normalized);
        },
      }),
    );
  }

  private play(): void {
    this.attempt++;
    this.adopt(
      Host.create({
        name: this.name,
        game: this.games[0]?.id ?? null,
        clock: () => performance.now(),
        openRoom: Peer.openRoom,
      }),
    );
  }

  private join(roomCode: string): void {
    this.attempt++;
    const attempt = this.attempt;
    this.show(
      Screens.connecting(`Joining room ${roomCode}…`, () => {
        this.attempt++;
        this.showMenu(null);
      }),
    );
    Peer.joinRoom(roomCode).then(
      (link) => {
        if (attempt !== this.attempt) {
          link.close();
          return;
        }
        this.adopt(
          Guest.create({
            name: this.name,
            link,
            roomCode,
            clock: () => performance.now(),
          }),
        );
      },
      (error: unknown) => {
        if (attempt === this.attempt) {
          Screens.toast(failureText(error));
          this.showMenu(roomCode);
        }
      },
    );
  }

  private adopt(session: Session.Session): void {
    this.session = session;
    this.inviting = false;
    session.onEvent((event) => {
      if (this.session !== session) {
        return;
      }
      if (event.type === "ended") {
        this.session = null;
        Screens.toast(ENDING_TEXT[event.ending]);
        this.showMenu(null);
        return;
      }
      this.refresh(session);
    });
    this.refresh(session);
  }

  private refresh(session: Session.Session): void {
    const match = session.match();
    if (this.running !== null && this.running.number !== match?.number) {
      this.stopGame();
    }
    if (match !== null && this.running === null) {
      this.launch(session, match);
    }
    if (this.running !== null) {
      this.show(
        this.running.handle === null
          ? Screens.loading(this.running.name)
          : null,
      );
      return;
    }
    this.show(
      Screens.lobby({
        lobby: session.lobby(),
        me: session.me(),
        roomCode: session.roomCode(),
        games: this.games,
        controls: session.controls,
        inviting: this.inviting,
        onInvite: () => {
          void this.invite(session);
        },
        onCopy: () => {
          void this.copyLink(session.roomCode());
        },
        onLeave: () => {
          this.leave();
        },
      }),
    );
  }

  private launch(session: Session.Session, match: Session.Match): void {
    const manifest = this.games.find((game) => game.id === match.game);
    if (manifest === undefined) {
      Screens.toast("This game is not available here. Reload!");
      match.backToLobby?.();
      return;
    }
    const root = Dom.element("div", { className: "game-root" });
    const running: Running = {
      number: match.number,
      name: manifest.name,
      root,
      handle: null,
    };
    this.running = running;
    this.root.append(root);
    manifest.load().then(
      (module) => {
        if (this.running !== running) {
          return;
        }
        this.show(null);
        running.handle = module.start({
          root,
          players: match.players,
          me: match.me,
          host: match.host,
          channels: match.channels,
          latency: () => session.latency(),
          onLeave: match.onLeave,
          backToLobby: match.backToLobby,
          leave: () => {
            this.leave();
          },
        });
      },
      () => {
        if (this.running !== running) {
          return;
        }
        Screens.toast(`Couldn't load ${manifest.name}.`);
        if (match.backToLobby === null) {
          this.leave();
        } else {
          match.backToLobby();
        }
      },
    );
  }

  private stopGame(): void {
    const running = this.running;
    this.running = null;
    running?.handle?.dispose();
    running?.root.remove();
  }

  private async invite(session: Session.Session): Promise<void> {
    const controls = session.controls;
    if (controls === null || this.inviting) {
      return;
    }
    this.inviting = true;
    this.refresh(session);
    try {
      const code = await controls.invite();
      if (this.session !== session) {
        return;
      }
      await this.copyLink(code);
    } catch (error) {
      if (this.session === session) {
        Screens.toast(failureText(error));
      }
    } finally {
      this.inviting = false;
      if (this.session === session) {
        this.refresh(session);
      }
    }
  }

  private async copyLink(roomCode: string | null): Promise<void> {
    if (roomCode === null) {
      return;
    }
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set(ROOM_PARAMETER, roomCode);
    try {
      await navigator.clipboard.writeText(url.toString());
      Screens.toast("Invite link copied!");
    } catch {
      Screens.toast(`Share this code: ${roomCode}`);
    }
  }

  private leave(): void {
    this.stopGame();
    this.session?.leave();
    this.session = null;
    this.attempt++;
    this.showMenu(null);
  }
}

function failureText(error: unknown): string {
  return error instanceof Failure.NetworkError
    ? FAILURE_TEXT[error.failure]
    : "Something went wrong.";
}
