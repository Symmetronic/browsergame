import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import * as Palette from "#/src/games/fuse-blobs/view/palette.ts";
import * as Dom from "#/src/kit/dom.ts";

export interface SetupOptions {
  readonly setup: Setup.State;
  readonly me: number | null;
  readonly controls: Session.HostControls | null;
  readonly onLobby: (() => void) | null;
  readonly onLeave: () => void;
  readonly onTap: () => void;
}

export interface MatchOverOptions {
  readonly winner: Setup.Participant | null;
  readonly isMe: boolean;
  readonly controls: Session.HostControls | null;
  readonly onLobby: (() => void) | null;
  readonly onLeave: () => void;
}

const ARENA_NAMES: Readonly<Record<Arena.Id, string>> = {
  [Arena.Id.Classic]: "Classic",
  [Arena.Id.Ice]: "Ice Rink",
  [Arena.Id.Portals]: "Portals",
};

const ARENA_HINTS: Readonly<Record<Arena.Id, string>> = {
  [Arena.Id.Classic]: "Crates and corners",
  [Arena.Id.Ice]: "Slippery floors",
  [Arena.Id.Portals]: "Warp across the map",
};

const DIFFICULTY_NAMES: Readonly<Record<Bot.Difficulty, string>> = {
  [Bot.Difficulty.Easy]: "Easy",
  [Bot.Difficulty.Normal]: "Normal",
  [Bot.Difficulty.Hard]: "Hard",
};

export function setup(options: SetupOptions): HTMLElement {
  const { setup: state, controls } = options;
  const back =
    options.onLobby === null
      ? button("← Leave", "ghost", options.onLeave)
      : button("← Lobby", "ghost", options.onLobby);
  const players = Dom.element(
    "ul",
    { className: "players" },
    state.participants.map((participant) => playerRow(participant, options)),
  );
  const addBot =
    controls !== null && !Setup.isFull(state)
      ? button("+ Add bot", "ghost add-bot", () => {
          options.onTap();
          controls.addBot(Bot.Difficulty.Normal);
        })
      : null;
  const footer =
    controls === null
      ? Dom.element("p", {
          className: "waiting",
          text: "Waiting for the host to start…",
        })
      : startButton(state, controls);
  return Dom.element("div", { className: "screen lobby" }, [
    Dom.element("div", { className: "lobby-head" }, [
      back,
      Dom.element("h2", { className: "lobby-title", text: "Fuse Blobs" }),
    ]),
    Dom.element("div", { className: "lobby-body" }, [
      Dom.element("section", { className: "lobby-column" }, [
        Dom.element("h3", {
          text: `Blobs ${String(state.participants.length)}/${String(Arena.MAX_PLAYERS)}`,
        }),
        players,
        addBot,
      ]),
      Dom.element("section", { className: "lobby-column" }, [
        Dom.element("h3", { text: "Arena" }),
        arenaPicker(state.arena, controls, options.onTap),
      ]),
    ]),
    Dom.element("div", { className: "lobby-foot" }, [
      footer,
      Dom.element("p", {
        className: "how-to",
        text: "Move: drag left · WASD · arrows\nBomb: tap right · Space",
      }),
    ]),
  ]);
}

export function matchOver(options: MatchOverOptions): HTMLElement {
  const { winner, controls } = options;
  let title = "Nobody wins?!";
  if (winner !== null) {
    title = options.isMe ? "You win the match!" : `${winner.name} wins!`;
  }
  const actions =
    controls === null
      ? [
          Dom.element("p", {
            className: "waiting",
            text: "Waiting for the host…",
          }),
          button("Leave", "ghost", options.onLeave),
        ]
      : [
          button("Rematch", "primary", controls.start),
          button("Setup", "secondary", controls.backToSetup),
          options.onLobby === null
            ? button("Leave", "ghost", options.onLeave)
            : button("Lobby", "ghost", options.onLobby),
        ];
  return Dom.element("div", { className: "overlay match-over" }, [
    Dom.element("div", { className: "card" }, [
      Dom.element("div", {
        className: "trophy-blob",
        style: {
          "--blob": Palette.playerColor(winner?.slot ?? 0),
        },
      }),
      Dom.element("h2", { text: title }),
      Dom.element("div", { className: "actions" }, actions),
    ]),
  ]);
}

function button(
  text: string,
  kind: string,
  onClick: () => void,
): HTMLButtonElement {
  return Dom.element("button", {
    className: `button ${kind}`,
    text,
    attributes: { type: "button" },
    on: { click: onClick },
  });
}

function playerRow(
  participant: Setup.Participant,
  options: SetupOptions,
): HTMLElement {
  const { controls } = options;
  const isBot = participant.kind === Setup.Kind.Bot;
  const tags = [participant.slot === options.me ? "you" : null].filter(
    (tag) => tag !== null,
  );
  const difficulty =
    isBot && controls !== null
      ? segmented(
          Bot.DIFFICULTIES.map((level) => ({
            label: DIFFICULTY_NAMES[level],
            picked: level === participant.difficulty,
            pick: () => {
              options.onTap();
              controls.setDifficulty(participant.slot, level);
            },
          })),
        )
      : null;
  const botLabel =
    isBot && controls === null
      ? Dom.element("span", {
          className: "tag",
          text: DIFFICULTY_NAMES[participant.difficulty],
        })
      : null;
  const removable = controls !== null && isBot;
  return Dom.element(
    "li",
    {
      className: "player",
      style: { "--blob": Palette.playerColor(participant.slot) },
    },
    [
      Dom.element("span", { className: isBot ? "chip-dot bot" : "chip-dot" }),
      Dom.element("span", { className: "player-name", text: participant.name }),
      ...tags.map((tag) =>
        Dom.element("span", { className: "tag", text: tag }),
      ),
      Dom.element("span", { className: "spacer" }),
      difficulty,
      botLabel,
      removable
        ? Dom.element("button", {
            className: "icon-button small",
            text: "✕",
            attributes: {
              type: "button",
              "aria-label": `Remove ${participant.name}`,
            },
            on: {
              click: () => {
                options.onTap();
                controls.removeBot(participant.slot);
              },
            },
          })
        : null,
    ],
  );
}

interface Segment {
  readonly label: string;
  readonly picked: boolean;
  readonly pick: () => void;
}

function segmented(segments: readonly Segment[]): HTMLElement {
  return Dom.element(
    "div",
    { className: "segmented" },
    segments.map((segment) =>
      Dom.element("button", {
        className: segment.picked ? "segment picked" : "segment",
        text: segment.label,
        attributes: { type: "button" },
        on: { click: segment.pick },
      }),
    ),
  );
}

function arenaPicker(
  picked: Arena.Id | null,
  controls: Session.HostControls | null,
  onTap: () => void,
): HTMLElement {
  const choices: readonly (Arena.Id | null)[] = [...Arena.IDS, null];
  return Dom.element(
    "div",
    { className: "arenas" },
    choices.map((choice) => {
      const name = choice === null ? "Random" : ARENA_NAMES[choice];
      const hint = choice === null ? "Surprise me" : ARENA_HINTS[choice];
      return Dom.element(
        "button",
        {
          className: choice === picked ? "arena picked" : "arena",
          attributes: {
            type: "button",
            "data-arena": choice ?? "random",
            ...(controls === null ? { disabled: "" } : {}),
          },
          on: {
            click: () => {
              onTap();
              controls?.setArena(choice);
            },
          },
        },
        [
          Dom.element("span", { className: "arena-art" }),
          Dom.element("span", { className: "arena-name", text: name }),
          Dom.element("span", { className: "arena-hint", text: hint }),
        ],
      );
    }),
  );
}

function startButton(
  state: Setup.State,
  controls: Session.HostControls,
): HTMLElement {
  const ready = Setup.canStart(state);
  const start = button(
    ready ? "Start match" : `Need ${String(Setup.MIN_PLAYERS)} blobs`,
    "primary big",
    controls.start,
  );
  start.disabled = !ready;
  return start;
}
