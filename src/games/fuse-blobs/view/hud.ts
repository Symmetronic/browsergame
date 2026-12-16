import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";
import type * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import type * as Moments from "#/src/games/fuse-blobs/view/moments.ts";
import * as Palette from "#/src/games/fuse-blobs/view/palette.ts";
import * as Dom from "#/src/kit/dom.ts";

const EMOTES: readonly string[] = ["👋", "😂", "😱", "😎", "😤", "💖"];

export interface Callbacks {
  readonly onEmote: (emote: number) => void;
  readonly onMute: () => void;
  readonly onLeave: () => void;
}

interface Frame {
  readonly view: Session.View | null;
  readonly setup: Setup.State;
  readonly latency: number | null;
  readonly muted: boolean;
}

export interface Hud {
  readonly element: HTMLElement;
  readonly update: (frame: Frame) => void;
  readonly react: (
    moments: readonly Moments.Moment[],
    setup: Setup.State,
    me: number | null,
  ) => void;
  readonly showEmote: (slot: number, emote: number) => void;
  readonly reset: () => void;
}

const BANNER_MS = 1100;

const LONG_BANNER_MS = 2600;

const EMOTE_MS = 1800;

const SECONDS_PER_MINUTE = 60;

const PAD = 2;

const GOOD_LATENCY_MS = 80;

const OK_LATENCY_MS = 160;

export function create(callbacks: Callbacks): Hud {
  return new Overlay(callbacks);
}

class Overlay implements Hud {
  public readonly element: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly latency: HTMLElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly banner: HTMLElement;
  private readonly spectating: HTMLElement;
  private readonly picker: HTMLElement;
  private readonly chipBySlot = new Map<number, HTMLElement>();
  private chipsKey = "";
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;

  public constructor(callbacks: Callbacks) {
    this.chips = Dom.element("div", { className: "chips" });
    this.timer = Dom.element("div", { className: "timer" });
    this.latency = Dom.element("div", { className: "latency" });
    this.muteButton = Dom.element("button", {
      className: "icon-button",
      attributes: { "aria-label": "Toggle sound", type: "button" },
      on: { click: callbacks.onMute },
    });
    this.picker = Dom.element(
      "div",
      { className: "emote-picker" },
      EMOTES.map((emote, index) =>
        Dom.element("button", {
          className: "emote-option",
          text: emote,
          attributes: {
            type: "button",
            "aria-label": `Emote ${String(index + 1)}`,
          },
          on: {
            click: () => {
              this.picker.classList.remove("open");
              callbacks.onEmote(index);
            },
          },
        }),
      ),
    );
    const emoteButton = Dom.element("button", {
      className: "icon-button",
      text: "☺",
      attributes: { "aria-label": "Emotes", type: "button" },
      on: {
        click: () => {
          this.picker.classList.toggle("open");
        },
      },
    });
    const leaveButton = Dom.element("button", {
      className: "icon-button",
      text: "✕",
      attributes: { "aria-label": "Leave game", type: "button" },
      on: { click: callbacks.onLeave },
    });
    this.banner = Dom.element("div", { className: "banner" });
    this.spectating = Dom.element("div", {
      className: "spectating",
      text: "Spectating · send some emotes!",
    });
    this.element = Dom.element("div", { className: "hud" }, [
      Dom.element("div", { className: "hud-bar" }, [
        this.chips,
        Dom.element("div", { className: "hud-center" }, [
          this.timer,
          this.latency,
        ]),
        Dom.element("div", { className: "hud-buttons" }, [
          emoteButton,
          this.muteButton,
          leaveButton,
        ]),
      ]),
      this.picker,
      this.banner,
      this.spectating,
    ]);
  }

  public update(frame: Frame): void {
    this.muteButton.textContent = frame.muted ? "🔇" : "🔊";
    this.updateLatency(frame.latency);
    const view = frame.view;
    if (view === null) {
      this.timer.textContent = "";
      this.spectating.classList.remove("shown");
      return;
    }
    this.updateChips(view, frame.setup);
    this.updateTimer(view.round);
    const me = view.round.players.find((player) => player.slot === view.me);
    const spectating = view.phase === Match.Phase.Playing && me?.alive !== true;
    this.spectating.classList.toggle("shown", spectating);
  }

  public react(
    moments: readonly Moments.Moment[],
    setup: Setup.State,
    me: number | null,
  ): void {
    for (const moment of moments) {
      this.reactTo(moment, setup, me);
    }
  }

  public showEmote(slot: number, emote: number): void {
    const chip = this.chipBySlot.get(slot);
    const symbol = EMOTES[emote];
    if (chip === undefined || symbol === undefined) {
      return;
    }
    const bubble = Dom.element("div", {
      className: "emote-bubble",
      text: symbol,
    });
    chip.append(bubble);
    setTimeout(() => {
      bubble.remove();
    }, EMOTE_MS);
  }

  public reset(): void {
    this.chipsKey = "";
    this.banner.classList.remove("shown");
    this.picker.classList.remove("open");
  }

  private reactTo(
    moment: Moments.Moment,
    setup: Setup.State,
    me: number | null,
  ): void {
    switch (moment.type) {
      case "round-started": {
        this.show(`Round ${String(moment.roundNumber)}`, "round", BANNER_MS);
        return;
      }
      case "countdown": {
        this.show(String(moment.count), "count", BANNER_MS);
        return;
      }
      case "go": {
        this.show("Go!", "go", BANNER_MS);
        return;
      }
      case "sudden-death": {
        this.show("Hurry up!", "alarm", LONG_BANNER_MS);
        return;
      }
      case "round-won": {
        this.show(roundText(moment.slot, setup, me), "win", LONG_BANNER_MS);
        return;
      }
      case "match-won":
      case "bomb-placed":
      case "exploded":
      case "crate-broken":
      case "collected":
      case "power-up-appeared":
      case "eliminated":
      case "closed": {
        return;
      }
    }
  }

  private show(text: string, kind: string, duration: number): void {
    this.banner.textContent = text;
    this.banner.className = `banner shown ${kind}`;
    if (this.bannerTimer !== null) {
      clearTimeout(this.bannerTimer);
    }
    this.bannerTimer = setTimeout(() => {
      this.banner.classList.remove("shown");
    }, duration);
  }

  private updateLatency(latency: number | null): void {
    if (latency === null) {
      this.latency.textContent = "";
      return;
    }
    this.latency.textContent = `${String(Math.round(latency))} ms`;
    this.latency.className = `latency ${latencyClass(latency)}`;
  }

  private updateTimer(round: Round.State): void {
    if (Round.suddenDeathStarted(round)) {
      this.timer.textContent = "Hurry!";
      this.timer.classList.add("alarm");
      return;
    }
    this.timer.classList.remove("alarm");
    const seconds = Math.max(
      0,
      Math.ceil((Round.SUDDEN_DEATH_TICK - round.tick) / Round.TICK_RATE),
    );
    const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
    const rest = String(seconds % SECONDS_PER_MINUTE).padStart(PAD, "0");
    this.timer.textContent = `${String(minutes)}:${rest}`;
  }

  private updateChips(view: Session.View, setup: Setup.State): void {
    const alive = new Set(
      view.round.players
        .filter((player) => player.alive)
        .map((player) => player.slot),
    );
    const key = JSON.stringify([
      setup.participants.map((entry) => [entry.slot, entry.name]),
      view.scores,
      [...alive],
      view.me,
    ]);
    if (key === this.chipsKey) {
      return;
    }
    this.chipsKey = key;
    this.chipBySlot.clear();
    Dom.clear(this.chips);
    for (const participant of setup.participants) {
      const chip = this.chip(participant, view, alive.has(participant.slot));
      this.chipBySlot.set(participant.slot, chip);
      this.chips.append(chip);
    }
  }

  private chip(
    participant: Setup.Participant,
    view: Session.View,
    alive: boolean,
  ): HTMLElement {
    const inRound = view.round.players.some(
      (player) => player.slot === participant.slot,
    );
    const wins = view.scores[participant.slot] ?? 0;
    const pips = Array.from({ length: Match.WINS_NEEDED }, (_, index) =>
      Dom.element("span", { className: index < wins ? "pip won" : "pip" }),
    );
    const classes = ["chip"];
    if (!alive || !inRound) {
      classes.push("out");
    }
    if (participant.slot === view.me) {
      classes.push("me");
    }
    return Dom.element(
      "div",
      {
        className: classes.join(" "),
        style: { "--blob": Palette.playerColor(participant.slot) },
      },
      [
        Dom.element("span", { className: "chip-dot" }),
        Dom.element("span", { className: "chip-name", text: participant.name }),
        Dom.element("span", { className: "pips" }, pips),
      ],
    );
  }
}

function roundText(
  slot: number | null,
  setup: Setup.State,
  me: number | null,
): string {
  if (slot === null) {
    return "Draw!";
  }
  if (slot === me) {
    return "You win the round!";
  }
  const name =
    setup.participants.find((entry) => entry.slot === slot)?.name ?? "Someone";
  return `${name} wins the round!`;
}

function latencyClass(latency: number): string {
  if (latency < GOOD_LATENCY_MS) {
    return "good";
  }
  return latency < OK_LATENCY_MS ? "ok" : "bad";
}
