import * as Board from "#/src/games/gears-and-goo/game/map.ts";
import {
  CARDS,
  Card,
  ECONOMY,
  KINDS,
  RESEARCH,
  Role,
  STATS,
  Style,
  beats,
  income,
  researchCost,
  researchable,
  specializeCost,
  tierDone,
  towerCost,
  upgradeCost,
} from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  NEUTRAL,
  TICKS_PER_SECOND,
  WAVE_TICKS,
  unitCap,
  type Order,
} from "#/src/games/gears-and-goo/game/world.ts";
import type {
  BaseView,
  Picture,
  PlayerView,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import { DEPTH } from "#/src/games/gears-and-goo/view/effects.ts";
import { tint } from "#/src/games/gears-and-goo/view/palette.ts";
import {
  Alert,
  type Notice,
  type Scene,
} from "#/src/games/gears-and-goo/view/scene.ts";
import type { Settings } from "#/src/games/gears-and-goo/view/settings.ts";
import { Cue, type Sound } from "#/src/games/gears-and-goo/view/sound.ts";
import {
  TIP_TEXT,
  followed,
  next,
  type Situation,
  type Tip,
} from "#/src/games/gears-and-goo/view/tips.ts";
import { clear, element } from "#/src/kit/dom.ts";

const ROLES = [Role.Runner, Role.Shooter, Role.Tank] as const;
const ROLE_NAME: Readonly<Record<Role, string>> = {
  [Role.Runner]: "Runner",
  [Role.Shooter]: "Shooter",
  [Role.Tank]: "Tank",
};
export const SITE_NAME: Readonly<Record<Board.Site, string>> = {
  [Board.Site.Hq]: "Headquarters",
  [Board.Site.Outpost]: "Outpost",
  [Board.Site.Inner]: "Inner base",
  [Board.Site.Core]: "The Core",
};
const STYLE_TEXT: Readonly<
  Record<Style, { readonly name: string; readonly text: string }>
> = {
  [Style.Gears]: {
    name: "Gears",
    text: "Hover tech: tough, long range, shields. Slow to build, scales late.",
  },
  [Style.Goo]: {
    name: "Goo",
    text: "Slime beetles: fast swarms that need less army room and capture bases twice as fast. Strong early.",
  },
};
const LAYOUT = {
  arrowInset: 34,
  arrows: 3,
  toastSeconds: 3.5,
  toasts: 4,
  minimap: 168,
  minimapPad: 6,
  minimapBase: 3,
  minimapHq: 5,
  minimapUnit: 1.5,
  phoneMinimap: 120,
  phone: "(max-width: 760px)",
} as const;
const MILLISECONDS = 1000;
const WAVE_SOON = 5;
const TIP_SECONDS = 20;
const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"] as const;

function arrow(angle: number): string {
  const turn = Math.PI + Math.PI;
  const slot = Math.round(((angle % turn) + turn) / (turn / ARROWS.length));
  return ARROWS[slot % ARROWS.length] ?? "→";
}
const DECIMALS = 10;
const PERCENT = 100;
const ZOOM_STEP = 1.3;

interface Toast {
  readonly node: HTMLElement;
  readonly until: number;
}

export interface HudOptions {
  readonly scene: Scene;
  readonly sound: Sound;
  readonly names: readonly string[];
  readonly send: (order: Order) => void;
  readonly leave: () => void;
  readonly prefs: Prefs;
}

export interface Prefs {
  readonly read: () => Settings;
  readonly write: (settings: Settings) => void;
}

interface Toggle {
  readonly node: HTMLButtonElement;
  readonly on: (settings: Settings) => boolean;
}

function button(
  label: string,
  onClick: () => void,
  className = "gg-button",
  aria?: string,
): HTMLButtonElement {
  return element("button", {
    className,
    text: label,
    attributes: {
      type: "button",
      ...(aria === undefined ? {} : { "aria-label": aria, title: aria }),
    },
    on: { click: onClick },
  });
}

function stat(label: string): {
  readonly node: HTMLElement;
  readonly value: HTMLElement;
  readonly extra: HTMLElement;
} {
  const value = element("strong");
  const extra = element("small", { className: "gg-rate" });
  return {
    node: element("div", { className: "gg-stat" }, [
      element("span", { className: "gg-label", text: label }),
      value,
      extra,
    ]),
    value,
    extra,
  };
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.replaceChildren(text);
  }
}

export class Hud {
  public readonly node: HTMLElement;
  private readonly top: HTMLElement;
  private readonly ore = stat("Ore");
  private readonly bases = stat("Bases");
  private readonly units = stat("Units");
  private readonly waveChip: HTMLElement;
  private readonly waveText: HTMLElement;
  private readonly waveLabel: HTMLElement;
  private readonly waveBar: HTMLElement;
  private lastWave = 0;
  private readonly researchButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menu: HTMLElement;
  private readonly toggles: Toggle[] = [];
  private readonly tipBox: HTMLElement;
  private readonly tipText: HTMLElement;
  private tip: { readonly tip: Tip; readonly until: number } | null = null;
  private readonly panel: HTMLElement;
  private readonly arrows: HTMLElement;
  private readonly toastBox: HTMLElement;
  private readonly research: HTMLElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly miniBox: HTMLElement;
  private readonly miniToggle: HTMLButtonElement;
  private readonly status: HTMLElement;
  private toasts: Toast[] = [];
  private signature = "";
  private researchSignature = "";
  private miniDragging = false;
  private pressing = false;
  private readonly lift = (): void => {
    this.pressing = false;
  };
  private readonly outside = (event: PointerEvent): void => {
    const target = event.target;
    if (
      !this.menu.hidden &&
      target instanceof Node &&
      !this.menu.contains(target) &&
      !this.menuButton.contains(target)
    ) {
      this.menu.hidden = true;
      this.menuButton.setAttribute("aria-expanded", "false");
    }
  };

  public constructor(private readonly options: HudOptions) {
    const scene = options.scene;
    this.researchButton = button(
      "Research",
      () => {
        this.toggleResearch();
      },
      "gg-button gg-primary",
    );
    this.menu = this.buildMenu();
    this.menuButton = button(
      "⚙",
      () => {
        options.sound.unlock();
        this.menu.hidden = !this.menu.hidden;
        this.menuButton.setAttribute(
          "aria-expanded",
          String(!this.menu.hidden),
        );
        this.syncMenu();
      },
      "gg-button gg-icon",
      "Settings: sound, music and tips",
    );
    this.tipText = element("p");
    this.tipBox = element(
      "div",
      { className: "gg-tip", attributes: { role: "note" } },
      [
        element("span", { className: "gg-tip-badge", text: "Tip" }),
        this.tipText,
        element("div", { className: "gg-row" }, [
          button(
            "Got it",
            () => {
              this.closeTip();
            },
            "gg-button gg-small gg-primary",
          ),
          button(
            "No more tips",
            () => {
              this.closeTip();
              this.change({ tips: false });
            },
            "gg-button gg-small",
          ),
        ]),
      ],
    );
    this.tipBox.hidden = true;
    this.waveText = element("strong");
    this.waveLabel = element("span", { className: "gg-label", text: "Wave" });
    this.waveBar = element("span", { className: "gg-wave-fill" });
    this.waveChip = element(
      "div",
      { className: "gg-stat gg-wave", attributes: { role: "timer" } },
      [
        this.waveLabel,
        this.waveText,
        element("span", { className: "gg-wave-bar" }, [this.waveBar]),
      ],
    );
    this.ore.node.classList.add("gg-ore");
    this.bases.node.classList.add("gg-bases");
    this.ore.node.style.setProperty("--gg-accent", tint(scene.match.seat).main);
    this.top = element("header", { className: "gg-top" }, [
      this.ore.node,
      this.bases.node,
      this.units.node,
      this.waveChip,
      element("div", { className: "gg-spacer" }),
      this.researchButton,
      this.menuButton,
      button("Leave", options.leave, "gg-button gg-leave-battle", "Leave"),
    ]);
    this.panel = element("aside", {
      className: "gg-panel",
      attributes: { "aria-live": "polite" },
    });
    this.panel.hidden = true;
    this.arrows = element("div", { className: "gg-arrows" });
    this.toastBox = element("div", {
      className: "gg-toasts",
      attributes: { role: "status" },
    });
    this.research = element("div", {
      className: "gg-overlay gg-research",
      attributes: { role: "dialog", "aria-label": "Research" },
    });
    this.status = element("div", { className: "gg-status" });
    this.minimap = element("canvas", {
      className: "gg-minimap",
      attributes: { "aria-label": "Minimap" },
    });
    this.miniToggle = button(
      "▾",
      () => {
        this.miniBox.classList.toggle("gg-collapsed");
        setText(
          this.miniToggle,
          this.miniBox.classList.contains("gg-collapsed") ? "▴" : "▾",
        );
      },
      "gg-mini-toggle",
      "Show or hide the minimap",
    );
    this.miniBox = element("div", { className: "gg-minibox" }, [
      this.minimap,
      this.miniToggle,
    ]);
    const centerX = (): number => this.node.clientWidth / (1 + 1);
    const centerY = (): number => this.node.clientHeight / (1 + 1);
    const zoom = element("div", { className: "gg-zoom" }, [
      button(
        "+",
        () => {
          scene.zoomAt(ZOOM_STEP, centerX(), centerY());
        },
        "gg-button gg-icon",
        "Zoom in",
      ),
      button(
        "−",
        () => {
          scene.zoomAt(1 / ZOOM_STEP, centerX(), centerY());
        },
        "gg-button gg-icon",
        "Zoom out",
      ),
      button(
        "⤢",
        () => {
          scene.fit();
        },
        "gg-button gg-icon",
        "Show the whole map",
      ),
      button(
        "⌂",
        () => {
          scene.home();
        },
        "gg-button gg-icon",
        "Jump to your HQ",
      ),
    ]);
    this.research.hidden = true;
    this.status.hidden = true;
    this.node = element("div", { className: "gg-hud" }, [
      this.top,
      this.status,
      element("div", { className: "gg-feed" }, [this.tipBox, this.toastBox]),
      this.menu,
      this.arrows,
      this.miniBox,
      zoom,
      this.panel,
      this.research,
    ]);
    this.node.addEventListener(
      "pointerdown",
      () => {
        this.pressing = true;
      },
      { capture: true },
    );
    globalThis.addEventListener("pointerup", this.lift, { capture: true });
    globalThis.addEventListener("pointerdown", this.outside, { capture: true });
    globalThis.addEventListener("pointercancel", this.lift, { capture: true });
    this.minimap.addEventListener("pointerdown", (event) => {
      this.miniDragging = true;
      this.minimap.setPointerCapture(event.pointerId);
      this.jump(event);
    });
    this.minimap.addEventListener("pointermove", (event) => {
      if (this.miniDragging) {
        this.jump(event);
      }
    });
    this.minimap.addEventListener("pointerup", () => {
      this.miniDragging = false;
    });
  }

  public dispose(): void {
    globalThis.removeEventListener("pointerup", this.lift, { capture: true });
    globalThis.removeEventListener("pointerdown", this.outside, {
      capture: true,
    });
    globalThis.removeEventListener("pointercancel", this.lift, {
      capture: true,
    });
  }

  public get researchOpen(): boolean {
    return !this.research.hidden;
  }

  public toggleResearch(open = this.research.hidden): void {
    this.research.hidden = !open;
    this.researchSignature = "";
    setText(this.researchButton, open ? "Close research" : "Research");
    this.options.sound.play(Cue.Click);
  }

  public notice(notice: Notice, now: number): void {
    const spec = this.options.scene.match.layout.bases[notice.base];
    if (spec === undefined) {
      return;
    }
    const place = SITE_NAME[spec.site];
    const by = this.options.names[notice.by] ?? "Someone";
    let text = "";
    switch (notice.alert) {
      case Alert.Captured: {
        text = `${place} captured`;
        break;
      }
      case Alert.Lost: {
        text = `${place} lost to ${by}`;
        break;
      }
      case Alert.Siege: {
        text = `${place} under attack by ${by}`;
        this.options.sound.play(Cue.Alarm);
        break;
      }
    }
    this.toast(text, notice.by, now, () => {
      this.options.scene.focus(notice.base);
    });
  }

  public toast(
    text: string,
    owner: number,
    now: number,
    onClick: () => void = () => undefined,
  ): void {
    const node = element("button", {
      className: "gg-toast",
      text,
      attributes: { type: "button" },
      style: { "--gg-accent": tint(owner).main },
      on: { click: onClick },
    });
    this.toastBox.prepend(node);
    this.toasts.unshift({
      node,
      until: now + LAYOUT.toastSeconds * MILLISECONDS,
    });
    for (const old of this.toasts.slice(LAYOUT.toasts)) {
      old.node.remove();
    }
    this.toasts = this.toasts.slice(0, LAYOUT.toasts);
  }

  public update(now: number): void {
    const scene = this.options.scene;
    const picture = scene.picture;
    if (picture === null) {
      return;
    }
    const seat = scene.match.seat;
    const me = picture.players[seat];
    this.toasts = this.toasts.filter((toast) => {
      if (toast.until > now) {
        return true;
      }
      toast.node.remove();
      return false;
    });
    this.updateTop(picture, me);
    this.updateWave(picture, now);
    this.updateTip(picture, me, now);
    this.updateStatus(picture, me);
    this.updatePanel(picture, me);
    this.updateArrows(picture);
    this.updateResearch(picture, me);
    this.drawMinimap(picture);
  }

  private myBases(picture: Picture): BaseView[] {
    const seat = this.options.scene.match.seat;
    return picture.bases.filter((base) => base.owner === seat);
  }

  private updateTop(picture: Picture, me: PlayerView | undefined): void {
    const seat = this.options.scene.match.seat;
    const owned = this.options.scene.match.layout.bases.filter(
      (spec) => picture.bases[spec.id]?.owner === seat,
    );
    const rate = income(owned.map((spec) => spec.income));
    const mine = this.myBases(picture).length;
    setText(this.ore.value, String(me?.ore ?? 0));
    setText(
      this.ore.extra,
      `+${(Math.round(rate * DECIMALS) / DECIMALS).toFixed(1)}/s`,
    );
    setText(this.bases.value, String(mine));
    setText(
      this.units.value,
      `${String(me?.units ?? 0)}/${String(unitCap(mine))}`,
    );
  }

  private buildMenu(): HTMLElement {
    const toggle = (
      label: string,
      on: (settings: Settings) => boolean,
      flip: (settings: Settings) => Partial<Settings>,
    ): HTMLButtonElement => {
      const node = button(
        label,
        () => {
          this.change(flip(this.options.prefs.read()));
        },
        "gg-toggle",
      );
      node.setAttribute("role", "switch");
      this.toggles.push({ node, on });
      return node;
    };
    const menu = element(
      "div",
      { className: "gg-menu", attributes: { role: "menu" } },
      [
        toggle(
          "Sound effects",
          (settings) => settings.effects,
          (settings) => ({ effects: !settings.effects }),
        ),
        toggle(
          "Music",
          (settings) => settings.music,
          (settings) => ({ music: !settings.music }),
        ),
        toggle(
          "Tips",
          (settings) => settings.tips,
          (settings) => ({ tips: !settings.tips, seen: [] }),
        ),
      ],
    );
    menu.hidden = true;
    return menu;
  }

  private change(patch: Partial<Settings>): void {
    this.options.prefs.write({ ...this.options.prefs.read(), ...patch });
    if (!this.options.prefs.read().tips) {
      this.tip = null;
      this.tipBox.hidden = true;
    }
    this.syncMenu();
  }

  private syncMenu(): void {
    const settings = this.options.prefs.read();
    for (const toggle of this.toggles) {
      toggle.node.setAttribute("aria-checked", String(toggle.on(settings)));
    }
  }

  private closeTip(): void {
    const tip = this.tip;
    this.tip = null;
    this.tipBox.hidden = true;
    if (tip !== null) {
      const settings = this.options.prefs.read();
      this.change({ seen: [...settings.seen, tip.tip] });
    }
  }

  private situation(picture: Picture, me: PlayerView | undefined): Situation {
    const scene = this.options.scene;
    const seat = scene.match.seat;
    const specs = scene.match.layout.bases;
    const mine = picture.bases
      .map((base, id) => ({ base, spec: specs[id] }))
      .filter(({ base }) => base.owner === seat);
    const selected =
      scene.selected === null ? undefined : picture.bases[scene.selected];
    return {
      seconds: picture.tick / TICKS_PER_SECOND,
      hqSelected:
        scene.selected !== null && specs[scene.selected]?.seat === seat,
      selectedUnstyled: selected?.owner === seat && selected.style === null,
      styled: mine.filter(({ base }) => base.style !== null).length,
      wave: picture.wave,
      waveIn: picture.waveIn / TICKS_PER_SECOND,
      lanes: mine.filter(({ base }) => base.lane !== null).length,
      ore: me?.ore ?? 0,
      capturedUnstyled: mine.some(
        ({ base, spec }) => spec?.seat !== seat && base.style === null,
      ),
      underAttack: mine.some(({ base }) => base.attackers !== NEUTRAL),
      researchOpen: this.researchOpen,
    };
  }

  private updateTip(
    picture: Picture,
    me: PlayerView | undefined,
    now: number,
  ): void {
    const settings = this.options.prefs.read();
    if (!settings.tips || picture.winner !== null || me?.alive === false) {
      return;
    }
    const situation = this.situation(picture, me);
    if (this.tip !== null) {
      if (followed(this.tip.tip, situation) || now > this.tip.until) {
        this.closeTip();
      }
      return;
    }
    const tip = next(situation, new Set(settings.seen));
    if (tip === null) {
      return;
    }
    this.tip = { tip, until: now + TIP_SECONDS * MILLISECONDS };
    setText(this.tipText, TIP_TEXT[tip]);
    this.tipBox.hidden = false;
  }

  private updateWave(picture: Picture, now: number): void {
    const seconds = Math.ceil(picture.waveIn / TICKS_PER_SECOND);
    setText(this.waveLabel, `Wave ${String(picture.wave + 1)} in`);
    setText(this.waveText, `${String(seconds)}s`);
    this.waveChip.setAttribute(
      "aria-label",
      `Wave ${String(picture.wave + 1)} in ${String(seconds)} seconds`,
    );
    this.waveBar.style.setProperty(
      "width",
      `${String(Math.round((1 - picture.waveIn / WAVE_TICKS) * PERCENT))}%`,
    );
    this.waveChip.classList.toggle("gg-wave-soon", seconds <= WAVE_SOON);
    if (picture.wave > this.lastWave) {
      this.lastWave = picture.wave;
      this.options.sound.play(Cue.Horn);
      this.toast(
        `Wave ${String(picture.wave)}: your bases send their units`,
        this.options.scene.match.seat,
        now,
      );
    }
  }

  private updateStatus(picture: Picture, me: PlayerView | undefined): void {
    const text =
      me?.alive === false && picture.winner === null
        ? "You were eliminated. Watching the rest of the match."
        : "";
    if (this.status.textContent !== text) {
      this.status.textContent = text;
      this.status.hidden = text === "";
    }
  }

  private updatePanel(picture: Picture, me: PlayerView | undefined): void {
    const scene = this.options.scene;
    const id = scene.selected;
    const base = id === null ? undefined : picture.bases[id];
    const spec = id === null ? undefined : scene.match.layout.bases[id];
    const show = base !== undefined && spec !== undefined;
    this.panel.hidden = !show;
    this.node.classList.toggle("gg-sheet-open", show);
    if (!show) {
      this.signature = "";
      return;
    }
    const signature = JSON.stringify([
      id,
      base.owner,
      base.style,
      base.role,
      base.level,
      base.tower > 0,
      base.lane,
      this.affordable(spec.site, base, me),
    ]);
    if (signature === this.signature || this.pressing) {
      return;
    }
    this.signature = signature;
    clear(this.panel);
    this.panel.style.setProperty("--gg-accent", tint(base.owner).main);
    const owner =
      base.owner === NEUTRAL
        ? "Neutral"
        : (this.options.names[base.owner] ?? "Unknown");
    this.panel.append(
      element("div", { className: "gg-panel-head" }, [
        element("h2", {
          text:
            spec.seat === scene.match.seat && base.owner === scene.match.seat
              ? "Your HQ"
              : SITE_NAME[spec.site],
        }),
        button(
          "×",
          () => {
            scene.selected = null;
          },
          "gg-close",
          "Close",
        ),
      ]),
      element("p", {
        className: "gg-owner",
        text: `${owner} · +${String(spec.income)} ore/s`,
      }),
    );
    if (base.owner !== scene.match.seat) {
      this.panel.append(this.describe(base));
      return;
    }
    for (const part of this.controls(spec, base, me)) {
      this.panel.append(part);
    }
  }

  private affordable(
    site: Board.Site,
    base: BaseView,
    me: PlayerView | undefined,
  ): string {
    const ore = me?.ore ?? 0;
    const cards = me?.cards ?? new Set<Card>();
    return [
      ore >= specializeCost(Style.Goo, site === Board.Site.Hq),
      ore >= specializeCost(Style.Gears, site === Board.Site.Hq),
      ore >= upgradeCost(base.level),
      ore >= towerCost(cards, base.style),
      site,
    ].join("");
  }

  private describe(base: BaseView): HTMLElement {
    if (base.style === null) {
      return element("p", {
        className: "gg-note",
        text:
          base.owner === NEUTRAL
            ? "Held by desert scrap. Send units here to capture it and claim its ore."
            : "Not specialized yet.",
      });
    }
    const kind = KINDS[base.style][base.role];
    return element("p", {
      className: "gg-note",
      text: `${STYLE_TEXT[base.style].name} base making ${STATS[kind].name}s at level ${String(base.level)}${base.tower > 0 ? ", with tower" : ""}.`,
    });
  }

  private order(order: Order): void {
    this.options.sound.unlock();
    this.options.sound.play(Cue.Click);
    this.options.send(order);
  }

  private controls(
    spec: Board.BaseSpec,
    base: BaseView,
    me: PlayerView | undefined,
  ): HTMLElement[] {
    const id = spec.id;
    const ore = me?.ore ?? 0;
    const cards = me?.cards ?? new Set<Card>();
    if (base.style === null) {
      return [
        element("p", {
          className: "gg-note",
          text: "Pick a style to start production. Units are free: ore only pays for the style, upgrades, towers and research. The choice lasts until the base falls.",
        }),
        element(
          "div",
          { className: "gg-styles" },
          [Style.Gears, Style.Goo].map((style) => {
            const cost = specializeCost(style, spec.site === Board.Site.Hq);
            return element(
              "button",
              {
                className: `gg-style gg-style-${style}`,
                attributes: {
                  type: "button",
                  ...(ore < cost ? { disabled: "" } : {}),
                },
                on: {
                  click: () => {
                    this.order({ type: Command.Specialize, base: id, style });
                  },
                },
              },
              [
                element("strong", { text: STYLE_TEXT[style].name }),
                element("span", { text: STYLE_TEXT[style].text }),
                element("small", { text: `${String(cost)} ore` }),
              ],
            );
          }),
        ),
      ];
    }
    const style = base.style;
    const roles = element(
      "div",
      {
        className: "gg-roles",
        attributes: { role: "radiogroup", "aria-label": "Unit role" },
      },
      ROLES.map((role) => {
        const kind = KINDS[style][role];
        return element(
          "button",
          {
            className: "gg-role",
            attributes: {
              type: "button",
              role: "radio",
              "aria-checked": String(base.role === role),
            },
            on: {
              click: () => {
                this.order({ type: Command.SetRole, base: id, role });
              },
            },
          },
          [
            element("strong", { text: STATS[kind].name }),
            element("span", { text: ROLE_NAME[role] }),
            element("small", { text: `beats ${ROLE_NAME[beats(role)]}` }),
          ],
        );
      }),
    );
    const upgrade =
      base.level >= ECONOMY.maxLevel
        ? element("button", {
            className: "gg-action",
            text: "Production maxed",
            attributes: { type: "button", disabled: "" },
          })
        : this.action(
            `Production L${String(base.level + 1)}`,
            upgradeCost(base.level),
            ore,
            () => {
              this.order({ type: Command.Upgrade, base: id });
            },
          );
    const cost = towerCost(cards, style);
    const tower =
      base.tower > 0
        ? element("button", {
            className: "gg-action",
            text: "Tower built",
            attributes: { type: "button", disabled: "" },
          })
        : this.action("Build tower", cost, ore, () => {
            this.order({ type: Command.Tower, base: id });
          });
    return [
      element("p", {
        className: "gg-note",
        text: `${STYLE_TEXT[style].name} · level ${String(base.level)} · builds units for free`,
      }),
      roles,
      element("div", { className: "gg-actions" }, [upgrade, tower]),
      this.lanes(spec, base),
    ];
  }

  private lanes(spec: Board.BaseSpec, base: BaseView): HTMLElement {
    const layout = this.options.scene.match.layout;
    const choice = (
      label: string,
      toward: number | null,
      hint: string,
    ): HTMLElement =>
      element(
        "button",
        {
          className: "gg-lane",
          attributes: {
            type: "button",
            role: "radio",
            "aria-checked": String(base.lane === toward),
            title: hint,
          },
          on: {
            click: () => {
              this.order({ type: Command.Route, base: spec.id, toward });
            },
          },
        },
        [element("strong", { text: label })],
      );
    return element("div", { className: "gg-lanes" }, [
      element("p", {
        className: "gg-note",
        text: "Send units at each wave: tap a lane here or an arrow on the map.",
      }),
      element(
        "div",
        {
          className: "gg-lane-row",
          attributes: { role: "radiogroup", "aria-label": "Send units" },
        },
        [
          choice("Auto", null, "Nearest base you don't own"),
          ...(layout.neighbors[spec.id] ?? []).flatMap((toward) => {
            const other = layout.bases[toward];
            if (other === undefined) {
              return [];
            }
            const angle = Math.atan2(
              (other.y - spec.y) * DEPTH,
              other.x - spec.x,
            );
            return [
              choice(
                `${arrow(angle)} ${SITE_NAME[other.site]}`,
                toward,
                `Send units toward the ${SITE_NAME[other.site].toLowerCase()}`,
              ),
            ];
          }),
        ],
      ),
    ]);
  }

  private action(
    label: string,
    cost: number,
    ore: number,
    onClick: () => void,
  ): HTMLButtonElement {
    return element(
      "button",
      {
        className: "gg-action",
        attributes: { type: "button", ...(ore < cost ? { disabled: "" } : {}) },
        on: { click: onClick },
      },
      [
        element("span", { text: label }),
        element("small", { text: `${String(cost)} ore` }),
      ],
    );
  }

  private updateArrows(picture: Picture): void {
    const scene = this.options.scene;
    const team = scene.match.lineup.entrants[scene.match.seat]?.team;
    const width = this.node.clientWidth;
    const height = this.node.clientHeight;
    const threatened = picture.bases
      .map((base, id) => ({ base, spec: scene.match.layout.bases[id] }))
      .filter(
        ({ base, spec }) =>
          spec !== undefined &&
          base.attackers !== NEUTRAL &&
          scene.match.lineup.entrants[base.owner]?.team === team &&
          !scene.visible(spec.x, spec.y),
      )
      .slice(0, LAYOUT.arrows);
    const signature = JSON.stringify(threatened.map(({ spec }) => spec?.id));
    if (signature !== this.arrows.dataset["signature"]) {
      this.arrows.dataset["signature"] = signature;
      clear(this.arrows);
      for (const { base, spec } of threatened) {
        if (spec === undefined) {
          continue;
        }
        this.arrows.append(
          element("button", {
            className: "gg-arrow",
            attributes: {
              type: "button",
              "aria-label": `${SITE_NAME[spec.site]} under attack`,
              "data-base": String(spec.id),
            },
            style: { "--gg-accent": tint(base.attackers).main },
            on: {
              click: () => {
                scene.focus(spec.id);
              },
            },
          }),
        );
      }
    }
    for (const node of this.arrows.querySelectorAll<HTMLElement>(".gg-arrow")) {
      const spec = scene.match.layout.bases[Number(node.dataset["base"])];
      if (spec === undefined) {
        continue;
      }
      const at = scene.toScreen(spec.x, spec.y);
      const dx = at.x - width / (1 + 1);
      const dy = at.y - height / (1 + 1);
      const reach = Math.min(
        (width / (1 + 1) - LAYOUT.arrowInset) / Math.max(Math.abs(dx), 1),
        (height / (1 + 1) - LAYOUT.arrowInset) / Math.max(Math.abs(dy), 1),
      );
      node.style.setProperty(
        "left",
        `${String(Math.round(width / (1 + 1) + dx * reach))}px`,
      );
      node.style.setProperty(
        "top",
        `${String(Math.round(height / (1 + 1) + dy * reach))}px`,
      );
      node.style.setProperty("--gg-angle", `${String(Math.atan2(dy, dx))}rad`);
    }
  }

  private updateResearch(picture: Picture, me: PlayerView | undefined): void {
    if (this.research.hidden || this.pressing) {
      return;
    }
    const seat = this.options.scene.match.seat;
    const cards = me?.cards ?? new Set<Card>();
    const ore = me?.ore ?? 0;
    const styled = (style: Style): number =>
      picture.bases.filter(
        (base) => base.owner === seat && base.style === style,
      ).length;
    const signature = JSON.stringify([
      [...cards],
      Object.values(Card).map((card) => ore >= researchCost(cards, card)),
      styled(Style.Gears),
      styled(Style.Goo),
    ]);
    if (signature === this.researchSignature) {
      return;
    }
    this.researchSignature = signature;
    clear(this.research);
    const columns = [Style.Gears, Style.Goo].map((style) =>
      element("section", { className: `gg-tree gg-tree-${style}` }, [
        element("h3", { text: STYLE_TEXT[style].name }),
        ...RESEARCH[style].map((tier, index) =>
          element("div", { className: "gg-tier" }, [
            element("p", {
              className: "gg-tier-head",
              text: `Tier ${String(index + 1)} · needs ${String(tier.bases)} ${STYLE_TEXT[style].name} base${tier.bases > 1 ? "s" : ""}`,
            }),
            element(
              "div",
              { className: "gg-cards" },
              tier.cards.map((card) =>
                this.card(
                  card,
                  cards,
                  ore,
                  styled(style),
                  tierDone(cards, style, index),
                ),
              ),
            ),
          ]),
        ),
      ]),
    );
    this.research.append(
      element("div", { className: "gg-research-box" }, [
        element("div", { className: "gg-panel-head" }, [
          element("h2", { text: "Research" }),
          button(
            "×",
            () => {
              this.toggleResearch(false);
            },
            "gg-close",
            "Close research",
          ),
        ]),
        element("p", {
          className: "gg-note",
          text: "One card per tier. Goo research is cheap and early, Gears research is expensive but much stronger late. Your second tree costs 50% more.",
        }),
        element("div", { className: "gg-trees" }, columns),
      ]),
    );
  }

  private card(
    card: Card,
    owned: ReadonlySet<Card>,
    ore: number,
    styled: number,
    done: boolean,
  ): HTMLElement {
    const info = CARDS[card];
    const cost = researchCost(owned, card);
    const has = owned.has(card);
    const open = researchable(owned, card, styled);
    let state = "locked";
    if (has) {
      state = "owned";
    } else if (done) {
      state = "skipped";
    } else if (open) {
      state = "open";
    }
    return element(
      "button",
      {
        className: `gg-card gg-card-${state}`,
        attributes: {
          type: "button",
          ...(open && ore >= cost ? {} : { disabled: "" }),
        },
        on: {
          click: () => {
            this.order({ type: Command.Research, card });
            this.options.sound.play(Cue.Research);
          },
        },
      },
      [
        element("strong", { text: info.title }),
        element("span", { text: info.text }),
        element("small", { text: has ? "Researched" : `${String(cost)} ore` }),
      ],
    );
  }

  private drawMinimap(picture: Picture): void {
    const canvas = this.minimap;
    if (this.miniBox.classList.contains("gg-collapsed")) {
      return;
    }
    const scene = this.options.scene;
    const size = scene.match.layout.size;
    const width = globalThis.matchMedia(LAYOUT.phone).matches
      ? LAYOUT.phoneMinimap
      : LAYOUT.minimap;
    const height = Math.round(width * DEPTH);
    const ratio = Math.min(1 + 1, globalThis.devicePixelRatio || 1);
    if (canvas.width !== width * ratio) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = `${String(width)}px`;
      canvas.style.height = `${String(height)}px`;
    }
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }
    const s = (width / size) * ratio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "rgba(24,19,14,0.92)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s * DEPTH, 0, 0);
    ctx.strokeStyle = "rgba(233,201,139,0.25)";
    ctx.lineWidth = LAYOUT.minimapPad / s;
    for (const [a, b] of scene.match.layout.lanes) {
      const from = scene.match.layout.bases[a];
      const to = scene.match.layout.bases[b];
      if (from !== undefined && to !== undefined) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
    }
    const unit = LAYOUT.minimapUnit / s;
    for (const view of picture.units) {
      ctx.fillStyle = tint(view.owner).main;
      ctx.fillRect(view.x - unit, view.y - unit, unit + unit, unit + unit);
    }
    for (const [id, base] of picture.bases.entries()) {
      const spec = scene.match.layout.bases[id];
      if (spec === undefined) {
        continue;
      }
      const radius =
        (spec.site === Board.Site.Hq || spec.site === Board.Site.Core
          ? LAYOUT.minimapHq
          : LAYOUT.minimapBase) / s;
      ctx.fillStyle = tint(base.owner).main;
      ctx.beginPath();
      ctx.ellipse(
        spec.x,
        spec.y,
        radius * ratio,
        radius * ratio,
        0,
        0,
        Math.PI + Math.PI,
      );
      ctx.fill();
      if (base.attackers !== NEUTRAL) {
        ctx.strokeStyle = tint(base.attackers).main;
        ctx.lineWidth = 1 / s;
        ctx.stroke();
      }
      if (spec.seat === scene.match.seat && base.owner === scene.match.seat) {
        ctx.strokeStyle = "#fff6e0";
        ctx.lineWidth = (1 + 1) / s;
        ctx.stroke();
      }
    }
    const topLeft = scene.toWorld(0, 0);
    const bottomRight = scene.toWorld(
      this.node.clientWidth,
      this.node.clientHeight,
    );
    ctx.strokeStyle = "#fff6e0";
    ctx.lineWidth = 1 / s;
    ctx.strokeRect(
      topLeft.x,
      topLeft.y,
      bottomRight.x - topLeft.x,
      bottomRight.y - topLeft.y,
    );
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private jump(event: PointerEvent): void {
    const rect = this.minimap.getBoundingClientRect();
    const size = this.options.scene.match.layout.size;
    const x = ((event.clientX - rect.left) / rect.width) * size;
    const y = ((event.clientY - rect.top) / rect.height) * size;
    this.options.scene.lookAt(x, y);
  }
}
