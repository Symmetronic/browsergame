import { Site } from "#/src/games/gears-and-goo/game/map.ts";
import { Random } from "#/src/games/gears-and-goo/game/random.ts";
import {
  CARDS,
  Card,
  RESEARCH,
  Role,
  STATS,
  Style,
  counteredBy,
  specializeCost,
  upgradeCost,
} from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  TICKS_PER_SECOND,
  type Base,
  type Order,
  type World,
} from "#/src/games/gears-and-goo/game/world.ts";

export enum Difficulty {
  Easy = "easy",
  Normal = "normal",
  Hard = "hard",
}

interface Temper {
  readonly pause: number;
  readonly smart: boolean;
  readonly towers: boolean;
  readonly research: boolean;
  readonly level: number;
  readonly lanes: boolean;
}

const TEMPER: Readonly<Record<Difficulty, Temper>> = {
  [Difficulty.Easy]: {
    pause: 5,
    smart: false,
    towers: false,
    research: false,
    level: 2,
    lanes: false,
  },
  [Difficulty.Normal]: {
    pause: 2,
    smart: true,
    towers: false,
    research: true,
    level: 4,
    lanes: false,
  },
  [Difficulty.Hard]: {
    pause: 0.8,
    smart: true,
    towers: true,
    research: true,
    level: 5,
    lanes: true,
  },
};

const SENSE = {
  gooFirst: 2,
  evidence: 3,
  scout: 700,
  threat: 400,
  towerThreat: 6,
  mixChance: 0.3,
  guard: 120,
};

export class Bot {
  private wait: number;
  private readonly random: Random;
  private readonly style: Style;

  public constructor(
    private readonly seat: number,
    private readonly difficulty: Difficulty,
    seed: number,
  ) {
    this.random = new Random(seed);
    this.style = this.random.chance(1 / (1 + 1)) ? Style.Gears : Style.Goo;
    this.wait = this.random.range(
      0,
      TEMPER[difficulty].pause * TICKS_PER_SECOND,
    );
  }

  public think(world: World): Order[] {
    this.wait -= 1;
    if (this.wait > 0) {
      return [];
    }
    const temper = TEMPER[this.difficulty];
    this.wait = temper.pause * TICKS_PER_SECOND;
    const player = world.players[this.seat];
    if (player?.alive !== true) {
      return [];
    }
    const orders: Order[] = [];
    let ore = player.ore;
    const owned = world.bases.filter((base) => base.owner === this.seat);
    for (const base of owned) {
      if (base.style === null) {
        const style = this.pickStyle(world);
        const cost = specializeCost(style, base.spec.site === Site.Hq);
        if (ore >= cost) {
          orders.push({ type: Command.Specialize, base: base.id, style });
          ore -= cost;
        }
      }
      const role = temper.smart ? this.answer(world, base) : this.randomRole();
      if (
        role !== base.role &&
        (temper.smart || this.random.chance(SENSE.mixChance))
      ) {
        orders.push({ type: Command.SetRole, base: base.id, role });
      }
      if (temper.lanes) {
        const toward = this.lane(world, base);
        if (toward !== base.lane) {
          orders.push({ type: Command.Route, base: base.id, toward });
        }
      }
    }
    const upgradable = owned
      .filter((base) => base.style !== null && base.level < temper.level)
      .sort((a, b) => a.level - b.level)[0];
    if (upgradable !== undefined) {
      const cost = upgradeCost(upgradable.level);
      if (cost <= ore) {
        orders.push({ type: Command.Upgrade, base: upgradable.id });
      }
      ore -= cost;
    }
    if (temper.towers) {
      const threatened = owned.find(
        (base) => !base.tower && this.threat(world, base) >= SENSE.towerThreat,
      );
      const cost =
        threatened === undefined
          ? Number.POSITIVE_INFINITY
          : world.towerCost(this.seat, threatened.id);
      if (threatened !== undefined && cost <= ore) {
        orders.push({ type: Command.Tower, base: threatened.id });
        ore -= cost;
      }
    }
    if (temper.research) {
      const card = this.nextCard(world);
      if (card !== null && world.researchCost(this.seat, card) <= ore) {
        orders.push({ type: Command.Research, card });
      }
    }
    return orders;
  }

  private pickStyle(world: World): Style {
    switch (this.difficulty) {
      case Difficulty.Easy: {
        return this.random.chance(1 / (1 + 1)) ? Style.Gears : Style.Goo;
      }
      case Difficulty.Normal: {
        return this.style;
      }
      case Difficulty.Hard: {
        const goo = world.styled(this.seat, Style.Goo);
        const gears = world.styled(this.seat, Style.Gears);
        return goo < SENSE.gooFirst || gears >= goo ? Style.Goo : Style.Gears;
      }
    }
  }

  private randomRole(): Role {
    const roles = [Role.Runner, Role.Shooter, Role.Tank];
    return roles[this.random.int(roles.length)] ?? Role.Runner;
  }

  private answer(world: World, base: Base): Role {
    const counts = new Map<Role, number>();
    for (const unit of world.units) {
      if (
        unit.team !== base.team &&
        Math.hypot(unit.x - base.spec.x, unit.y - base.spec.y) < SENSE.scout
      ) {
        counts.set(unit.stats.role, (counts.get(unit.stats.role) ?? 0) + 1);
      }
    }
    let common: Role | null = null;
    let most = 0;
    for (const [role, count] of counts) {
      if (count > most) {
        most = count;
        common = role;
      }
    }
    return common === null || most < SENSE.evidence
      ? base.role
      : counteredBy(common);
  }

  private lane(world: World, base: Base): number | null {
    let best: number | null = null;
    let fewest = Number.POSITIVE_INFINITY;
    for (const id of world.layout.neighbors[base.id] ?? []) {
      const other = world.bases[id];
      if (other === undefined || other.team === base.team) {
        continue;
      }
      const guards = world.units.filter(
        (unit) =>
          unit.team === other.team &&
          Math.hypot(unit.x - other.spec.x, unit.y - other.spec.y) <
            SENSE.guard,
      ).length;
      if (guards < fewest) {
        fewest = guards;
        best = id;
      }
    }
    return best;
  }

  private threat(world: World, base: Base): number {
    return world.units.filter(
      (unit) =>
        unit.team !== base.team &&
        unit.owner !== base.owner &&
        STATS[unit.kind].health > 0 &&
        Math.hypot(unit.x - base.spec.x, unit.y - base.spec.y) < SENSE.threat,
    ).length;
  }

  private nextCard(world: World): Card | null {
    for (const style of [
      this.style,
      this.style === Style.Gears ? Style.Goo : Style.Gears,
    ]) {
      for (const tier of RESEARCH[style]) {
        const options = tier.cards.filter((card) =>
          world.researchable(this.seat, card),
        );
        const pick = options[this.random.int(options.length)];
        if (pick !== undefined && CARDS[pick].style === style) {
          return pick;
        }
      }
    }
    return null;
  }
}
