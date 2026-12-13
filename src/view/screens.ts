import * as Arena from "#/src/game/arena.ts";
import * as Bot from "#/src/game/bot.ts";
import * as Lobby from "#/src/session/lobby.ts";
import type * as Session from "#/src/session/session.ts";
import * as Dom from "#/src/view/dom.ts";
import * as Palette from "#/src/view/palette.ts";
import type * as Settings from "#/src/view/settings.ts";

export interface MenuOptions {
  readonly settings: Settings.Settings;
  readonly roomCode: string | null;
  readonly onChange: (settings: Settings.Settings) => void;
  readonly onLocal: () => void;
  readonly onHost: () => void;
  readonly onJoin: (code: string) => void;
  readonly onTap: () => void;
}

export interface LobbyOptions {
  readonly lobby: Lobby.State;
  readonly me: number | null;
  readonly roomCode: string | null;
  readonly controls: Session.HostControls | null;
  readonly online: boolean;
  readonly onCopy: () => void;
  readonly onLeave: () => void;
  readonly onTap: () => void;
}

export interface MatchOverOptions {
  readonly winner: Lobby.Participant | null;
  readonly isMe: boolean;
  readonly controls: Session.HostControls | null;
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

const TOAST_MS = 2800;

export function menu(options: MenuOptions): HTMLElement {
  let settings = options.settings;
  const change = (next: Settings.Settings): void => {
    settings = next;
    options.onChange(next);
  };
  const preview = Dom.element("div", {
    className: "menu-blob",
    style: { "--blob": Palette.playerColor(settings.color) },
  });
  const nameInput = Dom.element("input", {
    className: "text-input",
    attributes: {
      value: settings.name,
      maxlength: String(Lobby.NAME_LENGTH),
      "aria-label": "Your name",
      autocomplete: "off",
      spellcheck: "false",
    },
    on: {
      change: () => {
        const name = Lobby.cleanName(nameInput.value);
        nameInput.value = name;
        change({ ...settings, name });
      },
    },
  });
  const swatches = Dom.element(
    "div",
    { className: "swatches", attributes: { role: "radiogroup" } },
    Palette.PLAYER_COLORS.map((color, index) => {
      const swatch = Dom.element("button", {
        className: index === settings.color ? "swatch picked" : "swatch",
        style: { "--blob": color },
        attributes: {
          type: "button",
          role: "radio",
          "aria-label": `Color ${String(index + 1)}`,
        },
        on: {
          click: () => {
            options.onTap();
            for (const other of swatches.children) {
              other.classList.toggle("picked", other === swatch);
            }
            preview.style.setProperty("--blob", color);
            change({ ...settings, color: index });
          },
        },
      });
      return swatch;
    }),
  );
  const codeInput = Dom.element("input", {
    className: "text-input code-input",
    attributes: {
      placeholder: "CODE",
      maxlength: "4",
      "aria-label": "Room code",
      autocomplete: "off",
      autocapitalize: "characters",
      spellcheck: "false",
      value: options.roomCode ?? "",
    },
    on: {
      input: () => {
        codeInput.value = codeInput.value.toUpperCase();
      },
      keydown: (event) => {
        if (event instanceof KeyboardEvent && event.key === "Enter") {
          options.onJoin(codeInput.value);
        }
      },
    },
  });
  return Dom.element("div", { className: "screen menu" }, [
    Dom.element("div", { className: "menu-title" }, [
      preview,
      Dom.element("h1", { className: "logo", text: "Fuse Blobs" }),
      Dom.element("p", {
        className: "tagline",
        text: "Drop bombs. Break crates. Be the last blob wobbling.",
      }),
    ]),
    Dom.element("div", { className: "menu-panel" }, [
      Dom.element("div", { className: "field" }, [nameInput, swatches]),
      button("Play with bots", "primary", options.onLocal),
      button("Host online game", "secondary", options.onHost),
      Dom.element("div", { className: "join-row" }, [
        codeInput,
        button("Join", "secondary", () => {
          options.onJoin(codeInput.value);
        }),
      ]),
      Dom.element("p", {
        className: "how-to",
        text: "Move: drag left · WASD · arrows\nBomb: tap right · Space",
      }),
    ]),
  ]);
}

export function lobby(options: LobbyOptions): HTMLElement {
  const { lobby: state, controls } = options;
  const header = options.online
    ? Dom.element("div", { className: "room-code" }, [
        Dom.element("span", { className: "room-label", text: "Room" }),
        Dom.element("span", {
          className: "room-value",
          text: options.roomCode ?? "",
        }),
        button("Copy invite link", "ghost", options.onCopy),
      ])
    : Dom.element("h2", { className: "lobby-title", text: "Practice match" });
  const players = Dom.element(
    "ul",
    { className: "players" },
    state.participants.map((participant) => playerRow(participant, options)),
  );
  const addBot =
    controls !== null && !Lobby.isFull(state)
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
      button("← Leave", "ghost", options.onLeave),
      header,
    ]),
    Dom.element("div", { className: "lobby-body" }, [
      Dom.element("section", { className: "lobby-column" }, [
        Dom.element("h3", {
          text: `Players ${String(state.participants.length)}/${String(Arena.MAX_PLAYERS)}`,
        }),
        players,
        addBot,
      ]),
      Dom.element("section", { className: "lobby-column" }, [
        Dom.element("h3", { text: "Arena" }),
        arenaPicker(state.arena, controls, options.onTap),
      ]),
    ]),
    Dom.element("div", { className: "lobby-foot" }, [footer]),
  ]);
}

export function connecting(text: string, onCancel: () => void): HTMLElement {
  return Dom.element("div", { className: "screen connecting" }, [
    Dom.element("div", { className: "spinner" }),
    Dom.element("p", { text }),
    button("Cancel", "ghost", onCancel),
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
          button("Lobby", "secondary", controls.backToLobby),
          button("Leave", "ghost", options.onLeave),
        ];
  return Dom.element("div", { className: "overlay match-over" }, [
    Dom.element("div", { className: "card" }, [
      Dom.element("div", {
        className: "trophy-blob",
        style: {
          "--blob": Palette.playerColor(winner?.color ?? 0),
        },
      }),
      Dom.element("h2", { text: title }),
      Dom.element("div", { className: "actions" }, actions),
    ]),
  ]);
}

export function toast(text: string): void {
  const node = Dom.element("div", {
    className: "toast",
    text,
    attributes: { role: "status" },
  });
  document.body.append(node);
  setTimeout(() => {
    node.remove();
  }, TOAST_MS);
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
  participant: Lobby.Participant,
  options: LobbyOptions,
): HTMLElement {
  const { controls } = options;
  const isBot = participant.kind === Lobby.Kind.Bot;
  const tags = [
    participant.slot === options.me ? "you" : null,
    participant.slot === 0 && options.online ? "host" : null,
  ].filter((tag) => tag !== null);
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
  const removable = controls !== null && participant.slot !== options.me;
  return Dom.element(
    "li",
    {
      className: "player",
      style: { "--blob": Palette.playerColor(participant.color) },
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
                controls.remove(participant.slot);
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
  state: Lobby.State,
  controls: Session.HostControls,
): HTMLElement {
  const ready = Lobby.canStart(state);
  const start = button(
    ready ? "Start match" : `Need ${String(Lobby.MIN_PLAYERS)} players`,
    "primary big",
    controls.start,
  );
  start.disabled = !ready;
  return start;
}
