import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import { arenaFromArt } from "#/tests/specs/games/fuse-blobs/arena-art.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 42;

const NEARLY = 1e-9;

const SHORT_WALK = 10;

const LONG_WALK = 60;

const HALF = 0.5;

const FEW_TICKS = 2;

const SHORT_RANGE = 1;

const MEDIUM_RANGE = 2;

const LONG_RANGE = 3;

const LONG_FUSE = 50;

const ME = 0;

const YOU = 1;

function idle(): ReadonlyMap<number, Round.Input> {
  return new Map();
}

function holding(
  input: Partial<Round.Input>,
): () => ReadonlyMap<number, Round.Input> {
  return () => new Map([[ME, { ...Round.IDLE, ...input }]]);
}

const RIGHT = holding({ direction: Arena.Direction.Right });

const LEFT = holding({ direction: Arena.Direction.Left });

const UP = holding({ direction: Arena.Direction.Up });

const DOWN = holding({ direction: Arena.Direction.Down });

const BOMB = holding({ bomb: true });

function run(
  state: Round.State,
  ticks: number,
  inputs: () => ReadonlyMap<number, Round.Input> = idle,
): Round.State {
  let current = state;
  for (let tick = 0; tick < ticks; tick++) {
    current = Round.step(current, inputs());
  }
  return current;
}

function player(state: Round.State, slot = ME): Round.Player {
  const found = state.players.find((candidate) => candidate.slot === slot);
  assert.ok(found);
  return found;
}

function position(state: Round.State, slot = ME): { x: number; y: number } {
  const { x, y } = player(state, slot);
  return { x, y };
}

function cellOf(state: Round.State, slot = ME): number {
  return Round.cellUnder(state.layout, player(state, slot));
}

describe("round", () => {
  it("starts every player at the center of a spawn cell", () => {
    const art = arenaFromArt(["#####", "#x.y#", "#####"]);
    const layout = {
      ...art.layout,
      spawns: [art.mark("x"), art.mark("y")],
    };

    const state = Round.create(layout, [ME, YOU], SEED);

    assert.deepEqual(position(state, ME), art.center("x"));
    assert.deepEqual(position(state, YOU), art.center("y"));
  });

  it("moves a player along a free lane at their speed", () => {
    const { layout } = arenaFromArt(["#######", "#0....#", "#######"]);
    const state = Round.create(layout, [ME], SEED);

    const moved = run(state, 1, RIGHT);

    assert.equal(
      player(moved).x,
      player(state).x + Round.speedOf(player(state)),
    );
    assert.equal(player(moved).facing, Arena.Direction.Right);
  });

  it("stops a player at the center of the last free cell before a wall", () => {
    const art = arenaFromArt(["#####", "#0.x#", "#####"]);

    const moved = run(Round.create(art.layout, [ME], SEED), LONG_WALK, RIGHT);

    assert.deepEqual(position(moved), art.center("x"));
  });

  it("moves a player exactly one cell on a short tap", () => {
    const art = arenaFromArt(["######", "#0x..#", "######"]);

    const tapped = run(Round.create(art.layout, [ME], SEED), 1, RIGHT);
    const rested = run(tapped, SHORT_WALK);

    assert.deepEqual(position(rested), art.center("x"));
    assert.equal(player(rested).moving, null);
  });

  it("turns at the next opening while the player holds a blocked direction", () => {
    const art = arenaFromArt(["#######", "#0....#", "###x###", "#######"]);
    const started = run(Round.create(art.layout, [ME], SEED), 1, RIGHT);

    const turned = run(started, LONG_WALK, DOWN);

    assert.deepEqual(position(turned), art.center("x"));
  });

  it("turns a player back at once in the middle of a step", () => {
    const { layout } = arenaFromArt(["#######", "#.0...#", "#######"]);
    const stepping = run(Round.create(layout, [ME], SEED), FEW_TICKS, RIGHT);

    const turned = run(stepping, 1, LEFT);

    assert.ok(player(turned).x < player(stepping).x);
    assert.equal(player(turned).facing, Arena.Direction.Left);
  });

  it("only turns a standing player to face a blocked direction", () => {
    const { layout } = arenaFromArt(["#####", "#0..#", "#####"]);
    const state = Round.create(layout, [ME], SEED);

    const facing = run(state, SHORT_WALK, UP);

    assert.deepEqual(position(facing), position(state));
    assert.equal(player(facing).facing, Arena.Direction.Up);
  });

  it("lets a player walk off their bomb but not back onto it", () => {
    const art = arenaFromArt(["######", "#0x..#", "######"]);
    const bombed = run(Round.create(art.layout, [ME], SEED), 1, BOMB);

    const away = run(bombed, SHORT_WALK, RIGHT);
    const back = run(away, SHORT_WALK, LEFT);

    assert.ok(player(away).x > art.center("x").x);
    assert.deepEqual(position(back), art.center("x"));
  });

  it("limits active bombs to a player's capacity", () => {
    const { layout } = arenaFromArt(["######", "#0...#", "######"]);
    const walked = run(
      run(Round.create(layout, [ME], SEED), 1, BOMB),
      SHORT_WALK,
      RIGHT,
    );

    const state = run(walked, 1, BOMB);

    assert.equal(state.bombs.length, 1);
  });

  it("explodes a bomb after its fuse and stops the blast at walls and crates", () => {
    const art = arenaFromArt(["#######", "#yzx.c#", "###w###", "#######"]);
    const fuse = 2;
    const state = {
      ...Round.create(art.layout, [], SEED),
      bombs: [{ cell: art.mark("x"), slot: ME, range: LONG_RANGE, fuse }],
    };

    const exploded = run(state, fuse);

    assert.equal(exploded.bombs.length, 0);
    const blast = exploded.blasts[0];
    assert.ok(blast);
    const crate = art.layout.tiles.indexOf(Arena.Tile.Crate);
    assert.deepEqual(
      new Set(Round.blastCells(art.layout, blast)),
      new Set([
        art.mark("x"),
        art.mark("y"),
        art.mark("z"),
        art.mark("w"),
        art.mark("x") + 1,
        crate,
      ]),
    );
    assert.equal(exploded.tiles[crate], Arena.Tile.Floor);
  });

  it("removes a blast after it burned out", () => {
    const art = arenaFromArt(["#####", "#.x.#", "#####"]);
    const state = {
      ...Round.create(art.layout, [], SEED),
      bombs: [{ cell: art.mark("x"), slot: ME, range: SHORT_RANGE, fuse: 1 }],
    };

    const burnedOut = run(state, 1 + Round.BLAST_TICKS);

    assert.equal(burnedOut.blasts.length, 0);
  });

  it("sets off bombs caught in a blast in the same tick", () => {
    const art = arenaFromArt(["########", "#x.y.z.#", "########"]);
    const state = {
      ...Round.create(art.layout, [], SEED),
      bombs: [
        { cell: art.mark("x"), slot: ME, range: MEDIUM_RANGE, fuse: 1 },
        {
          cell: art.mark("y"),
          slot: YOU,
          range: MEDIUM_RANGE,
          fuse: LONG_FUSE,
        },
      ],
    };

    const exploded = run(state, 1);

    assert.equal(exploded.bombs.length, 0);
    assert.ok(
      exploded.blasts.some((blast) =>
        Round.blastCells(art.layout, blast).includes(art.mark("z")),
      ),
    );
  });

  it("eliminates players standing in a blast", () => {
    const art = arenaFromArt(["#######", "#0x.1.#", "#######"]);
    const state = {
      ...Round.create(art.layout, [ME, YOU], SEED),
      bombs: [{ cell: art.mark("x"), slot: ME, range: MEDIUM_RANGE, fuse: 1 }],
    };

    const exploded = run(state, 1);

    assert.deepEqual(
      exploded.players.map((candidate) => candidate.alive),
      [false, false],
    );
    assert.deepEqual(Round.alive(exploded), []);
  });

  it("upgrades a player who walks onto a power-up", () => {
    const { layout } = arenaFromArt(["#######", "#0brs.#", "#######"]);
    const state = Round.create(layout, [ME], SEED);

    const upgraded = run(state, LONG_WALK, RIGHT);

    const { capacity, range, speed } = player(upgraded);
    const start = player(state);
    assert.deepEqual(
      { capacity, range, speed },
      {
        capacity: start.capacity + 1,
        range: start.range + 1,
        speed: start.speed + 1,
      },
    );
    assert.ok(upgraded.tiles.every((tile) => !Arena.isPowerUp(tile)));
  });

  it("keeps a player sliding on ice after they let go", () => {
    const art = arenaFromArt(["########", "#0~~~~x#", "########"]);
    const pushed = run(Round.create(art.layout, [ME], SEED), SHORT_WALK, RIGHT);

    const slid = run(pushed, LONG_WALK);

    assert.equal(cellOf(slid), art.mark("x"));
    assert.equal(player(slid).moving, null);
  });

  it("finishes the step to the next cell center when the player lets go", () => {
    const { layout } = arenaFromArt(["########", "#0.....#", "########"]);
    const pushed = run(Round.create(layout, [ME], SEED), SHORT_WALK, RIGHT);

    const rested = run(pushed, SHORT_WALK);

    assert.ok(player(rested).x > player(pushed).x);
    assert.equal(player(rested).x % 1, HALF);
    assert.deepEqual(position(run(rested, SHORT_WALK)), position(rested));
  });

  it("teleports a player who enters a portal to its partner", () => {
    const art = arenaFromArt([
      "#######",
      "#0A...#",
      "#######",
      "#..Ax.#",
      "#######",
    ]);

    const entered = run(
      Round.create(art.layout, [ME], SEED),
      SHORT_WALK,
      RIGHT,
    );

    const moved = run(entered, SHORT_WALK);

    assert.deepEqual(position(moved), art.center("x"));
  });

  it("closes the arena cell by cell once sudden death starts", () => {
    const art = arenaFromArt(["#####", "#0x.#", "#####"]);
    const state = {
      ...Round.create(art.layout, [ME], SEED),
      tick: Round.SUDDEN_DEATH_TICK - 1,
    };

    const closing = run(state, 1);

    assert.ok(Round.suddenDeathStarted(closing));
    assert.equal(closing.tiles[cellOf(closing)], Arena.Tile.Wall);
    assert.equal(player(closing).alive, false);
    assert.equal(Round.nextClosingCell(closing), art.mark("x"));
    assert.equal(
      Round.ticksUntilClosing(closing),
      Round.CLOSING_INTERVAL_TICKS,
    );
  });

  it("predicts a player's movement exactly as the simulation moves them", () => {
    const { layout } = arenaFromArt([
      "#######",
      "#0#...#",
      "#.....#",
      "#######",
    ]);
    const state = Round.create(layout, [ME], SEED);
    const walk = (direction: Arena.Direction): Round.Input[] =>
      Array.from({ length: SHORT_WALK }, () => ({ direction, bomb: false }));
    const inputs = [
      ...walk(Arena.Direction.Down),
      ...walk(Arena.Direction.Right),
    ];

    let simulated = state;
    for (const input of inputs) {
      simulated = Round.step(simulated, new Map([[ME, input]]));
    }
    const predicted = Round.predict(state, ME, inputs);

    assert.ok(predicted);
    assert.ok(Math.abs(predicted.x - player(simulated).x) < NEARLY);
    assert.ok(Math.abs(predicted.y - player(simulated).y) < NEARLY);
  });
});
