import type { Bot } from "#/src/game/bot.ts";

export interface Screens {
  readonly stage: HTMLElement;
  readonly showMenu: () => void;
  readonly showOpeningRoom: () => void;
  readonly showRoomOpen: (roomCode: string, inviteLink: string) => void;
  readonly showJoining: (roomCode: string) => void;
  readonly showPlaying: (opponentLabel: string) => void;
  readonly showResult: (result: Screens.Result | null) => void;
  readonly setOpponentLabel: (label: string) => void;
  readonly toast: (message: string) => void;
}

export declare namespace Screens {
  interface Actions {
    readonly playBot: (difficulty: Bot.Difficulty) => void;
    readonly host: () => void;
    readonly join: (typedCode: string) => void;
    readonly leave: () => void;
    readonly rematch: () => void;
    readonly toggleSound: () => boolean;
  }

  type RematchStatus = "none" | "waiting" | "challenged";

  interface Result {
    readonly won: boolean;
    readonly localScore: number;
    readonly opponentScore: number;
    readonly rematch: RematchStatus;
  }
}

const TOAST_MS = 4000;

const COPIED_FEEDBACK_MS = 1500;

const DIFFICULTIES: readonly Bot.Difficulty[] = ["easy", "medium", "hard"];

const REMATCH_TEXT: Readonly<Record<Screens.RematchStatus, string>> = {
  none: "",
  waiting: "Waiting for your opponent…",
  challenged: "Your opponent wants a rematch!",
};

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`Missing element #${id}`);
  }
  return element;
}

function selectedDifficulty(): Bot.Difficulty {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="difficulty"]:checked',
  );
  return DIFFICULTIES.find((level) => level === checked?.value) ?? "medium";
}

function create(actions: Screens.Actions): Screens {
  const ui = {
    stage: byId("stage", HTMLDivElement),
    sound: byId("sound", HTMLButtonElement),
    menu: byId("menu", HTMLElement),
    playBot: byId("play-bot", HTMLButtonElement),
    host: byId("host", HTMLButtonElement),
    joinForm: byId("join-form", HTMLFormElement),
    joinCode: byId("join-code", HTMLInputElement),
    lobby: byId("lobby", HTMLElement),
    lobbyTitle: byId("lobby-title", HTMLHeadingElement),
    lobbyCode: byId("lobby-code", HTMLParagraphElement),
    lobbyStatus: byId("lobby-status", HTMLSpanElement),
    copyLink: byId("copy-link", HTMLButtonElement),
    cancel: byId("cancel", HTMLButtonElement),
    hud: byId("hud", HTMLDivElement),
    leave: byId("leave", HTMLButtonElement),
    opponent: byId("opponent", HTMLSpanElement),
    result: byId("result", HTMLElement),
    resultTitle: byId("result-title", HTMLParagraphElement),
    resultScore: byId("result-score", HTMLParagraphElement),
    rematchStatus: byId("rematch-status", HTMLParagraphElement),
    rematch: byId("rematch", HTMLButtonElement),
    toMenu: byId("to-menu", HTMLButtonElement),
    toast: byId("toast", HTMLDivElement),
  };
  let inviteLink = "";
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function showOnly(screen: HTMLElement | null, withHud: boolean): void {
    for (const element of [ui.menu, ui.lobby, ui.result]) {
      element.hidden = element !== screen;
    }
    ui.hud.hidden = !withHud;
  }

  function showLobby(title: string, roomCode: string, status: string): void {
    ui.lobbyTitle.textContent = title;
    ui.lobbyCode.textContent = roomCode;
    ui.lobbyStatus.textContent = status;
    ui.copyLink.hidden = true;
    showOnly(ui.lobby, false);
  }

  ui.sound.addEventListener("click", () => {
    const enabled = actions.toggleSound();
    ui.sound.setAttribute("aria-pressed", String(enabled));
    ui.sound.textContent = enabled ? "🔊 Sound on" : "🔇 Sound off";
  });
  ui.playBot.addEventListener("click", () => {
    actions.playBot(selectedDifficulty());
  });
  ui.host.addEventListener("click", actions.host);
  ui.joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    actions.join(ui.joinCode.value);
  });
  ui.copyLink.addEventListener("click", () => {
    void navigator.clipboard.writeText(inviteLink).then(() => {
      ui.copyLink.textContent = "Copied!";
      setTimeout(() => {
        ui.copyLink.textContent = "Copy Invite Link";
      }, COPIED_FEEDBACK_MS);
    });
  });
  for (const button of [ui.cancel, ui.leave, ui.toMenu]) {
    button.addEventListener("click", actions.leave);
  }
  ui.rematch.addEventListener("click", actions.rematch);

  return {
    stage: ui.stage,
    showMenu() {
      showOnly(ui.menu, false);
    },
    showOpeningRoom() {
      showLobby("Your room code", "·····", "Opening room…");
    },
    showRoomOpen(roomCode, link) {
      inviteLink = link;
      showLobby("Your room code", roomCode, "Waiting for an opponent…");
      ui.copyLink.hidden = false;
    },
    showJoining(roomCode) {
      showLobby("Joining room", roomCode, "Connecting…");
    },
    showPlaying(opponentLabel) {
      ui.opponent.textContent = opponentLabel;
      showOnly(null, true);
    },
    showResult(result) {
      if ((result === null) !== ui.result.hidden) {
        showOnly(result === null ? null : ui.result, result === null);
      }
      if (result === null) {
        return;
      }
      ui.resultTitle.textContent = result.won ? "YOU WIN" : "YOU LOSE";
      ui.resultTitle.className = `result-title ${result.won ? "win" : "lose"}`;
      ui.resultScore.textContent = `${String(result.localScore)} : ${String(result.opponentScore)}`;
      ui.rematch.disabled = result.rematch === "waiting";
      ui.rematchStatus.hidden = result.rematch === "none";
      ui.rematchStatus.textContent = REMATCH_TEXT[result.rematch];
    },
    setOpponentLabel(label) {
      ui.opponent.textContent = label;
    },
    toast(message) {
      ui.toast.textContent = message;
      ui.toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        ui.toast.hidden = true;
      }, TOAST_MS);
    },
  };
}

export const Screens = { create } as const;
