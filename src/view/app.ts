import * as Match from "#/src/game/match.ts";
import * as Peer from "#/src/net/peer.ts";
import * as Protocol from "#/src/net/protocol.ts";
import * as RoomCode from "#/src/net/room-code.ts";
import * as Guest from "#/src/session/guest.ts";
import * as Host from "#/src/session/host.ts";
import * as Lobby from "#/src/session/lobby.ts";
import * as Session from "#/src/session/session.ts";
import * as Controls from "#/src/view/controls.ts";
import * as Dom from "#/src/view/dom.ts";
import * as Hud from "#/src/view/hud.ts";
import * as Renderer from "#/src/view/renderer.ts";
import * as Screens from "#/src/view/screens.ts";
import * as Settings from "#/src/view/settings.ts";
import * as Sound from "#/src/view/sound.ts";

const ROOM_PARAMETER = "room";

const HOST_ATTEMPTS = 3;

const BACKGROUND_TICK_MS = 100;

const HUD_GAP_PX = 10;

const SIDE_GAP_PX = 10;

const ENDING_TEXT: Readonly<Record<Session.Ending, string>> = {
  [Session.Ending.HostLeft]: "The host left the game.",
  [Session.Ending.RoomFull]: "That room is full.",
  [Session.Ending.Outdated]: "That room runs a different version. Reload!",
  [Session.Ending.ConnectionLost]: "Connection lost.",
};

const FAILURE_TEXT: Readonly<Record<Peer.Failure, string>> = {
  [Peer.Failure.RoomTaken]: "Couldn't create a room. Try again!",
  [Peer.Failure.RoomNotFound]: "No room with that code.",
  [Peer.Failure.Unreachable]: "Couldn't reach the game server.",
};

export function start(root: HTMLElement): void {
  new App(root).run();
}

class App {
  private settings = Settings.load();
  private session: Session.Session | null = null;
  private attempt = 0;
  private screen: HTMLElement | null = null;
  private matchOver: HTMLElement | null = null;
  private readonly sound = Sound.create();
  private readonly controls = Controls.create(Protocol.EMOTES);
  private readonly hud: Hud.Hud;
  private readonly renderer: Renderer.Renderer;
  private readonly stage: HTMLElement;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  public constructor(private readonly root: HTMLElement) {
    const canvas = Dom.element("canvas", { className: "playfield" });
    this.hud = Hud.create({
      onEmote: (emote) => {
        this.session?.emote(emote);
      },
      onMute: () => {
        this.toggleMute();
      },
      onLeave: () => {
        this.leave();
      },
    });
    this.stage = Dom.element("div", { className: "stage" }, [
      canvas,
      this.controls.element,
      this.hud.element,
      Dom.element("div", { className: "rotate-hint" }, [
        Dom.element("div", { className: "rotate-phone" }),
        Dom.element("p", { text: "Turn your phone sideways" }),
      ]),
    ]);
    root.append(this.stage);
    this.renderer = Renderer.create(canvas, {
      calm: () => this.calm.matches,
      insets: () => this.insets(),
    });
    this.sound.setMuted(this.settings.muted);
  }

  public run(): void {
    this.controls.onBomb(() => {
      this.session?.bomb();
    });
    this.controls.onEmote((emote) => {
      this.session?.emote(emote);
    });
    this.controls.onTouchMode((touch) => {
      document.body.classList.toggle("touch", touch);
    });
    window.addEventListener("resize", () => {
      this.renderer.resize();
    });
    for (const name of ["pointerdown", "keydown"]) {
      window.addEventListener(name, () => {
        this.sound.unlock();
      });
    }
    window.addEventListener("keydown", (event) => {
      if (
        event.code === "KeyM" &&
        !(event.target instanceof HTMLInputElement)
      ) {
        this.toggleMute();
      }
    });
    setInterval(() => {
      this.session?.advance(performance.now());
    }, BACKGROUND_TICK_MS);
    const code = this.takeRoomFromLink();
    if (code === null) {
      this.showMenu(null);
    } else {
      this.join(code);
    }
    requestAnimationFrame((now) => {
      this.frame(now);
    });
  }

  private frame(now: number): void {
    requestAnimationFrame((next) => {
      this.frame(next);
    });
    const session = this.session;
    const playing = session?.playing() === true;
    const view = playing ? session.view(now) : null;
    if (session !== null && playing) {
      session.steer(this.controls.direction());
      session.advance(now);
    }
    const moments = this.renderer.frame(view, now, (slot) =>
      this.colorOf(slot),
    );
    if (session === null || !playing) {
      return;
    }
    const lobby = session.lobby();
    this.sound.play(moments, view?.round ?? null, view?.me ?? null);
    this.hud.react(moments, lobby, view?.me ?? null);
    this.hud.update({
      view,
      lobby,
      latency: session.latency(),
      muted: this.settings.muted,
    });
    this.controls.setActive(view?.phase === Match.Phase.Playing);
    this.updateMatchOver(session, view);
  }

  private updateMatchOver(
    session: Session.Session,
    view: Session.View | null,
  ): void {
    const over = view?.phase === Match.Phase.MatchOver;
    if (!over) {
      this.matchOver?.remove();
      this.matchOver = null;
      return;
    }
    if (this.matchOver !== null) {
      return;
    }
    const lobby = session.lobby();
    const championSlot = view.scores.findIndex(
      (score) => score >= Match.WINS_NEEDED,
    );
    this.matchOver = Screens.matchOver({
      winner: Lobby.participant(lobby, championSlot),
      isMe: championSlot === view.me,
      controls: session.controls,
      onLeave: () => {
        this.leave();
      },
    });
    this.stage.append(this.matchOver);
  }

  private insets(): Renderer.Insets {
    const bar = this.hud.element.querySelector(".hud-bar");
    const top = bar instanceof HTMLElement ? bar.offsetHeight : 0;
    return { top: top + HUD_GAP_PX, bottom: HUD_GAP_PX, sides: SIDE_GAP_PX };
  }

  private colorOf(slot: number): number {
    return (
      (this.session === null
        ? null
        : Lobby.participant(this.session.lobby(), slot)
      )?.color ?? slot
    );
  }

  private toggleMute(): void {
    this.changeSettings({ ...this.settings, muted: !this.settings.muted });
    this.sound.setMuted(this.settings.muted);
    this.sound.cue(Sound.Cue.Tap);
  }

  private changeSettings(settings: Settings.Settings): void {
    this.settings = settings;
    Settings.save(settings);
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
    document.body.classList.toggle("in-game", screen === null);
    if (screen !== null) {
      this.root.append(screen);
    }
  }

  private showMenu(roomCode: string | null): void {
    this.controls.setActive(false);
    this.matchOver?.remove();
    this.matchOver = null;
    this.show(
      Screens.menu({
        settings: this.settings,
        roomCode,
        onChange: (settings) => {
          this.changeSettings(settings);
        },
        onLocal: () => {
          this.sound.cue(Sound.Cue.Tap);
          this.startLocal();
        },
        onHost: () => {
          this.sound.cue(Sound.Cue.Tap);
          void this.host();
        },
        onJoin: (code) => {
          this.sound.cue(Sound.Cue.Tap);
          const normalized = RoomCode.normalize(code);
          if (normalized === null) {
            this.sound.cue(Sound.Cue.Error);
            Screens.toast("Room codes have 4 letters.");
            return;
          }
          this.join(normalized);
        },
        onTap: () => {
          this.sound.cue(Sound.Cue.Tap);
        },
      }),
    );
  }

  private startLocal(): void {
    this.adopt(
      Host.create({
        name: this.settings.name,
        color: this.settings.color,
        room: null,
        roomCode: null,
        clock: () => performance.now(),
      }),
    );
  }

  private async host(): Promise<void> {
    const attempt = this.begin("Opening a room…");
    for (let tries = 0; tries < HOST_ATTEMPTS; tries++) {
      const roomCode = RoomCode.create();
      try {
        const room = await Peer.openRoom(roomCode);
        if (attempt !== this.attempt) {
          room.close();
          return;
        }
        this.adopt(
          Host.create({
            name: this.settings.name,
            color: this.settings.color,
            room,
            roomCode,
            clock: () => performance.now(),
          }),
        );
        return;
      } catch (error) {
        if (attempt !== this.attempt) {
          return;
        }
        if (!isRoomTaken(error)) {
          this.fail(error);
          return;
        }
      }
    }
    this.fail(new Peer.NetworkError(Peer.Failure.RoomTaken));
  }

  private join(roomCode: string): void {
    const attempt = this.begin(`Joining room ${roomCode}…`);
    Peer.joinRoom(roomCode).then(
      (link) => {
        if (attempt !== this.attempt) {
          link.close();
          return;
        }
        this.adopt(
          Guest.create({
            name: this.settings.name,
            color: this.settings.color,
            link,
            roomCode,
            clock: () => performance.now(),
          }),
        );
      },
      (error: unknown) => {
        if (attempt === this.attempt) {
          this.fail(error, roomCode);
        }
      },
    );
  }

  private begin(text: string): number {
    this.attempt++;
    const attempt = this.attempt;
    this.show(
      Screens.connecting(text, () => {
        this.attempt++;
        this.showMenu(null);
      }),
    );
    return attempt;
  }

  private fail(error: unknown, roomCode: string | null = null): void {
    this.sound.cue(Sound.Cue.Error);
    Screens.toast(
      error instanceof Peer.NetworkError
        ? FAILURE_TEXT[error.failure]
        : "Something went wrong.",
    );
    this.showMenu(roomCode);
  }

  private adopt(session: Session.Session): void {
    this.session = session;
    this.hud.reset();
    session.onEvent((event) => {
      if (this.session !== session) {
        return;
      }
      this.handle(session, event);
    });
    if (session.role !== Session.Role.Guest) {
      this.refresh(session);
    }
  }

  private handle(session: Session.Session, event: Session.Event): void {
    switch (event.type) {
      case "lobby": {
        this.refresh(session);
        return;
      }
      case "emote": {
        this.hud.showEmote(event.slot, event.emote);
        return;
      }
      case "ended": {
        this.session = null;
        this.sound.cue(Sound.Cue.Error);
        Screens.toast(ENDING_TEXT[event.ending]);
        this.showMenu(null);
        return;
      }
    }
  }

  private refresh(session: Session.Session): void {
    if (session.playing()) {
      if (this.screen !== null) {
        this.sound.cue(Sound.Cue.Join);
        this.show(null);
        this.renderer.resize();
      }
      return;
    }
    this.controls.setActive(false);
    this.matchOver?.remove();
    this.matchOver = null;
    this.hud.reset();
    this.show(
      Screens.lobby({
        lobby: session.lobby(),
        me: session.me(),
        roomCode: session.roomCode,
        controls: session.controls,
        online: session.role !== Session.Role.Local,
        onCopy: () => {
          void this.invite(session.roomCode);
        },
        onLeave: () => {
          this.leave();
        },
        onTap: () => {
          this.sound.cue(Sound.Cue.Tap);
        },
      }),
    );
  }

  private async invite(roomCode: string | null): Promise<void> {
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
    this.session?.leave();
    this.session = null;
    this.attempt++;
    this.showMenu(null);
  }
}

function isRoomTaken(error: unknown): boolean {
  return (
    error instanceof Peer.NetworkError &&
    error.failure === Peer.Failure.RoomTaken
  );
}
