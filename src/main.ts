import * as Bot from "#/src/game/bot.ts";
import * as Session from "#/src/game/session.ts";
import * as Simulation from "#/src/game/simulation.ts";
import * as PeerLink from "#/src/net/peer-link.ts";
import * as RoomCode from "#/src/net/room-code.ts";
import * as Audio from "#/src/view/audio.ts";
import * as Input from "#/src/view/input.ts";
import * as Renderer from "#/src/view/renderer.ts";
import * as Screens from "#/src/view/screens.ts";

interface ActiveSession {
  readonly session: Session.Session;
  readonly opponentLabel: string;
  readonly autopilot: Bot.Bot | null;
}

const MAX_FRAME_SECONDS = 0.05;

const MS_PER_SECOND = 1000;

const ROOM_ATTEMPTS = 3;

const LATENCY_REFRESH_SECONDS = 0.5;

const audio = Audio.create();

const screens = Screens.create({
  playBot(difficulty) {
    startBotMatch(difficulty);
  },
  host() {
    void host();
  },
  join(typedCode) {
    const roomCode = RoomCode.parse(typedCode);
    if (roomCode === null) {
      screens.toast("Enter the 5-character room code.");
      return;
    }
    void join(roomCode);
  },
  leave() {
    backToMenu();
  },
  rematch() {
    active.session.requestRematch();
  },
  toggleSound: () => audio.toggle(),
});

const renderer = Renderer.create(screens.stage);
const input = Input.create(screens.stage);

let active = createDemoSession();
let state: Simulation.MatchState = active.session.update(
  0,
  Simulation.centerX(),
).state;
let connectAttempt = 0;
let closeRoom: (() => void) | null = null;
let untilLatencyRefresh = 0;

function createDemoSession(): ActiveSession {
  return {
    session: Session.againstBot("hard"),
    opponentLabel: "",
    autopilot: Bot.create("medium", "south"),
  };
}

function start(next: ActiveSession): void {
  active.session.close();
  active = next;
  renderer.reset();
  if (next.autopilot === null) {
    screens.showPlaying(next.opponentLabel);
  } else {
    screens.showMenu();
  }
}

function startBotMatch(difficulty: Bot.Difficulty): void {
  start({
    session: Session.againstBot(difficulty),
    opponentLabel: `vs Bot · ${difficulty}`,
    autopilot: null,
  });
}

function cancelConnecting(): void {
  connectAttempt++;
  closeRoom?.();
  closeRoom = null;
}

function backToMenu(): void {
  cancelConnecting();
  history.replaceState(null, "", location.pathname + location.search);
  start(createDemoSession());
}

function startOnline(session: Session.Session, link: PeerLink.PeerLink): void {
  closeRoom = null;
  link.onClose(() => {
    if (active.session === session) {
      backToMenu();
      screens.toast("Your opponent left the game.");
    }
  });
  start({ session, opponentLabel: "vs Friend", autopilot: null });
}

function messageFor(error: unknown): string {
  if (!(error instanceof PeerLink.NetworkError)) {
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

function failConnecting(attempt: number, error: unknown): void {
  if (attempt === connectAttempt) {
    backToMenu();
    screens.toast(messageFor(error));
  }
}

async function openAnyRoom(attempt = 1): Promise<{
  readonly roomCode: string;
  readonly room: PeerLink.Room;
}> {
  const roomCode = RoomCode.create();
  try {
    return { roomCode, room: await PeerLink.openRoom(roomCode) };
  } catch (error) {
    if (
      error instanceof PeerLink.NetworkError &&
      error.kind === "room-taken" &&
      attempt < ROOM_ATTEMPTS
    ) {
      return openAnyRoom(attempt + 1);
    }
    throw error;
  }
}

async function host(): Promise<void> {
  const attempt = ++connectAttempt;
  screens.showOpeningRoom();
  try {
    const { roomCode, room } = await openAnyRoom();
    if (attempt !== connectAttempt) {
      room.close();
      return;
    }
    closeRoom = room.close;
    screens.showRoomOpen(
      roomCode,
      `${location.origin}${location.pathname}#${roomCode}`,
    );
    const link = await room.guest;
    if (attempt === connectAttempt) {
      startOnline(Session.asHost(link), link);
    }
  } catch (error) {
    failConnecting(attempt, error);
  }
}

async function join(roomCode: string): Promise<void> {
  const attempt = ++connectAttempt;
  screens.showJoining(roomCode);
  try {
    const link = await PeerLink.joinRoom(roomCode);
    if (attempt !== connectAttempt) {
      link.close();
      return;
    }
    startOnline(Session.asGuest(link), link);
  } catch (error) {
    failConnecting(attempt, error);
  }
}

function targetX(current: Simulation.MatchState, dt: number): number {
  const { session, autopilot } = active;
  if (autopilot !== null) {
    return autopilot.move(current, dt);
  }
  const side = session.localSide;
  const pointerX = input.pointerX();
  if (pointerX !== null) {
    return renderer.fieldXAt(pointerX, side);
  }
  const direction = side === "north" ? -input.direction() : input.direction();
  return current.paddles[side] + direction * Simulation.FIELD.width;
}

function resultOf(frame: Session.Frame): Screens.Result | null {
  if (frame.state.phase !== "over") {
    return null;
  }
  const local = active.session.localSide;
  const opponent = Simulation.opponentOf(local);
  let rematch: Screens.RematchStatus = "none";
  if (frame.rematchVotes.includes(local)) {
    rematch = "waiting";
  } else if (frame.rematchVotes.includes(opponent)) {
    rematch = "challenged";
  }
  return {
    won: frame.state.winner === local,
    localScore: frame.state.score[local],
    opponentScore: frame.state.score[opponent],
    rematch,
  };
}

function updateLatency(dt: number): void {
  untilLatencyRefresh -= dt;
  if (untilLatencyRefresh > 0) {
    return;
  }
  untilLatencyRefresh = LATENCY_REFRESH_SECONDS;
  const latency = active.session.latency();
  screens.setOpponentLabel(
    latency === null
      ? active.opponentLabel
      : `${active.opponentLabel} · ${String(Math.round(latency))} ms`,
  );
}

let lastTime = performance.now();

function loop(now: number): void {
  const dt = Math.min((now - lastTime) / MS_PER_SECOND, MAX_FRAME_SECONDS);
  lastTime = now;
  const frame = active.session.update(dt, targetX(state, dt));
  state = frame.state;
  renderer.draw(state, frame.events, active.session.localSide, dt);
  if (active.autopilot === null) {
    audio.play(frame.events, active.session.localSide);
    screens.showResult(resultOf(frame));
    updateLatency(dt);
  } else if (state.phase === "over") {
    active.session.requestRematch();
  }
  requestAnimationFrame(loop);
}

const invitedRoomCode = RoomCode.parse(location.hash);
if (invitedRoomCode === null) {
  screens.showMenu();
} else {
  void join(invitedRoomCode);
}
requestAnimationFrame(loop);
