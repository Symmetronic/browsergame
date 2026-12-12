import { createBot, type Bot, type Difficulty } from "#/src/game/bot.ts";
import {
  createBotSession,
  createGuestSession,
  createHostSession,
  type Frame,
  type Session,
} from "#/src/game/session.ts";
import {
  centerX,
  FIELD,
  opponentOf,
  type GameState,
} from "#/src/game/simulation.ts";
import {
  joinRoom,
  NetworkError,
  openRoom,
  type PeerLink,
  type Room,
} from "#/src/net/peer-link.ts";
import { createRoomCode, parseRoomCode } from "#/src/net/room-code.ts";
import { createAudio } from "#/src/view/audio.ts";
import { createInput } from "#/src/view/input.ts";
import { createRenderer } from "#/src/view/renderer.ts";

interface Match {
  readonly session: Session;
  readonly opponentName: string;
  readonly autopilot: Bot | null;
}

const MAX_FRAME_SECONDS = 0.05;

const MS_PER_SECOND = 1000;

const TOAST_MS = 4000;

const COPIED_FEEDBACK_MS = 1500;

const ROOM_ATTEMPTS = 3;

const LATENCY_REFRESH_SECONDS = 0.5;

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`Missing element #${id}`);
  }
  return element;
}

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

const renderer = createRenderer(ui.stage);
const input = createInput(ui.stage);
const audio = createAudio();

let match = createDemoMatch();
let state: GameState = match.session.update(0, centerX()).state;
let pendingConnection = 0;
let closeRoom: (() => void) | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let untilLatencyRefresh = 0;

function createDemoMatch(): Match {
  return {
    session: createBotSession("hard"),
    opponentName: "",
    autopilot: createBot("medium", "south"),
  };
}

function selectedDifficulty(): Difficulty {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="difficulty"]:checked',
  );
  return DIFFICULTIES.find((level) => level === checked?.value) ?? "medium";
}

function showOnly(screen: HTMLElement | null): void {
  for (const element of [ui.menu, ui.lobby, ui.result]) {
    element.hidden = element !== screen;
  }
  ui.hud.hidden = screen !== null || match.autopilot !== null;
}

function showToast(message: string): void {
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toast.hidden = true;
  }, TOAST_MS);
}

function startMatch(next: Match): void {
  match.session.close();
  match = next;
  renderer.reset();
  ui.opponent.textContent = next.opponentName;
  showOnly(next.autopilot === null ? null : ui.menu);
}

function cancelConnection(): void {
  pendingConnection++;
  closeRoom?.();
  closeRoom = null;
}

function backToMenu(): void {
  cancelConnection();
  history.replaceState(null, "", location.pathname + location.search);
  startMatch(createDemoMatch());
}

function startOnlineMatch(session: Session, link: PeerLink): void {
  closeRoom = null;
  link.onClose(() => {
    if (match.session === session) {
      backToMenu();
      showToast("Your opponent left the game.");
    }
  });
  startMatch({ session, opponentName: "vs Friend", autopilot: null });
}

function describe(error: unknown): string {
  if (!(error instanceof NetworkError)) {
    return "Something went wrong. Please try again.";
  }
  switch (error.kind) {
    case "room-not-found": {
      return "No game found with this code.";
    }
    case "room-taken":
    case "unreachable": {
      return "Could not reach the matchmaking server.";
    }
  }
}

function showLobby(title: string, code: string, status: string): void {
  ui.lobbyTitle.textContent = title;
  ui.lobbyCode.textContent = code;
  ui.lobbyStatus.textContent = status;
  showOnly(ui.lobby);
}

async function openAnyRoom(attempt = 1): Promise<{
  readonly code: string;
  readonly room: Room;
}> {
  const code = createRoomCode();
  try {
    return { code, room: await openRoom(code) };
  } catch (error) {
    if (
      error instanceof NetworkError &&
      error.kind === "room-taken" &&
      attempt < ROOM_ATTEMPTS
    ) {
      return openAnyRoom(attempt + 1);
    }
    throw error;
  }
}

async function host(): Promise<void> {
  const connection = ++pendingConnection;
  ui.copyLink.hidden = true;
  showLobby("Your room code", "·····", "Opening room…");
  try {
    const { code, room } = await openAnyRoom();
    if (connection !== pendingConnection) {
      room.close();
      return;
    }
    closeRoom = room.close;
    ui.lobbyCode.textContent = code;
    ui.lobbyStatus.textContent = "Waiting for an opponent…";
    ui.copyLink.hidden = false;
    ui.copyLink.dataset["link"] =
      `${location.origin}${location.pathname}#${code}`;
    const link = await room.guest;
    if (connection === pendingConnection) {
      startOnlineMatch(createHostSession(link), link);
    }
  } catch (error) {
    if (connection === pendingConnection) {
      backToMenu();
      showToast(describe(error));
    }
  }
}

async function join(code: string): Promise<void> {
  const connection = ++pendingConnection;
  ui.copyLink.hidden = true;
  showLobby("Joining room", code, "Connecting…");
  try {
    const link = await joinRoom(code);
    if (connection !== pendingConnection) {
      link.close();
      return;
    }
    startOnlineMatch(createGuestSession(link), link);
  } catch (error) {
    if (connection === pendingConnection) {
      backToMenu();
      showToast(describe(error));
    }
  }
}

function targetX(current: GameState, dt: number): number {
  const { session, autopilot } = match;
  if (autopilot !== null) {
    return autopilot.move(current, dt);
  }
  const side = session.localSide;
  const pointerX = input.pointerX();
  if (pointerX !== null) {
    return renderer.fieldXAt(pointerX, side);
  }
  const direction = side === "north" ? -input.direction() : input.direction();
  return current.paddles[side] + direction * FIELD.width;
}

function updateResult(frame: Frame): void {
  if (match.autopilot !== null || !ui.lobby.hidden) {
    return;
  }
  const { state: current, rematchVotes } = frame;
  const isOver = current.phase === "over";
  if (isOver === ui.result.hidden) {
    showOnly(isOver ? ui.result : null);
  }
  if (!isOver) {
    return;
  }
  const local = match.session.localSide;
  const won = current.winner === local;
  ui.resultTitle.textContent = won ? "YOU WIN" : "YOU LOSE";
  ui.resultTitle.className = `result-title ${won ? "win" : "lose"}`;
  ui.resultScore.textContent = `${String(current.score[local])} : ${String(current.score[opponentOf(local)])}`;
  const waiting = rematchVotes.includes(local);
  const challenged = rematchVotes.includes(opponentOf(local));
  ui.rematch.disabled = waiting;
  ui.rematchStatus.hidden = !waiting && !challenged;
  ui.rematchStatus.textContent = waiting
    ? "Waiting for your opponent…"
    : "Your opponent wants a rematch!";
}

function updateLatency(dt: number): void {
  untilLatencyRefresh -= dt;
  if (untilLatencyRefresh > 0) {
    return;
  }
  untilLatencyRefresh = LATENCY_REFRESH_SECONDS;
  const latency = match.session.latency();
  ui.opponent.textContent =
    latency === null
      ? match.opponentName
      : `${match.opponentName} · ${String(Math.round(latency))} ms`;
}

let lastTime = performance.now();

function loop(now: number): void {
  const dt = Math.min((now - lastTime) / MS_PER_SECOND, MAX_FRAME_SECONDS);
  lastTime = now;
  const frame = match.session.update(dt, targetX(state, dt));
  state = frame.state;
  renderer.draw(state, frame.events, match.session.localSide, dt);
  if (match.autopilot === null) {
    audio.play(frame.events, match.session.localSide);
    updateResult(frame);
    updateLatency(dt);
  } else if (state.phase === "over") {
    match.session.requestRematch();
  }
  requestAnimationFrame(loop);
}

ui.sound.addEventListener("click", () => {
  const enabled = audio.toggle();
  ui.sound.setAttribute("aria-pressed", String(enabled));
  ui.sound.textContent = enabled ? "🔊 Sound on" : "🔇 Sound off";
});

ui.playBot.addEventListener("click", () => {
  const difficulty = selectedDifficulty();
  startMatch({
    session: createBotSession(difficulty),
    opponentName: `vs Bot · ${difficulty}`,
    autopilot: null,
  });
});

ui.host.addEventListener("click", () => {
  void host();
});

ui.joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = parseRoomCode(ui.joinCode.value);
  if (code === null) {
    showToast("Enter the 5-character room code.");
    return;
  }
  void join(code);
});

ui.copyLink.addEventListener("click", () => {
  const link = ui.copyLink.dataset["link"] ?? "";
  void navigator.clipboard.writeText(link).then(() => {
    ui.copyLink.textContent = "Copied!";
    setTimeout(() => {
      ui.copyLink.textContent = "Copy Invite Link";
    }, COPIED_FEEDBACK_MS);
  });
});

ui.cancel.addEventListener("click", backToMenu);
ui.leave.addEventListener("click", backToMenu);
ui.toMenu.addEventListener("click", backToMenu);
ui.rematch.addEventListener("click", () => {
  match.session.requestRematch();
});

const invitedCode = parseRoomCode(location.hash);
if (invitedCode === null) {
  showOnly(ui.menu);
} else {
  void join(invitedCode);
}
requestAnimationFrame(loop);
