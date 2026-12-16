import { Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import * as Board from "#/src/games/gears-and-goo/game/map.ts";
import { Role } from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  NEUTRAL,
  TICKS_PER_SECOND,
} from "#/src/games/gears-and-goo/game/world.ts";
import {
  Mode,
  type Lineup,
  type Picture,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import {
  Guest,
  Host,
  type Listener,
  type Session,
} from "#/src/games/gears-and-goo/session/session.ts";
import style from "#/src/games/gears-and-goo/style.css";
import { Hud, type Prefs } from "#/src/games/gears-and-goo/view/hud.ts";
import { Music } from "#/src/games/gears-and-goo/view/music.ts";
import { tint } from "#/src/games/gears-and-goo/view/palette.ts";
import { Scene } from "#/src/games/gears-and-goo/view/scene.ts";
import * as Settings from "#/src/games/gears-and-goo/view/settings.ts";
import { Cue, Sound } from "#/src/games/gears-and-goo/view/sound.ts";
import { biomeFor } from "#/src/games/gears-and-goo/view/terrain.ts";
import { clear, element } from "#/src/kit/dom.ts";
import type * as Game from "#/src/kit/game.ts";

const MODE_NAME: Readonly<Record<Mode, string>> = {
  [Mode.Free]: "Free for all",
  [Mode.Duel]: "Two teams",
  [Mode.Pairs]: "Teams of two",
};
const DIFFICULTY_NAME: Readonly<Record<Difficulty, string>> = {
  [Difficulty.Easy]: "Easy",
  [Difficulty.Normal]: "Normal",
  [Difficulty.Hard]: "Hard",
};
const INPUT = { tap: 8, keyPan: 18, keyZoom: 1.15, maxEntrants: 8 } as const;
const ROLE_KEYS: Readonly<Record<string, Role>> = {
  "1": Role.Runner,
  "2": Role.Shooter,
  "3": Role.Tank,
};
const TICK_MS = 50;

class Battle {
  public readonly node: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: Scene;
  private readonly hud: Hud;
  private frameId = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private travel = 0;
  private ended = false;
  private readonly keyHandler: (event: KeyboardEvent) => void;

  public constructor(
    lineup: Lineup,
    private readonly seat: number,
    seed: number,
    private readonly session: Session,
    private readonly sound: Sound,
    private readonly music: Music,
    private readonly finish: (picture: Picture) => void,
    leave: () => void,
    prefs: Prefs,
  ) {
    this.canvas = element("canvas", {
      className: "gg-map",
      attributes: {
        "aria-label":
          "Battlefield. Drag to pan, scroll or pinch to zoom, tap a base to manage it.",
      },
    });
    const layout = Board.build(lineup.entrants.length);
    const names = lineup.entrants.map(
      (entrant, index) => `${tint(index).name} · ${entrant.name}`,
    );
    this.scene = new Scene(
      this.canvas,
      { layout, lineup, seat, biome: biomeFor(seed) },
      sound,
      (notice) => {
        this.hud.notice(notice, performance.now());
      },
    );
    this.hud = new Hud({
      scene: this.scene,
      sound,
      names,
      send: (order) => {
        session.order(order);
      },
      leave,
      prefs,
    });
    this.node = element("div", { className: "gg-battle" }, [
      this.canvas,
      this.hud.node,
    ]);
    this.listen();
    this.keyHandler = (event) => {
      this.key(event);
    };
    globalThis.addEventListener("keydown", this.keyHandler);
    const loop = (now: number): void => {
      this.scene.frame(now);
      this.hud.update(now);
      const picture = this.scene.picture;
      if (picture !== null && picture.winner === null) {
        this.music.sync(picture.waveIn / TICKS_PER_SECOND);
      }
      this.frameId = requestAnimationFrame(loop);
    };
    this.frameId = requestAnimationFrame(loop);
  }

  public push(picture: Picture): void {
    this.scene.push(picture, performance.now());
    if (picture.winner !== null && !this.ended) {
      this.ended = true;
      this.music.stop();
      this.finish(picture);
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.music.stop();
    globalThis.removeEventListener("keydown", this.keyHandler);
    this.hud.dispose();
    this.scene.dispose();
    this.node.remove();
  }

  private listen(): void {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", (event) => {
      this.sound.unlock();
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      this.travel = 0;
      this.pinch = this.spread();
    });
    canvas.addEventListener("pointermove", (event) => {
      const old = this.pointers.get(event.pointerId);
      if (old === undefined) {
        return;
      }
      const dx = event.clientX - old.x;
      const dy = event.clientY - old.y;
      this.pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (this.pointers.size === 1) {
        this.travel += Math.hypot(dx, dy);
        this.scene.pan(dx, dy);
        return;
      }
      const spread = this.spread();
      if (this.pinch > 0 && spread > 0) {
        const center = this.center();
        this.scene.zoomAt(spread / this.pinch, center.x, center.y);
      }
      this.pinch = spread;
      this.travel = Number.POSITIVE_INFINITY;
    });
    const release = (event: PointerEvent): void => {
      const was = this.pointers.size;
      this.pointers.delete(event.pointerId);
      this.pinch = this.spread();
      if (event.type === "pointerup" && was === 1 && this.travel < INPUT.tap) {
        this.tap(event);
      }
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        this.scene.zoomAt(
          this.scene.wheelFactor(event.deltaY),
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
      },
      { passive: false },
    );
  }

  private spread(): number {
    const points = [...this.pointers.values()];
    const [a, b] = points;
    return a === undefined || b === undefined
      ? 0
      : Math.hypot(a.x - b.x, a.y - b.y);
  }

  private center(): { readonly x: number; readonly y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const points = [...this.pointers.values()];
    const x =
      points.reduce((sum, point) => sum + point.x, 0) /
      Math.max(1, points.length);
    const y =
      points.reduce((sum, point) => sum + point.y, 0) /
      Math.max(1, points.length);
    return { x: x - rect.left, y: y - rect.top };
  }

  private tap(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const selected = this.scene.selected;
    const lane = this.scene.pickLane(x, y);
    if (selected !== null && lane !== undefined) {
      const current = this.scene.picture?.bases[selected]?.lane ?? null;
      this.session.order({
        type: Command.Route,
        base: selected,
        toward: current === lane ? null : lane,
      });
      this.sound.play(Cue.Click);
      return;
    }
    const base = this.scene.pick(x, y);
    this.scene.selected = base === this.scene.selected ? null : base;
    if (base !== null) {
      this.sound.play(Cue.Click);
    }
  }

  private key(event: KeyboardEvent): void {
    if (
      event.target instanceof HTMLInputElement ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    const selected = this.scene.selected;
    const role = ROLE_KEYS[event.key];
    const owned =
      selected !== null &&
      this.scene.picture?.bases[selected]?.owner === this.seat;
    switch (event.key) {
      case "ArrowLeft":
      case "a": {
        this.scene.pan(INPUT.keyPan, 0);
        return;
      }
      case "ArrowRight":
      case "d": {
        this.scene.pan(-INPUT.keyPan, 0);
        return;
      }
      case "ArrowUp":
      case "w": {
        this.scene.pan(0, INPUT.keyPan);
        return;
      }
      case "ArrowDown":
      case "s": {
        this.scene.pan(0, -INPUT.keyPan);
        return;
      }
      case "+":
      case "=": {
        this.scene.zoomAt(
          INPUT.keyZoom,
          this.canvas.clientWidth / (1 + 1),
          this.canvas.clientHeight / (1 + 1),
        );
        return;
      }
      case "-": {
        this.scene.zoomAt(
          1 / INPUT.keyZoom,
          this.canvas.clientWidth / (1 + 1),
          this.canvas.clientHeight / (1 + 1),
        );
        return;
      }
      case "r": {
        this.hud.toggleResearch();
        return;
      }
      case "h": {
        this.scene.home();
        return;
      }
      case "f": {
        this.scene.fit();
        return;
      }
      case "Escape": {
        this.scene.selected = null;
        this.hud.toggleResearch(false);
        return;
      }
      default: {
        break;
      }
    }
    if (owned && role !== undefined) {
      this.session.order({ type: Command.SetRole, base: selected, role });
      this.sound.play(Cue.Click);
    }
    if (owned && event.key === "u") {
      this.session.order({ type: Command.Upgrade, base: selected });
    }
    if (owned && event.key === "t") {
      this.session.order({ type: Command.Tower, base: selected });
    }
  }
}

function blockBrowserZoom(root: HTMLElement): () => void {
  const stop = (event: Event): void => {
    event.preventDefault();
  };
  const pinch = (event: TouchEvent): void => {
    if (event.touches.length > 1) {
      event.preventDefault();
    }
  };
  root.addEventListener("dblclick", stop);
  root.addEventListener("touchmove", pinch, { passive: false });
  document.addEventListener("gesturestart", stop);
  document.addEventListener("gesturechange", stop);
  return () => {
    document.removeEventListener("gesturestart", stop);
    document.removeEventListener("gesturechange", stop);
  };
}

export function start(context: Game.Context): Game.Running {
  const root = element("div", { className: "gears-and-goo" }, [
    element("style", { text: style }),
  ]);
  context.root.append(root);
  const unblockZoom = blockBrowserZoom(root);
  const sound = new Sound();
  const music = new Music(sound);
  let settings = Settings.load();
  sound.muted = !settings.effects;
  music.enabled = settings.music;
  const prefs: Prefs = {
    read: () => settings,
    write: (next) => {
      settings = next;
      sound.muted = !next.effects;
      music.enabled = next.music;
      Settings.save(next);
    },
  };
  const screen = element("div", { className: "gg-screen" });
  root.append(screen);
  let battle: Battle | null = null;
  let lineup: Lineup | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const isHost = context.me === context.host;

  const showSetup = (current: Lineup): void => {
    lineup = current;
    if (battle !== null) {
      return;
    }
    screen.hidden = false;
    clear(screen);
    screen.append(setupView(current));
  };

  const finish = (picture: Picture): void => {
    if (lineup === null) {
      return;
    }
    const winners = lineup.entrants
      .map((entrant, index) => ({ entrant, index }))
      .filter(({ entrant }) => entrant.team === picture.winner);
    const seat = lineup.entrants.findIndex(
      (entrant) => entrant.slot === context.me,
    );
    const won = winners.some(({ index }) => index === seat);
    sound.play(won ? Cue.Victory : Cue.Defeat);
    const names = winners
      .map(({ entrant, index }) => `${tint(index).name} · ${entrant.name}`)
      .join(", ");
    const actions: HTMLElement[] = [];
    if (session instanceof Host) {
      const host = session;
      actions.push(
        element("button", {
          className: "gg-button gg-primary",
          text: "Play again",
          attributes: { type: "button" },
          on: {
            click: () => {
              host.start();
            },
          },
        }),
      );
    }
    if (context.backToLobby !== null) {
      const back = context.backToLobby;
      actions.push(
        element("button", {
          className: "gg-button",
          text: "Back to lobby",
          attributes: { type: "button" },
          on: { click: back },
        }),
      );
    }
    actions.push(
      element("button", {
        className: "gg-button",
        text: "Leave",
        attributes: { type: "button" },
        on: { click: context.leave },
      }),
    );
    clear(screen);
    screen.hidden = false;
    screen.append(
      element("div", { className: "gg-card-screen gg-over" }, [
        element("h1", { text: won ? "Victory!" : "Defeat" }),
        element("p", {
          text:
            winners.length === 0
              ? "Nobody survived the sands."
              : `Winner: ${names}`,
        }),
        element("div", { className: "gg-row" }, actions),
      ]),
    );
  };

  const listener: Listener = {
    lineup: showSetup,
    start: (current, seat, seed) => {
      lineup = current;
      battle?.dispose();
      screen.hidden = true;
      clear(screen);
      battle = new Battle(
        current,
        seat < 0 ? NEUTRAL : seat,
        seed,
        session,
        sound,
        music,
        finish,
        context.leave,
        prefs,
      );
      root.prepend(battle.node);
    },
    picture: (picture) => {
      battle?.push(picture);
    },
  };

  const session: Session = isHost
    ? new Host(context, listener)
    : new Guest(context, listener);

  function tipsSwitch(): HTMLElement {
    const node = element("button", {
      className: "gg-toggle gg-tips-switch",
      text: "Show tips during the match",
      attributes: {
        type: "button",
        role: "switch",
        "aria-checked": String(settings.tips),
      },
      on: {
        click: () => {
          prefs.write({ ...settings, tips: !settings.tips, seen: [] });
          node.setAttribute("aria-checked", String(settings.tips));
        },
      },
    });
    return node;
  }

  function setupView(current: Lineup): HTMLElement {
    const host = session instanceof Host ? session : null;
    const rows = current.entrants.map((entrant, index) => {
      const position = index;
      const controls: HTMLElement[] = [];
      if (host !== null && entrant.slot === null) {
        controls.push(
          element("button", {
            className: "gg-button gg-small",
            text: DIFFICULTY_NAME[entrant.difficulty],
            attributes: {
              type: "button",
              "aria-label": "Change bot difficulty",
            },
            on: {
              click: () => {
                host.cycleBot(position);
              },
            },
          }),
          element("button", {
            className: "gg-button gg-small",
            text: "Remove",
            attributes: { type: "button" },
            on: {
              click: () => {
                host.removeBot(position);
              },
            },
          }),
        );
      }
      return element(
        "li",
        { className: "gg-entrant", style: { "--gg-accent": tint(index).main } },
        [
          element("span", { className: "gg-swatch" }),
          element("span", {
            className: "gg-name",
            text: `${entrant.name}${entrant.slot === context.me ? " (you)" : ""}`,
          }),
          element("span", {
            className: "gg-team",
            text:
              current.mode === Mode.Free
                ? tint(index).name
                : `Team ${String(entrant.team + 1)}`,
          }),
          ...controls,
        ],
      );
    });
    const hostControls: HTMLElement[] =
      host === null
        ? [
            element("p", {
              className: "gg-note",
              text: "Waiting for the host to start the match…",
            }),
          ]
        : [
            element("div", { className: "gg-row" }, [
              ...[Difficulty.Easy, Difficulty.Normal, Difficulty.Hard].map(
                (difficulty) =>
                  element("button", {
                    className: "gg-button",
                    text: `+ ${DIFFICULTY_NAME[difficulty]} bot`,
                    attributes: {
                      type: "button",
                      ...(current.entrants.length >= INPUT.maxEntrants
                        ? { disabled: "" }
                        : {}),
                    },
                    on: {
                      click: () => {
                        host.addBot(difficulty);
                      },
                    },
                  }),
              ),
            ]),
            element(
              "div",
              {
                className: "gg-row",
                attributes: { role: "radiogroup", "aria-label": "Teams" },
              },
              [Mode.Free, Mode.Duel, Mode.Pairs].map((mode) =>
                element("button", {
                  className: "gg-button gg-mode",
                  text: MODE_NAME[mode],
                  attributes: {
                    type: "button",
                    role: "radio",
                    "aria-checked": String(current.mode === mode),
                  },
                  on: {
                    click: () => {
                      host.setMode(mode);
                    },
                  },
                }),
              ),
            ),
            element("button", {
              className: "gg-button gg-primary gg-start",
              text: "Start match",
              attributes: {
                type: "button",
                ...(current.entrants.length < 1 + 1 ? { disabled: "" } : {}),
              },
              on: {
                click: () => {
                  sound.unlock();
                  host.start();
                },
              },
            }),
          ];
    return element("div", { className: "gg-card-screen gg-setup" }, [
      element("h1", { text: "Gears & Goo" }),
      element("p", {
        className: "gg-lead",
        text: "Tiny tower wars on a desert planet. Units march on their own: you pick what each base builds.",
      }),
      element("ul", { className: "gg-rules" }, [
        element("li", {
          text: "Tap a base you own, pick Gears or Goo, then pick Runner, Shooter or Tank.",
        }),
        element("li", {
          text: "Runner beats Shooter, Shooter beats Tank, Tank beats Runner.",
        }),
        element("li", {
          text: "More bases earn disproportionately more ore. Conquer every base to win.",
        }),
      ]),
      tipsSwitch(),
      element("h2", { text: `Players · ${MODE_NAME[current.mode]}` }),
      element("ul", { className: "gg-entrants" }, rows),
      ...hostControls,
      element("button", {
        className: "gg-button gg-leave",
        text: "Leave",
        attributes: { type: "button" },
        on: { click: context.leave },
      }),
    ]);
  }

  if (session instanceof Host) {
    const host = session;
    host.announce();
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      host.advance(now - last);
      last = now;
    }, TICK_MS);
  }

  return {
    dispose: () => {
      if (timer !== null) {
        clearInterval(timer);
      }
      battle?.dispose();
      music.stop();
      session.dispose();
      sound.dispose();
      unblockZoom();
      root.remove();
    },
  };
}
