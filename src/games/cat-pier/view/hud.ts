import {
  Phase,
  Step,
  type PierView,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import { Team } from "#/src/games/cat-pier/game/tuning.ts";
import { Role } from "#/src/games/cat-pier/session/roles.ts";
import * as Dom from "#/src/kit/dom.ts";

export interface HudActions {
  readonly recenter: () => void;
  readonly mute: () => void;
  readonly quit: () => void;
}

const SECONDS_PER_MINUTE = 60;
const PAD = 2;
const PERCENT = 100;
const SPEECH = { minMs: 2600, perChar: 70 } as const;
const POP_MS = 1500;
const QUALITY = { good: 0.75, fair: 0.4 } as const;
const POP_COLORS = {
  good: "#3fae6a",
  fair: "#d99a1e",
  bad: "#d9534f",
} as const;
const EDGE = {
  x: 0.92,
  y: 0.88,
  spreadX: 0.42,
  spreadY: 0.4,
  center: 0.5,
} as const;
const MS = 1000;

const TEAM_DOTS: Readonly<Record<Team, string>> = {
  [Team.Red]: "🔴",
  [Team.Blue]: "🔵",
};
const ROLE_ICONS: Readonly<Record<Role, string>> = {
  [Role.Eyes]: "👀",
  [Role.PawOne]: "🐾1",
  [Role.PawTwo]: "🐾2",
};

function clock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(whole / SECONDS_PER_MINUTE))}:${String(whole % SECONDS_PER_MINUTE).padStart(PAD, "0")}`;
}

export class Hud {
  public readonly element: HTMLElement;
  private readonly timer = Dom.element("span", { className: "pill" });
  private readonly scores = Dom.element("span", {
    className: "pill scores-pill",
  });
  private readonly role = Dom.element("span", { className: "pill role-pill" });
  private readonly link = Dom.element("span", { className: "link" });
  private readonly recenter: HTMLButtonElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly bars = Dom.element("div", { className: "bars hidden" });
  private readonly reel = Dom.element("i", { className: "reel" });
  private readonly tension = Dom.element("i", { className: "tension" });
  private readonly speech = Dom.element("div", { className: "speech off" });
  private readonly speaker = Dom.element("b");
  private readonly words = Dom.element("span");
  private readonly message = Dom.element("div", { className: "msg" });
  private readonly popup = Dom.element("div", { className: "pop" });
  private readonly yarn = Dom.element("div", { className: "yarn-pop" });
  private readonly cross = Dom.element("div", { className: "cross hidden" });
  private readonly hint = Dom.element("div", { className: "role-hint" });
  private readonly arrow = Dom.element("div", { className: "arrow hidden" });
  private readonly big = Dom.element("div", { className: "big-count hidden" });
  private readonly snow = Dom.element("div", { className: "snow hidden" });
  private speechUntil = 0;
  private popUntil = 0;
  private snowUntil = 0;

  public constructor(actions: HudActions) {
    const icon = (
      text: string,
      label: string,
      action: () => void,
    ): HTMLButtonElement =>
      Dom.element("button", {
        className: "icon-button",
        text,
        attributes: { type: "button", "aria-label": label },
        on: { click: action },
      });
    this.recenter = icon("◎", "Recenter view", actions.recenter);
    this.muteButton = icon("🔊", "Mute", actions.mute);
    this.speech.append(this.speaker, this.words);
    this.bars.append(
      Dom.element("div", { className: "bar" }, [
        this.reel,
        Dom.element("span", { text: "REEL" }),
      ]),
      Dom.element("div", { className: "bar" }, [
        this.tension,
        Dom.element("span", { text: "LINE STRAIN" }),
      ]),
    );
    this.element = Dom.element("div", { className: "hud" }, [
      Dom.element("div", { className: "top" }, [
        this.timer,
        this.scores,
        this.role,
        Dom.element("span", { className: "spacer" }),
        this.link,
        this.recenter,
        this.muteButton,
        icon("✕", "Quit", actions.quit),
      ]),
      this.bars,
      this.speech,
      this.cross,
      this.hint,
      this.arrow,
      this.big,
      this.message,
      this.popup,
      this.yarn,
      this.snow,
    ]);
  }

  public setMuted(muted: boolean): void {
    this.muteButton.textContent = muted ? "🔇" : "🔊";
  }

  public setRoles(
    team: Team | null,
    roles: readonly Role[],
    teamName: string,
  ): void {
    this.role.title = team === null ? "Watching" : teamName;
    this.role.textContent =
      team === null
        ? "Watching"
        : `${TEAM_DOTS[team]} ${roles.map((r) => ROLE_ICONS[r]).join("") || "cheering"}`;
    this.recenter.classList.toggle("hidden", !roles.includes(Role.Eyes));
    this.cross.classList.toggle("hidden", !roles.includes(Role.Eyes));
  }

  public setLink(text: string): void {
    this.link.textContent = text;
  }

  public say(speaker: string, text: string, now: number): void {
    this.speaker.textContent = speaker;
    this.words.textContent = text;
    this.speech.classList.remove("off");
    this.speechUntil =
      now + Math.max(SPEECH.minMs, text.length * SPEECH.perChar);
  }

  public msg(text: string): void {
    this.message.textContent = text;
  }

  public pop(text: string, quality: number, now: number): void {
    this.popup.textContent = text;
    let color: string = POP_COLORS.bad;
    if (quality > QUALITY.good) {
      color = POP_COLORS.good;
    } else if (quality > QUALITY.fair) {
      color = POP_COLORS.fair;
    }
    this.popup.style.color = color;
    this.popup.classList.add("on");
    this.popUntil = now + POP_MS;
  }

  public caught(value: number): void {
    this.yarn.textContent = `+${String(value)} 🧶`;
    this.yarn.classList.remove("go");
    this.yarn.getBoundingClientRect();
    this.yarn.classList.add("go");
  }

  public snowFor(seconds: number, now: number): void {
    this.snowUntil = Math.max(this.snowUntil, now + seconds * MS);
    this.snow.classList.remove("hidden");
  }

  public update(
    snapshot: Snapshot | null,
    pier: PierView | null,
    eyes: boolean,
    now: number,
  ): void {
    if (now > this.speechUntil) {
      this.speech.classList.add("off");
    }
    if (now > this.popUntil) {
      this.popup.classList.remove("on");
    }
    if (now > this.snowUntil) {
      this.snow.classList.add("hidden");
    }
    if (snapshot === null) {
      this.timer.textContent = "";
      this.scores.textContent = "";
      this.big.classList.add("hidden");
      this.bars.classList.add("hidden");
      return;
    }
    this.timer.textContent =
      snapshot.phase === Phase.Fishing
        ? `R${String(snapshot.round)} · ${clock(snapshot.timeLeft)}`
        : `R${String(snapshot.round)}`;
    this.scores.textContent =
      snapshot.piers
        .map((p) => `${p.team === pier?.team ? "★" : ""}${String(p.score)}`)
        .join(" : ") + " 🧶";
    const counting = snapshot.phase === Phase.Countdown;
    this.big.classList.toggle("hidden", !counting);
    if (counting) {
      this.big.textContent = String(Math.max(1, Math.ceil(snapshot.timeLeft)));
    }
    const fight = pier?.step === Step.Fight;
    this.element.classList.toggle("fighting", fight);
    this.bars.classList.toggle("hidden", !fight);
    if (pier !== null && fight) {
      this.reel.style.width = `${String(pier.progress * PERCENT)}%`;
      this.tension.style.width = `${String(pier.tension * PERCENT)}%`;
    }
    let hint = "";
    if (eyes && pier !== null && snapshot.phase === Phase.Fishing) {
      if (fight) {
        hint = pier.onFish
          ? "👀 Keep the fish in the circle!"
          : "👀 Find the fish!";
      } else if (pier.step === Step.Aim || pier.step === Step.Wait) {
        hint = "👀 Aim near jumping fish";
      }
    }
    this.hint.textContent = hint;
    this.hint.classList.toggle("alert", fight && !pier.onFish);
  }

  public point(
    offscreen: { readonly x: number; readonly y: number } | null,
    width: number,
    height: number,
  ): void {
    this.arrow.classList.toggle("hidden", offscreen === null);
    if (offscreen === null) {
      return;
    }
    this.arrow.style.left = `${String((offscreen.x * EDGE.spreadX + EDGE.center) * width)}px`;
    this.arrow.style.top = `${String((-offscreen.y * EDGE.spreadY + EDGE.center) * height)}px`;
    this.arrow.style.transform = `translate(-50%, -50%) rotate(${String(Math.atan2(-offscreen.y, offscreen.x))}rad)`;
  }
}

export function offscreen(projected: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}): { x: number; y: number } | null {
  const behind = projected.z > 1;
  const off =
    behind || Math.abs(projected.x) > EDGE.x || Math.abs(projected.y) > EDGE.y;
  if (!off) {
    return null;
  }
  const x = behind ? -projected.x : projected.x;
  const y = behind ? -projected.y : projected.y;
  const m = Math.max(Math.abs(x), Math.abs(y)) || 1;
  return { x: x / m, y: y / m };
}
