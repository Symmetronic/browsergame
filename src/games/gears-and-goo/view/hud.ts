import * as Board from "#/src/games/gears-and-goo/game/map.ts";
import {
  CARDS,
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
  tierDone,
  towerCost,
  upgradeCost,
  type Card,
} from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  NEUTRAL,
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
import { Cue, type Sound } from "#/src/games/gears-and-goo/view/sound.ts";
import { clear, element } from "#/src/kit/dom.ts";

const ROLES = [Role.Runner, Role.Shooter, Role.Tank] as const;
const ROLE_NAME: Readonly<Record<Role, string>> = {
  [Role.Runner]: "Runner",
  [Role.Shooter]: "Shooter",
  [Role.Tank]: "Tank",
};
const SITE_NAME: Readonly<Record<Board.Site, string>> = {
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
    text: "Slime beetles: fast, cheap swarms that burst into goolings. Strong early.",
  },
};
const LAYOUT = {
  phone: "(max-width: 760px)",
  radial: 112,
  radialItem: 40,
  topBar: 56,
  arrowInset: 34,
  arrows: 3,
  toastSeconds: 3.5,
  toasts: 4,
  minimap: 168,
  minimapPad: 6,
  minimapBase: 3,
  minimapHq: 5,
  minimapUnit: 1.5,
} as const;
const MILLISECONDS = 1000;
const DECIMALS = 10;
const PERCENT = 100;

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
}

function button(
  label: string,
  onClick: () => void,
  className = "gg-button",
): HTMLButtonElement {
  return element("button", {
    className,
    text: label,
    attributes: { type: "button" },
    on: { click: onClick },
  });
}

export class Hud {
  public readonly node: HTMLElement;
  private readonly top: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly radial: HTMLElement;
  private readonly arrows: HTMLElement;
  private readonly toastBox: HTMLElement;
  private readonly research: HTMLElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly status: HTMLElement;
  private toasts: Toast[] = [];
  private signature = "";
  private researchSignature = "";
  private topSignature = "";
  private miniDragging = false;

  public constructor(private readonly options: HudOptions) {
    this.top = element("header", { className: "gg-top" });
    this.panel = element("aside", {
      className: "gg-panel",
      attributes: { "aria-live": "polite" },
    });
    this.radial = element("div", { className: "gg-radial" });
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
    this.research.hidden = true;
    this.status.hidden = true;
    this.node = element("div", { className: "gg-hud" }, [
      this.top,
      this.status,
      this.toastBox,
      this.arrows,
      this.panel,
      this.radial,
      this.minimap,
      this.research,
    ]);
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

  public get researchOpen(): boolean {
    return !this.research.hidden;
  }

  public toggleResearch(open = this.research.hidden): void {
    this.research.hidden = !open;
    this.researchSignature = "";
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
    const node = element("button", {
      className: `gg-toast gg-toast-${notice.alert}`,
      text,
      attributes: { type: "button" },
      style: { "--gg-accent": tint(notice.by).main },
      on: {
        click: () => {
          this.options.scene.focus(notice.base);
        },
      },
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
    this.updateStatus(picture, me);
    this.updatePanel(picture, me);
    this.updateRadial(picture, me);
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
    const ore = me?.ore ?? 0;
    const units = me?.units ?? 0;
    const signature = [
      ore,
      Math.round(rate * DECIMALS),
      mine,
      units,
      this.research.hidden,
      this.options.sound.muted,
    ].join("|");
    if (signature === this.topSignature) {
      return;
    }
    this.topSignature = signature;
    clear(this.top);
    const color = tint(seat).main;
    this.top.append(
      element(
        "div",
        { className: "gg-stat gg-ore", style: { "--gg-accent": color } },
        [
          element("span", { className: "gg-label", text: "Ore" }),
          element("strong", { text: String(ore) }),
          element("small", {
            className: "gg-rate",
            text: `+${(Math.round(rate * DECIMALS) / DECIMALS).toFixed(1)}/s`,
          }),
        ],
      ),
      element("div", { className: "gg-stat" }, [
        element("span", { className: "gg-label", text: "Bases" }),
        element("strong", { text: String(mine) }),
      ]),
      element("div", { className: "gg-stat" }, [
        element("span", { className: "gg-label", text: "Units" }),
        element("strong", {
          text: `${String(units)}/${String(unitCap(mine))}`,
        }),
      ]),
      element("div", { className: "gg-spacer" }),
      button(
        this.research.hidden ? "Research" : "Close research",
        () => {
          this.toggleResearch();
        },
        "gg-button gg-primary",
      ),
      element("button", {
        className: "gg-button gg-icon",
        text: this.options.sound.muted ? "♪̸" : "♪",
        attributes: {
          type: "button",
          "aria-label": "Sound",
          "aria-pressed": String(!this.options.sound.muted),
        },
        on: {
          click: () => {
            this.options.sound.unlock();
            this.options.sound.muted = !this.options.sound.muted;
            this.topSignature = "";
          },
        },
      }),
      button("Leave", () => {
        this.options.leave();
      }),
    );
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

  private phone(): boolean {
    return globalThis.matchMedia(LAYOUT.phone).matches;
  }

  private updatePanel(picture: Picture, me: PlayerView | undefined): void {
    const scene = this.options.scene;
    const id = scene.selected;
    const base = id === null ? undefined : picture.bases[id];
    const spec = id === null ? undefined : scene.match.layout.bases[id];
    const show =
      base !== undefined &&
      spec !== undefined &&
      !(this.phone() && base.owner === scene.match.seat);
    this.panel.hidden = !show;
    if (!show) {
      this.signature = "";
      return;
    }
    const ore = me?.ore ?? 0;
    const signature = JSON.stringify([
      id,
      base,
      ore >= ECONOMY.specialize,
      this.affordable(base, me),
    ]);
    if (signature === this.signature) {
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
        element("h2", { text: SITE_NAME[spec.site] }),
        button(
          "×",
          () => {
            scene.selected = null;
          },
          "gg-close",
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
    for (const part of this.controls(spec.id, base, me)) {
      this.panel.append(part);
    }
  }

  private affordable(base: BaseView, me: PlayerView | undefined): string {
    const ore = me?.ore ?? 0;
    const cards = me?.cards ?? new Set<Card>();
    return [
      ore >= upgradeCost(base.level),
      ore >= towerCost(cards, base.style),
    ].join("");
  }

  private describe(base: BaseView): HTMLElement {
    if (base.style === null) {
      return element("p", {
        className: "gg-note",
        text:
          base.owner === NEUTRAL
            ? "Held by desert scrap. Capture it to claim its ore."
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
    id: number,
    base: BaseView,
    me: PlayerView | undefined,
  ): HTMLElement[] {
    const ore = me?.ore ?? 0;
    const cards = me?.cards ?? new Set<Card>();
    if (base.style === null) {
      return [
        element("p", {
          className: "gg-note",
          text: `Pick a style to start production (${String(ECONOMY.specialize)} ore). This choice is permanent until the base falls.`,
        }),
        element(
          "div",
          { className: "gg-styles" },
          [Style.Gears, Style.Goo].map((style) =>
            element(
              "button",
              {
                className: `gg-style gg-style-${style}`,
                attributes: {
                  type: "button",
                  ...(ore < ECONOMY.specialize ? { disabled: "" } : {}),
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
              ],
            ),
          ),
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
            text: `Tower ${String(Math.round(base.tower * PERCENT))}%`,
            attributes: { type: "button", disabled: "" },
          })
        : this.action("Build tower", cost, ore, () => {
            this.order({ type: Command.Tower, base: id });
          });
    return [
      element("p", {
        className: "gg-note",
        text: `${STYLE_TEXT[style].name} · level ${String(base.level)}`,
      }),
      roles,
      element("div", { className: "gg-actions" }, [upgrade, tower]),
    ];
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

  private updateRadial(picture: Picture, me: PlayerView | undefined): void {
    const scene = this.options.scene;
    const id = scene.selected;
    const base = id === null ? undefined : picture.bases[id];
    const spec = id === null ? undefined : scene.match.layout.bases[id];
    const show =
      base !== undefined &&
      spec !== undefined &&
      this.phone() &&
      base.owner === scene.match.seat;
    this.radial.hidden = !show;
    if (!show) {
      return;
    }
    const at = scene.toScreen(spec.x, spec.y);
    const edge = LAYOUT.radial + LAYOUT.radialItem;
    const x = Math.max(edge, Math.min(this.node.clientWidth - edge, at.x));
    const y = Math.max(
      edge + LAYOUT.topBar,
      Math.min(this.node.clientHeight - edge, at.y),
    );
    this.radial.style.setProperty("left", `${String(Math.round(x))}px`);
    this.radial.style.setProperty("top", `${String(Math.round(y))}px`);
    const signature = JSON.stringify([
      "radial",
      id,
      base,
      this.affordable(base, me),
      (me?.ore ?? 0) >= ECONOMY.specialize,
    ]);
    if (signature === this.radial.dataset["signature"]) {
      return;
    }
    this.radial.dataset["signature"] = signature;
    clear(this.radial);
    const parts = this.controls(spec.id, base, me);
    const buttons = parts.flatMap((part) =>
      part instanceof HTMLButtonElement
        ? [part]
        : [...part.querySelectorAll("button")],
    );
    const close = button(
      "×",
      () => {
        scene.selected = null;
      },
      "gg-close gg-radial-center",
    );
    this.radial.append(close);
    for (const [index, node] of buttons.entries()) {
      const angle =
        -Math.PI / (1 + 1) + (index / buttons.length) * Math.PI * (1 + 1);
      node.classList.add("gg-radial-item");
      node.style.setProperty(
        "--gg-x",
        `${String(Math.round(Math.cos(angle) * LAYOUT.radial))}px`,
      );
      node.style.setProperty(
        "--gg-y",
        `${String(Math.round(Math.sin(angle) * LAYOUT.radial))}px`,
      );
      this.radial.append(node);
    }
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
    if (this.research.hidden) {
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
      ore,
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
          ),
        ]),
        element("p", {
          className: "gg-note",
          text: "One card per tier. Goo research is cheap and early, Gears research is expensive but stronger. Your second tree costs 50% more.",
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
    const scene = this.options.scene;
    const size = scene.match.layout.size;
    const width = LAYOUT.minimap;
    const height = Math.round(LAYOUT.minimap * DEPTH);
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
    const scene = this.options.scene;
    scene.camera.x = x;
    scene.camera.y = y;
  }
}
