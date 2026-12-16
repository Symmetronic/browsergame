import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Protocol from "#/src/games/fuse-blobs/net/protocol.ts";
import * as Guest from "#/src/games/fuse-blobs/session/guest.ts";
import * as Host from "#/src/games/fuse-blobs/session/host.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import style from "#/src/games/fuse-blobs/style.css";
import * as Controls from "#/src/games/fuse-blobs/view/controls.ts";
import * as Hud from "#/src/games/fuse-blobs/view/hud.ts";
import * as Renderer from "#/src/games/fuse-blobs/view/renderer.ts";
import * as Screens from "#/src/games/fuse-blobs/view/screens.ts";
import * as Settings from "#/src/games/fuse-blobs/view/settings.ts";
import * as Sound from "#/src/games/fuse-blobs/view/sound.ts";
import * as Dom from "#/src/kit/dom.ts";
import type * as Game from "#/src/kit/game.ts";

const BACKGROUND_TICK_MS = 100;

const HUD_GAP_PX = 10;

const SIDE_GAP_PX = 10;

export function start(context: Game.Context): Game.Running {
  const app = new App(context);
  app.run();
  return {
    dispose: () => {
      app.dispose();
    },
  };
}

class App {
  private settings = Settings.load();
  private screen: HTMLElement | null = null;
  private matchOver: HTMLElement | null = null;
  private frameRequest = 0;
  private readonly aborter = new AbortController();
  private readonly session: Session.Session;
  private readonly sound = Sound.create();
  private readonly controls: Controls.Controls;
  private readonly hud: Hud.Hud;
  private readonly renderer: Renderer.Renderer;
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly background: ReturnType<typeof setInterval>;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  public constructor(private readonly context: Game.Context) {
    this.controls = Controls.create(Protocol.EMOTES, this.aborter.signal);
    const canvas = Dom.element("canvas", { className: "playfield" });
    this.hud = Hud.create({
      onEmote: (emote) => {
        this.session.emote(emote);
      },
      onMute: () => {
        this.toggleMute();
      },
      onLeave: () => {
        context.leave();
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
    this.root = Dom.element("div", { className: "fuse-blobs" }, [
      Dom.element("style", { text: style }),
      this.stage,
    ]);
    context.root.append(this.root);
    this.renderer = Renderer.create(canvas, {
      calm: () => this.calm.matches,
      insets: () => this.insets(),
    });
    this.sound.setMuted(this.settings.muted);
    const clock = (): number => performance.now();
    this.session =
      context.me === context.host
        ? Host.create({ net: context, clock })
        : Guest.create({ net: context, clock });
    this.background = setInterval(() => {
      this.session.advance(performance.now());
    }, BACKGROUND_TICK_MS);
  }

  public run(): void {
    const { signal } = this.aborter;
    this.controls.onBomb(() => {
      this.session.bomb();
    });
    this.controls.onEmote((emote) => {
      this.session.emote(emote);
    });
    this.controls.onTouchMode((touch) => {
      this.root.classList.toggle("touch", touch);
    });
    window.addEventListener(
      "resize",
      () => {
        this.renderer.resize();
      },
      { signal },
    );
    for (const name of ["pointerdown", "keydown"]) {
      window.addEventListener(
        name,
        () => {
          this.sound.unlock();
        },
        { signal },
      );
    }
    window.addEventListener(
      "keydown",
      (event) => {
        if (
          event.code === "KeyM" &&
          !(event.target instanceof HTMLInputElement)
        ) {
          this.toggleMute();
        }
      },
      { signal },
    );
    this.session.onEvent((event) => {
      if (event.type === "emote") {
        this.hud.showEmote(event.slot, event.emote);
      } else {
        this.refresh();
      }
    });
    this.sound.unlock();
    this.refresh();
    this.frameRequest = requestAnimationFrame((now) => {
      this.frame(now);
    });
  }

  public dispose(): void {
    this.aborter.abort();
    cancelAnimationFrame(this.frameRequest);
    clearInterval(this.background);
    this.sound.close();
    this.root.remove();
  }

  private frame(now: number): void {
    this.frameRequest = requestAnimationFrame((next) => {
      this.frame(next);
    });
    const session = this.session;
    const playing = session.playing();
    if (playing) {
      session.steer(this.controls.direction());
      session.advance(now);
    }
    const view = playing ? session.view(now) : null;
    const moments = this.renderer.frame(view, now, (slot) => slot);
    if (!playing) {
      return;
    }
    const setup = session.setup();
    this.sound.play(moments, view?.round ?? null, view?.me ?? null);
    this.hud.react(moments, setup, view?.me ?? null);
    this.hud.update({
      view,
      setup,
      latency: session.latency(),
      muted: this.settings.muted,
    });
    this.controls.setActive(view?.phase === Match.Phase.Playing);
    this.updateMatchOver(view);
  }

  private updateMatchOver(view: Session.View | null): void {
    const over = view?.phase === Match.Phase.MatchOver;
    if (!over) {
      this.matchOver?.remove();
      this.matchOver = null;
      return;
    }
    if (this.matchOver !== null) {
      return;
    }
    const championSlot = view.scores.findIndex(
      (score) => score >= Match.WINS_NEEDED,
    );
    this.matchOver = Screens.matchOver({
      winner: Setup.participant(this.session.setup(), championSlot),
      isMe: championSlot === view.me,
      controls: this.session.controls,
      onLobby: this.context.backToLobby,
      onLeave: this.context.leave,
    });
    this.stage.append(this.matchOver);
  }

  private insets(): Renderer.Insets {
    const bar = this.hud.element.querySelector(".hud-bar");
    const top = bar instanceof HTMLElement ? bar.offsetHeight : 0;
    return { top: top + HUD_GAP_PX, bottom: HUD_GAP_PX, sides: SIDE_GAP_PX };
  }

  private toggleMute(): void {
    this.settings = { ...this.settings, muted: !this.settings.muted };
    Settings.save(this.settings);
    this.sound.setMuted(this.settings.muted);
    this.sound.cue(Sound.Cue.Tap);
  }

  private show(screen: HTMLElement | null): void {
    this.screen?.remove();
    this.screen = screen;
    this.root.classList.toggle("in-game", screen === null);
    if (screen !== null) {
      this.root.append(screen);
    }
  }

  private refresh(): void {
    if (this.session.playing()) {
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
      Screens.setup({
        setup: this.session.setup(),
        me: this.session.me(),
        controls: this.session.controls,
        onLobby: this.context.backToLobby,
        onLeave: this.context.leave,
        onTap: () => {
          this.sound.cue(Sound.Cue.Tap);
        },
      }),
    );
  }
}
