import * as Dom from "#/src/kit/dom.ts";
import type * as Game from "#/src/kit/game.ts";
import * as Device from "#/src/platform/device.ts";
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

const JOIN_TRIES = 3;

const ENDING_TEXT: Readonly<Record<Session.Ending, string>> = {
  [Session.Ending.HostLeft]: "The host left.",
  [Session.Ending.RoomFull]: "That room is full.",
  [Session.Ending.Outdated]: "That room runs a different version. Reload!",
  [Session.Ending.ConnectionLost]: "Connection lost.",
};

const FAILURE_TEXT: Readonly<Record<Failure.Failure, string>> = {
  [Failure.Failure.RoomTaken]: "Couldn't create a room. Try again!",
  [Failure.Failure.RoomNotFound]:
    "No room with that code. Check the code or ask the host for a new invite.",
  [Failure.Failure.Unreachable]:
    "Couldn't reach the game server. Check your internet connection and try again.",
  [Failure.Failure.NoPath]:
    "Found the room, but couldn't connect to the host's device. Turn off VPNs, avoid guest Wi-Fi, or join the host's phone hotspot, then try again.",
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
  private readonly awake = new Device.KeepAwake();
  private readonly shell = Dom.element("div", { className: "arcade" });

  public constructor(
    private readonly root: HTMLElement,
    private readonly games: readonly Game.Manifest[],
  ) {
    root.append(this.shell);
  }

  public run(): void {
    Device.preventZoom();
    setInterval(() => {
      this.tick();
    }, BACKGROUND_TICK_MS);
    document.addEventListener("visibilitychange", () => {
      this.tick();
    });
    const code =
      this.takeRoomFromLink() ?? Profile.recentRoom(Session.RESERVE_MS);
    if (code === null) {
      this.showMenu(null);
    } else {
      this.join(code);
    }
  }

  private tick(): void {
    const session = this.session;
    const now = performance.now();
    session?.advance(now);
    if (this.session !== session) {
      return;
    }
    this.awake.set(session !== null);
    Screens.banner(session?.trouble(now) ?? null);
    if (session?.role === Session.Role.Guest) {
      const code = session.roomCode();
      if (code !== null) {
        Profile.rememberRoom(code);
      }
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

  private showMenu(
    roomCode: string | null,
    notice: Screens.Notice | null = null,
  ): void {
    this.stopGame();
    this.awake.set(false);
    Screens.banner(null);
    this.show(
      Screens.menu({
        name: this.name,
        roomCode,
        notice,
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
    this.tryJoin(roomCode, this.attempt, 1);
  }

  private tryJoin(roomCode: string, attempt: number, round: number): void {
    this.show(
      Screens.connecting(
        round === 1
          ? `Joining room ${roomCode}…`
          : `Joining room ${roomCode}… (try ${String(round)} of ${String(JOIN_TRIES)})`,
        () => {
          this.attempt++;
          Profile.forgetRoom();
          this.showMenu(null);
        },
      ),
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
            token: Profile.token(),
            clock: () => performance.now(),
            reconnect: () => Peer.joinRoom(roomCode),
          }),
        );
      },
      (error: unknown) => {
        if (attempt !== this.attempt) {
          return;
        }
        if (round < JOIN_TRIES && retryable(error)) {
          this.tryJoin(roomCode, attempt, round + 1);
          return;
        }
        Profile.forgetRoom();
        this.showMenu(roomCode, noticeOf(error));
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
        Profile.forgetRoom();
        Screens.toast(ENDING_TEXT[event.ending]);
        this.showMenu(null);
        return;
      }
      if (event.type === "quality") {
        Screens.showQuality(this.screen, session.lobby(), session.quality());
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
        quality: session.quality(),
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
          onRejoin: match.onRejoin,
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
    Profile.forgetRoom();
    this.session?.leave();
    this.session = null;
    this.attempt++;
    this.showMenu(null);
  }
}

function retryable(error: unknown): boolean {
  return (
    error instanceof Failure.NetworkError &&
    error.failure !== Failure.Failure.RoomNotFound
  );
}

function noticeOf(error: unknown): Screens.Notice {
  return error instanceof Failure.NetworkError
    ? {
        text: FAILURE_TEXT[error.failure],
        detail:
          error.detail === null ||
          error.failure === Failure.Failure.RoomNotFound
            ? null
            : `Details: ${error.detail}`,
      }
    : { text: "Something went wrong.", detail: null };
}

function failureText(error: unknown): string {
  return error instanceof Failure.NetworkError
    ? FAILURE_TEXT[error.failure]
    : "Something went wrong.";
}
