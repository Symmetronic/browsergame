import {
  SLOTS,
  WARDROBE,
  wear,
  type Cosmetic,
  type Wardrobe,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import {
  Phase,
  type PierView,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import {
  canBuy,
  OFFERS,
  Shelf,
  type Item,
} from "#/src/games/cat-pier/game/shop.ts";
import { MATCH, Team, TEAMS } from "#/src/games/cat-pier/game/tuning.ts";
import type { Lobby } from "#/src/games/cat-pier/net/protocol.ts";
import { lineup, Role, ROLES } from "#/src/games/cat-pier/session/roles.ts";
import * as Dom from "#/src/kit/dom.ts";

export interface ScreenActions {
  readonly seat: (team: Team, role: Role | null) => void;
  readonly start: () => void;
  readonly toSetup: () => void;
  readonly leave: () => void;
  readonly buy: (item: Item) => void;
  readonly ready: (ready: boolean) => void;
  readonly wardrobeBuy: (id: Cosmetic) => void;
  readonly wardrobeWear: (id: Cosmetic) => void;
}

export interface ScreenModel {
  readonly me: number;
  readonly isHost: boolean;
  readonly lobby: Lobby;
  readonly names: ReadonlyMap<number, string>;
  readonly snapshot: Snapshot | null;
  readonly myTeam: Team | null;
  readonly wardrobe: Wardrobe;
  readonly offered: (item: Item) => boolean;
}

export const TEAM_NAMES: Readonly<Record<Team, string>> = {
  [Team.Red]: "Red pier",
  [Team.Blue]: "Blue pier",
};

const ROLE_LABELS: Readonly<
  Record<
    Role,
    { readonly icon: string; readonly name: string; readonly text: string }
  >
> = {
  [Role.Eyes]: {
    icon: "👀",
    name: "Eyes",
    text: "aim with gyro, track the fish",
  },
  [Role.PawOne]: {
    icon: "🐾",
    name: "Paw 1",
    text: "swipe to cast, tap the beat",
  },
  [Role.PawTwo]: {
    icon: "🐾",
    name: "Paw 2",
    text: "swipe to cast, tap the beat",
  },
};

function button(
  text: string,
  className: string,
  action: () => void,
  disabled = false,
): HTMLButtonElement {
  const node = Dom.element("button", {
    className,
    text,
    attributes: { type: "button" },
    on: { click: action },
  });
  node.disabled = disabled;
  return node;
}

function heading(text: string): HTMLElement {
  return Dom.element("p", { className: "label", text });
}

export class Screens {
  public readonly element: HTMLElement;
  private signature = "";
  private timer: HTMLElement | null = null;

  public constructor(private readonly actions: ScreenActions) {
    this.element = Dom.element("div", { className: "screen hidden" });
  }

  public render(model: ScreenModel): void {
    const phase = model.lobby.playing ? (model.snapshot?.phase ?? null) : null;
    const showing =
      !model.lobby.playing || phase === Phase.Shop || phase === Phase.Over;
    const timer =
      phase === Phase.Shop ? Math.ceil(model.snapshot?.timeLeft ?? 0) : 0;
    const signature = JSON.stringify([
      model.lobby,
      model.wardrobe,
      phase,
      model.snapshot?.round ?? null,
      model.snapshot?.piers.map((p) => [
        p.team,
        p.score,
        p.count,
        p.yarn,
        p.owned,
        p.ready,
      ]) ?? null,
      model.myTeam,
    ]);
    if (signature === this.signature) {
      this.showTimer(timer);
      return;
    }
    this.signature = signature;
    this.element.classList.toggle("hidden", !showing);
    if (!showing) {
      Dom.clear(this.element);
      this.timer = null;
      return;
    }
    const scroll =
      this.element.firstElementChild instanceof HTMLElement
        ? this.element.firstElementChild.scrollTop
        : 0;
    this.timer = null;
    const card = Dom.element("div", { className: "card" });
    if (!model.lobby.playing) {
      card.append(...this.setup(model));
    } else if (phase === Phase.Shop && model.snapshot !== null) {
      card.append(...this.shop(model, model.snapshot));
    } else if (model.snapshot !== null) {
      card.append(...this.results(model, model.snapshot));
    }
    this.element.replaceChildren(card);
    card.scrollTop = scroll;
    this.showTimer(timer);
  }

  private showTimer(seconds: number): void {
    if (this.timer !== null) {
      this.timer.textContent = `Next round in ${String(seconds)} s, or when every team is ready.`;
    }
  }

  private setup(model: ScreenModel): Node[] {
    const roles = lineup(model.lobby.seats);
    const teams = TEAMS.map((team) => {
      const members = model.lobby.seats.filter((s) => s.team === team);
      const mine = model.myTeam === team;
      return Dom.element(
        "section",
        { className: `team team-${team}${mine ? " mine" : ""}` },
        [
          Dom.element("header", {}, [
            Dom.element("b", { text: TEAM_NAMES[team] }),
            mine
              ? Dom.element("span", { className: "badge", text: "your team" })
              : button("Join", "ghost small", () => {
                  this.actions.seat(team, null);
                }),
          ]),
          Dom.element(
            "div",
            { className: "chips" },
            members.length === 0
              ? [Dom.element("span", { className: "muted", text: "empty" })]
              : members.map((s) =>
                  Dom.element("span", {
                    className: "chip",
                    text:
                      s.slot === model.me
                        ? `${model.names.get(s.slot) ?? "You"} (you)`
                        : (model.names.get(s.slot) ?? "Cat"),
                  }),
                ),
          ),
          ...ROLES.map((role) => {
            const owner = roles[team][role];
            const claimed = members.some((s) => s.roles.includes(role));
            const label = ROLE_LABELS[role];
            let who = "free";
            if (owner !== null) {
              who = model.names.get(owner) ?? "Cat";
              who = claimed ? who : `${who} covers it`;
            }
            return button(
              `${label.icon} ${label.name} · ${who}`,
              `role${owner === model.me ? " on" : ""}`,
              () => {
                this.actions.seat(team, role);
              },
              members.length > 0 && !mine,
            );
          }),
        ],
      );
    });
    const active = TEAMS.filter((team) =>
      model.lobby.seats.some((s) => s.team === team),
    ).length;
    return [
      Dom.element("h1", { className: "logo", text: "Cat Pier" }),
      Dom.element("p", {
        className: "tag",
        text: "Co-op fishing for plush cats. Two piers, one lake, the bigger catch wins.",
      }),
      Dom.element("div", { className: "teams" }, teams),
      Dom.element("p", {
        className: "hint",
        text: "Tap a role to take it. Free roles are covered by the first cat of the team, so 1–3 phones per team work.",
      }),
      ...this.wardrobe(model, false),
      model.isHost
        ? button(active > 1 ? "Start match" : "Start practice", "big", () => {
            this.actions.start();
          })
        : Dom.element("p", {
            className: "wait",
            text: "Waiting for the host to start…",
          }),
      button("Leave", "ghost", () => {
        this.actions.leave();
      }),
    ];
  }

  private scoreline(snapshot: Snapshot): HTMLElement {
    return Dom.element(
      "div",
      { className: "scores" },
      snapshot.piers.map((p) =>
        Dom.element("span", {
          className: `score score-${p.team}`,
          text: `${TEAM_NAMES[p.team]} · ${String(p.score)} 🧶 · ${String(p.count)} 🐟`,
        }),
      ),
    );
  }

  private shop(model: ScreenModel, snapshot: Snapshot): Node[] {
    const pier = snapshot.piers.find((p) => p.team === model.myTeam) ?? null;
    const rivals = snapshot.piers.filter((p) => p.team !== model.myTeam);
    const nodes: Node[] = [
      Dom.element("h2", {
        text: `Round ${String(snapshot.round)} of ${String(MATCH.rounds)} done`,
      }),
      this.scoreline(snapshot),
    ];
    this.timer = Dom.element("p", { className: "hint" });
    nodes.push(this.timer);
    if (pier !== null) {
      nodes.push(...this.teamShop(model, pier));
      nodes.push(
        button(
          pier.ready
            ? "✓ Ready – tap to keep shopping"
            : "Ready for the next round",
          pier.ready ? "ghost" : "big",
          () => {
            this.actions.ready(!pier.ready);
          },
        ),
      );
    }
    for (const rival of rivals) {
      nodes.push(
        Dom.element("p", {
          className: "hint",
          text: `${TEAM_NAMES[rival.team]} is ${rival.ready ? "ready" : "still shopping"}.`,
        }),
      );
    }
    nodes.push(...this.wardrobe(model, true));
    return nodes;
  }

  private teamShop(model: ScreenModel, pier: PierView): Node[] {
    const purse = { yarn: pier.yarn, owned: pier.owned };
    const shelf = (kind: Shelf, title: string): Node[] => [
      heading(title),
      Dom.element(
        "div",
        { className: "shelf" },
        OFFERS.filter((o) => o.shelf === kind && model.offered(o.item)).map(
          (o) => {
            const owned = o.once && pier.owned.includes(o.item);
            const count = pier.owned.filter((i) => i === o.item).length;
            return Dom.element(
              "div",
              { className: `offer${owned ? " owned" : ""}` },
              [
                Dom.element("span", { className: "icon", text: o.icon }),
                Dom.element("div", {}, [
                  Dom.element("b", { text: o.name }),
                  Dom.element("small", { text: o.text }),
                ]),
                owned
                  ? Dom.element("span", { className: "badge", text: "owned" })
                  : button(
                      `${String(o.price)} 🧶${count > 0 ? ` (${String(count)})` : ""}`,
                      "buy",
                      () => {
                        this.actions.buy(o.item);
                      },
                      !canBuy(purse, o.item),
                    ),
              ],
            );
          },
        ),
      ),
    ];
    return [
      Dom.element("p", {
        className: "purse",
        text: `Team yarn: ${String(pier.yarn)} 🧶`,
      }),
      ...shelf(Shelf.Gear, "Bait & gear"),
      ...shelf(Shelf.Christmas, "Christmas specials"),
    ];
  }

  private wardrobe(model: ScreenModel, shopping: boolean): Node[] {
    const w = model.wardrobe;
    const items = WARDROBE.filter(
      (item) => shopping || w.owned.includes(item.id),
    );
    if (items.length === 0) {
      return [];
    }
    return [
      heading(
        shopping
          ? `Wardrobe · your yarn ${String(w.wallet)} 🧶`
          : "Your outfit",
      ),
      Dom.element(
        "div",
        { className: "wardrobe" },
        items.map((item) => {
          const owned = w.owned.includes(item.id);
          const worn = SLOTS.some((slot) => w.outfit[slot] === item.id);
          if (owned) {
            return button(
              `${item.icon} ${worn ? "✓ " : ""}${item.name}`,
              `wear${worn ? " on" : ""}`,
              () => {
                this.actions.wardrobeWear(item.id);
              },
            );
          }
          return button(
            `${item.icon} ${item.name} · ${String(wear(item.id).price)} 🧶`,
            "wear",
            () => {
              this.actions.wardrobeBuy(item.id);
            },
            w.wallet < item.price,
          );
        }),
      ),
    ];
  }

  private results(model: ScreenModel, snapshot: Snapshot): Node[] {
    const sorted = [...snapshot.piers].sort((a, b) => b.score - a.score);
    const [first, second] = sorted;
    let title = "Practice done!";
    if (first !== undefined && second !== undefined) {
      title =
        first.score === second.score
          ? "A tie!"
          : `${TEAM_NAMES[first.team]} wins!`;
    }
    return [
      Dom.element("h2", { className: "logo", text: title }),
      this.scoreline(snapshot),
      Dom.element("p", {
        className: "hint",
        text: "Every cat earned their team's catch as personal yarn for the wardrobe.",
      }),
      ...this.wardrobe(model, true),
      model.isHost
        ? button("Rematch", "big", () => {
            this.actions.start();
          })
        : Dom.element("p", {
            className: "wait",
            text: "Waiting for the host…",
          }),
      model.isHost
        ? button("Change teams", "ghost", () => {
            this.actions.toSetup();
          })
        : null,
      button("Leave", "ghost", () => {
        this.actions.leave();
      }),
    ].filter((node) => node !== null);
  }
}
