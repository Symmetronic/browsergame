import * as Dom from "#/src/kit/dom.ts";
import * as Game from "#/src/kit/game.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import * as RoomCode from "#/src/platform/room-code.ts";
import type * as Session from "#/src/platform/session.ts";

export interface MenuOptions {
  readonly name: string;
  readonly roomCode: string | null;
  readonly notice: Notice | null;
  readonly onName: (name: string) => void;
  readonly onPlay: () => void;
  readonly onJoin: (code: string) => void;
}

export interface Notice {
  readonly text: string;
  readonly detail: string | null;
}

export interface LobbyOptions {
  readonly lobby: Lobby.State;
  readonly quality: readonly Session.Quality[];
  readonly me: number | null;
  readonly roomCode: string | null;
  readonly games: readonly Game.Manifest[];
  readonly controls: Session.HostControls | null;
  readonly inviting: boolean;
  readonly onInvite: () => void;
  readonly onCopy: () => void;
  readonly onLeave: () => void;
}

const TOAST_MS = 2800;

const NO_GAME = "";

const GOOD_RTT_MS = 120;

const SLOW_RTT_MS = 300;

const MS_PER_SECOND = 1000;

export function menu(options: MenuOptions): HTMLElement {
  const nameInput = Dom.element("input", {
    className: "text-input",
    attributes: {
      value: options.name,
      maxlength: String(Lobby.NAME_LENGTH),
      "aria-label": "Your name",
      autocomplete: "off",
      spellcheck: "false",
    },
    on: {
      change: () => {
        const name = Lobby.cleanName(nameInput.value);
        nameInput.value = name;
        options.onName(name);
      },
    },
  });
  const codeInput = Dom.element("input", {
    className: "text-input code-input",
    attributes: {
      placeholder: "CODE",
      maxlength: String(RoomCode.LENGTH),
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
  return Dom.element("main", { className: "screen" }, [
    Dom.element("div", { className: "panel menu" }, [
      Dom.element("h1", { className: "logo", text: "Couch Arcade" }),
      Dom.element("p", {
        className: "muted",
        text: "Party games for 1 to 8 players, right in the browser.",
      }),
      Dom.element("label", { className: "field" }, [
        Dom.element("span", { className: "label", text: "Your name" }),
        nameInput,
      ]),
      button("Play", "primary", options.onPlay),
      Dom.element("div", { className: "divider", text: "or join friends" }),
      Dom.element("div", { className: "row" }, [
        codeInput,
        button("Join", "secondary", () => {
          options.onJoin(codeInput.value);
        }),
      ]),
      options.notice === null ? null : notice(options.notice),
    ]),
  ]);
}

function notice(content: Notice): HTMLElement {
  return Dom.element(
    "div",
    { className: "notice", attributes: { role: "alert" } },
    [
      Dom.element("p", { text: content.text }),
      content.detail === null
        ? null
        : Dom.element("p", {
            className: "notice-detail",
            text: content.detail,
          }),
    ],
  );
}

export function lobby(options: LobbyOptions): HTMLElement {
  const { lobby: state } = options;
  const players = Dom.element(
    "ul",
    { className: "players" },
    state.players.map((player) =>
      Dom.element("li", { className: "player" }, [
        Dom.element("span", { className: "player-name", text: player.name }),
        player.slot === options.me
          ? Dom.element("span", { className: "tag", text: "you" })
          : null,
        player.slot === Lobby.HOST_SLOT
          ? Dom.element("span", { className: "tag", text: "host" })
          : null,
        Lobby.plays(state, player.slot)
          ? Dom.element("span", { className: "tag busy", text: "playing" })
          : null,
        Dom.element("span", {
          className: "tag link",
          attributes: { "data-slot": String(player.slot) },
        }),
      ]),
    ),
  );
  const screen = Dom.element("main", { className: "screen" }, [
    Dom.element("div", { className: "panel lobby" }, [
      Dom.element("div", { className: "lobby-head" }, [
        button("← Leave", "ghost", options.onLeave),
        Dom.element("h2", { text: "Lobby" }),
      ]),
      invitation(options),
      Dom.element("section", { className: "section" }, [
        Dom.element("h3", {
          text: `Players ${String(state.players.length)}/${String(Game.MAX_PLAYERS)}`,
        }),
        players,
      ]),
      Dom.element("section", { className: "section" }, [
        Dom.element("h3", { text: "Game" }),
        gamePicker(options),
      ]),
      footer(options),
    ]),
  ]);
  showQuality(screen, state, options.quality);
  return screen;
}

export function showQuality(
  screen: HTMLElement | null,
  state: Lobby.State,
  quality: readonly Session.Quality[],
): void {
  for (const tag of screen?.querySelectorAll<HTMLElement>(".tag.link") ?? []) {
    const slot = Number(tag.dataset["slot"]);
    const entry = quality.find((candidate) => candidate.slot === slot);
    const rtt = entry?.rtt ?? null;
    if (Lobby.isAway(state, slot)) {
      tag.textContent = "reconnecting…";
      tag.className = "tag link bad";
    } else if (rtt === null) {
      tag.textContent = "";
      tag.className = "tag link";
    } else {
      tag.textContent = `${String(Math.round(rtt))} ms${entry?.relay === true ? " · relay" : ""}`;
      tag.className = `tag link ${rttClass(rtt)}`;
    }
  }
}

function rttClass(rtt: number): string {
  if (rtt <= GOOD_RTT_MS) {
    return "good";
  }
  return rtt <= SLOW_RTT_MS ? "slow" : "bad";
}

let bannerNode: HTMLElement | null = null;

export function banner(trouble: Session.Trouble | null): void {
  const text = trouble === null ? null : troubleText(trouble);
  if (text === null) {
    bannerNode?.remove();
    bannerNode = null;
    return;
  }
  bannerNode ??= Dom.element("div", {
    className: "arcade-banner",
    attributes: { role: "status" },
  });
  if (!bannerNode.isConnected) {
    document.body.append(bannerNode);
  }
  if (bannerNode.textContent !== text) {
    bannerNode.textContent = text;
  }
}

function troubleText(trouble: Session.Trouble): string {
  switch (trouble.kind) {
    case "quiet": {
      return "Connection hiccup…";
    }
    case "reconnecting": {
      return `Reconnecting… ${String(Math.ceil(trouble.left / MS_PER_SECOND))} s`;
    }
    case "waiting": {
      return `Waiting for ${trouble.names.join(", ")} to reconnect…`;
    }
  }
}

export function connecting(text: string, onCancel: () => void): HTMLElement {
  return Dom.element("main", { className: "screen" }, [
    Dom.element("div", { className: "panel connecting" }, [
      Dom.element("div", { className: "spinner" }),
      Dom.element("p", { text }),
      button("Cancel", "ghost", onCancel),
    ]),
  ]);
}

export function loading(name: string): HTMLElement {
  return Dom.element("div", { className: "screen" }, [
    Dom.element("div", { className: "panel connecting" }, [
      Dom.element("div", { className: "spinner" }),
      Dom.element("p", { text: `Loading ${name}…` }),
    ]),
  ]);
}

export function toast(text: string): void {
  const node = Dom.element("div", {
    className: "arcade-toast",
    text,
    attributes: { role: "status" },
  });
  document.body.append(node);
  setTimeout(() => {
    node.remove();
  }, TOAST_MS);
}

function invitation(options: LobbyOptions): HTMLElement {
  if (options.roomCode === null) {
    const invite = button(
      options.inviting ? "Opening a room…" : "Invite friends",
      "secondary",
      options.onInvite,
    );
    invite.disabled = options.inviting;
    return Dom.element("div", { className: "invite" }, [
      invite,
      Dom.element("p", {
        className: "muted",
        text: "You play offline until you invite someone.",
      }),
    ]);
  }
  return Dom.element("div", { className: "invite" }, [
    Dom.element("div", { className: "room-code" }, [
      Dom.element("span", { className: "label", text: "Room code" }),
      Dom.element("span", { className: "code", text: options.roomCode }),
    ]),
    button("Copy invite link", "secondary", options.onCopy),
  ]);
}

function gamePicker(options: LobbyOptions): HTMLElement {
  const { lobby: state, controls, games } = options;
  const selected = games.find((game) => game.id === state.game) ?? null;
  const description = Dom.element("p", {
    className: "muted",
    text: selected === null ? "No game picked yet." : selected.description,
  });
  if (controls === null || state.match !== null) {
    return Dom.element("div", { className: "game-picker" }, [
      Dom.element("p", {
        className: "game-name",
        text: selected?.name ?? "Waiting for the host to pick a game",
      }),
      description,
    ]);
  }
  const select = Dom.element(
    "select",
    {
      className: "select",
      attributes: { "aria-label": "Game" },
      on: {
        change: () => {
          controls.selectGame(select.value === NO_GAME ? null : select.value);
        },
      },
    },
    [
      Dom.element("option", {
        text: "Pick a game…",
        attributes: { value: NO_GAME },
      }),
      ...games.map((game) =>
        Dom.element("option", {
          text: `${game.name} (${playerRange(game)})`,
          attributes: { value: game.id },
        }),
      ),
    ],
  );
  select.value = selected?.id ?? NO_GAME;
  return Dom.element("div", { className: "game-picker" }, [
    select,
    description,
  ]);
}

function footer(options: LobbyOptions): HTMLElement {
  const { lobby: state, controls, games } = options;
  if (state.match !== null) {
    return Dom.element("p", {
      className: "waiting",
      text: "A game is running. You join the next one.",
    });
  }
  if (controls === null) {
    return Dom.element("p", {
      className: "waiting",
      text: "Waiting for the host to start…",
    });
  }
  const selected = games.find((game) => game.id === state.game) ?? null;
  const problem = startProblem(selected, state.players.length);
  const start = button(problem ?? "Start game", "primary big", controls.start);
  start.disabled = problem !== null;
  return start;
}

function startProblem(
  game: Game.Manifest | null,
  players: number,
): string | null {
  if (game === null) {
    return "Pick a game";
  }
  if (players < game.minPlayers) {
    return `Needs at least ${String(game.minPlayers)} players`;
  }
  if (players > game.maxPlayers) {
    return `Allows at most ${String(game.maxPlayers)} players`;
  }
  return null;
}

function playerRange(game: Game.Manifest): string {
  return game.minPlayers === game.maxPlayers
    ? `${String(game.minPlayers)} players`
    : `${String(game.minPlayers)}–${String(game.maxPlayers)} players`;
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
