import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";

export type Moment =
  | { readonly type: "round-started"; readonly roundNumber: number }
  | { readonly type: "countdown"; readonly count: number }
  | { readonly type: "go" }
  | {
      readonly type: "bomb-placed";
      readonly cell: number;
      readonly slot: number;
    }
  | {
      readonly type: "exploded";
      readonly blast: Round.Blast;
      readonly cells: readonly number[];
    }
  | { readonly type: "crate-broken"; readonly cell: number }
  | {
      readonly type: "collected";
      readonly cell: number;
      readonly slot: number;
      readonly tile: Arena.Tile;
    }
  | { readonly type: "power-up-appeared"; readonly cell: number }
  | {
      readonly type: "eliminated";
      readonly slot: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "sudden-death" }
  | { readonly type: "closed"; readonly cell: number }
  | { readonly type: "round-won"; readonly slot: number | null }
  | { readonly type: "match-won"; readonly slot: number };

const COUNTDOWN_STEP = Round.TICK_RATE;

const HALF = 0.5;

export function between(
  before: Session.View | null,
  after: Session.View,
): Moment[] {
  if (before?.roundNumber !== after.roundNumber) {
    return [
      { type: "round-started", roundNumber: after.roundNumber },
      ...phaseMoments(null, after),
    ];
  }
  return [
    ...phaseMoments(before, after),
    ...bombMoments(before.round, after.round),
    ...tileMoments(before.round, after.round),
    ...playerMoments(before.round, after.round),
  ];
}

function secondsLeft(view: Session.View): number {
  return Math.ceil((Match.COUNTDOWN_TICKS - view.phaseTick) / COUNTDOWN_STEP);
}

function phaseMoments(
  before: Session.View | null,
  after: Session.View,
): Moment[] {
  const moments: Moment[] = [];
  if (after.phase === Match.Phase.Countdown) {
    const count = secondsLeft(after);
    if (before === null || secondsLeft(before) !== count) {
      moments.push({ type: "countdown", count });
    }
  }
  if (
    before?.phase === Match.Phase.Countdown &&
    after.phase === Match.Phase.Playing
  ) {
    moments.push({ type: "go" });
  }
  if (
    before !== null &&
    !Round.suddenDeathStarted(before.round) &&
    Round.suddenDeathStarted(after.round)
  ) {
    moments.push({ type: "sudden-death" });
  }
  const ended =
    after.phase === Match.Phase.RoundOver ||
    after.phase === Match.Phase.MatchOver;
  if (ended && before !== null && before.phase !== after.phase) {
    moments.push({ type: "round-won", slot: after.roundWinner });
    if (after.phase === Match.Phase.MatchOver && after.roundWinner !== null) {
      moments.push({ type: "match-won", slot: after.roundWinner });
    }
  }
  return moments;
}

function bombMoments(before: Round.State, after: Round.State): Moment[] {
  const moments: Moment[] = [];
  const earlier = new Set(before.bombs.map((bomb) => bomb.cell));
  for (const bomb of after.bombs) {
    if (!earlier.has(bomb.cell)) {
      moments.push({ type: "bomb-placed", cell: bomb.cell, slot: bomb.slot });
    }
  }
  for (const blast of after.blasts) {
    const fresh = !before.blasts.some(
      (old) => old.cell === blast.cell && old.ttl >= blast.ttl,
    );
    if (fresh) {
      moments.push({
        type: "exploded",
        blast,
        cells: Round.blastCells(after.layout, blast),
      });
    }
  }
  return moments;
}

function tileMoments(before: Round.State, after: Round.State): Moment[] {
  const moments: Moment[] = [];
  after.tiles.forEach((tile, cell) => {
    const was = before.tiles[cell];
    if (was === tile || was === undefined) {
      return;
    }
    if (was === Arena.Tile.Crate) {
      moments.push({ type: "crate-broken", cell });
    }
    if (tile === Arena.Tile.Wall) {
      moments.push({ type: "closed", cell });
    }
    if (Arena.isPowerUp(tile)) {
      moments.push({ type: "power-up-appeared", cell });
    }
    if (Arena.isPowerUp(was) && tile === Arena.Tile.Floor) {
      const finder = nearest(after, cell);
      if (finder !== null) {
        moments.push({ type: "collected", cell, slot: finder, tile: was });
      }
    }
  });
  return moments;
}

function playerMoments(before: Round.State, after: Round.State): Moment[] {
  return after.players.flatMap((player) => {
    const was = before.players.find((entry) => entry.slot === player.slot);
    return was?.alive === true && !player.alive
      ? [{ type: "eliminated", slot: player.slot, x: was.x, y: was.y } as const]
      : [];
  });
}

function nearest(round: Round.State, cell: number): number | null {
  const x = Arena.columnOf(round.layout, cell) + HALF;
  const y = Arena.rowOf(round.layout, cell) + HALF;
  let best: number | null = null;
  let distance = Infinity;
  for (const player of round.players) {
    const away = Math.hypot(player.x - x, player.y - y);
    if (player.alive && away < distance) {
      best = player.slot;
      distance = away;
    }
  }
  return best;
}
