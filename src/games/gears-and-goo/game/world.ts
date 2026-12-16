import * as Board from "#/src/games/gears-and-goo/game/map.ts";
import { Random } from "#/src/games/gears-and-goo/game/random.ts";
import {
  Attack,
  CARDS,
  Card,
  ECONOMY,
  EFFECT,
  KINDS,
  Kind,
  PRODUCTION_SECONDS,
  Role,
  STATS,
  Style,
  TOWER,
  counter,
  income,
  researchCost,
  researchable,
  specializeCost,
  towerCost,
  upgradeCost,
} from "#/src/games/gears-and-goo/game/rules.ts";

export const NEUTRAL = 255;
const CAP = { base: 24, perBase: 4 } as const;

export function unitCap(bases: number): number {
  return CAP.base + CAP.perBase * bases;
}

export function armySize(style: Style): number {
  return style === Style.Goo ? ECONOMY.gooArmy : 1;
}
export const TICKS_PER_SECOND = 20;
export const TICK = 1 / TICKS_PER_SECOND;
export const WAVE_SECONDS = 30;
export const WAVE_TICKS = WAVE_SECONDS * TICKS_PER_SECOND;
export const BASE_TARGET = 0x8000;
export const NO_TARGET = 0xffff;

const SIM = {
  aggro: 160,
  leash: 120,
  captureRadius: 95,
  captureRate: 0.22,
  holdRegen: 0.3,
  crowdCap: 4,
  arrive: 46,
  spread: 36,
  separation: 0.9,
  friction: 0.01,
  knockback: 30,
  levelBonus: 0.35,
  garrison: 2,
  shieldDelay: 2.5,
  shieldRegen: 2,
  charge: 0.45,
  splashShare: 0.4,
  burstSpeed: 140,
  crusherSplit: 3,
  idSpace: 0x7fff,
  baseRadius: 50,
  towerHeight: 0.8,
  jitter: 0.15,
} as const;

export enum Command {
  Specialize = "specialize",
  SetRole = "set-role",
  Upgrade = "upgrade",
  Tower = "tower",
  Research = "research",
  Route = "route",
}

export type Order =
  | {
      readonly type: Command.Specialize;
      readonly base: number;
      readonly style: Style;
    }
  | {
      readonly type: Command.SetRole;
      readonly base: number;
      readonly role: Role;
    }
  | { readonly type: Command.Upgrade; readonly base: number }
  | { readonly type: Command.Tower; readonly base: number }
  | { readonly type: Command.Research; readonly card: Card }
  | {
      readonly type: Command.Route;
      readonly base: number;
      readonly toward: number | null;
    };

export interface Seat {
  readonly team: number;
}

export class Player {
  public ore: number = ECONOMY.startingOre;
  public alive = true;
  public readonly cards = new Set<Card>();
  public units = 0;
  public army = 0;
  public bases = 0;

  public constructor(
    public readonly seat: number,
    public readonly team: number,
  ) {}

  public has(card: Card): boolean {
    return this.cards.has(card);
  }

  public pay(amount: number): boolean {
    if (this.ore < amount) {
      return false;
    }
    this.ore -= amount;
    return true;
  }

  public earn(amount: number): void {
    this.ore += amount;
  }

  public learn(card: Card): void {
    this.cards.add(card);
  }

  public count(units: number, army: number, bases: number): void {
    this.units = units;
    this.army = army;
    this.bases = bases;
    if (units === 0 && bases === 0) {
      this.alive = false;
    }
  }
}

export class Base {
  public owner = NEUTRAL;
  public team = NEUTRAL;
  public style: Style | null = null;
  public role = Role.Runner;
  public level = 1;
  public tower = false;
  public towerHealth = 0;
  public towerMax: number = TOWER.health;
  public towerCooldown = 0;
  public towerTarget = NO_TARGET;
  public towerShots = 0;
  public hold = 1;
  public timer = 0;
  public contested = false;
  public attackers = NEUTRAL;
  public lane: number | null = null;

  public constructor(public readonly spec: Board.BaseSpec) {}

  public get id(): number {
    return this.spec.id;
  }

  public claim(owner: number, team: number): void {
    this.owner = owner;
    this.team = team;
    this.style = null;
    this.level = 1;
    this.tower = this.spec.site === Board.Site.Hq && owner !== NEUTRAL;
    this.towerMax = this.tower ? TOWER.health * TOWER.hqFactor : TOWER.health;
    this.towerHealth = this.tower ? this.towerMax : 0;
    this.hold = 1;
    this.timer = 0;
    this.lane = null;
  }

  public steer(toward: number | null): void {
    this.lane = toward;
  }

  public specialize(style: Style): void {
    this.style = style;
  }

  public assign(role: Role): void {
    this.role = role;
  }

  public upgrade(): void {
    this.level += 1;
  }

  public build(toughness: number): void {
    this.tower = true;
    this.towerMax = TOWER.health * toughness;
    this.towerHealth = this.towerMax;
  }

  public hurtTower(amount: number): void {
    this.towerHealth -= amount;
    if (this.towerHealth <= 0) {
      this.tower = false;
      this.towerHealth = 0;
    }
  }

  public produce(rate: number): boolean {
    this.timer += rate * TICK;
    if (this.timer < 1) {
      return false;
    }
    this.timer -= 1;
    return true;
  }

  public siege(pressure: number, defended: boolean, attackers: number): void {
    this.contested = pressure > 0 && !defended;
    this.attackers = this.contested ? attackers : NEUTRAL;
    if (this.contested) {
      this.hold -= pressure * SIM.captureRate * TICK;
    } else {
      this.hold = Math.min(1, this.hold + SIM.holdRegen * TICK);
    }
  }

  public aim(target: number, cooldown: number): void {
    this.towerTarget = target;
    this.towerCooldown = cooldown;
    if (target !== NO_TARGET) {
      this.towerShots = (this.towerShots + 1) % (NO_TARGET + 1);
    }
  }

  public cool(): void {
    this.towerCooldown -= TICK;
  }
}

export class Unit {
  public readonly stats;
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public health: number;
  public shield: number;
  public calm = 0;
  public cooldown: number;
  public charge = 0;
  public target = NO_TARGET;
  public shots = 0;
  public goal: number | null = null;
  public dead = false;
  public moving = false;
  public face = 1;

  public constructor(
    public readonly id: number,
    public readonly kind: Kind,
    public readonly owner: number,
    public readonly team: number,
    public home: number,
    position: { readonly x: number; readonly y: number },
    public readonly maxHealth: number,
    public readonly maxShield: number,
    public readonly speed: number,
    public readonly spread: number,
  ) {
    this.stats = STATS[kind];
    this.x = position.x;
    this.y = position.y;
    this.health = maxHealth;
    this.shield = maxShield;
    this.cooldown = this.stats.cooldown * spread * spread;
  }

  public push(vx: number, vy: number): void {
    this.vx += vx;
    this.vy += vy;
  }

  public shift(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
  }

  public hurt(amount: number): void {
    let rest = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, rest);
      this.shield -= absorbed;
      rest -= absorbed;
    }
    this.calm = SIM.shieldDelay;
    this.health -= rest;
    if (this.health <= 0) {
      this.dead = true;
    }
  }

  public tick(slow: number): void {
    const decay = SIM.friction ** TICK;
    this.x += this.vx * TICK;
    this.y += this.vy * TICK;
    this.vx *= decay;
    this.vy *= decay;
    this.cooldown -= TICK * slow;
    this.calm -= TICK;
    if (this.maxShield > 0 && this.calm <= 0) {
      this.shield = Math.min(
        this.maxShield,
        this.shield + SIM.shieldRegen * TICK,
      );
    }
  }

  public walk(toX: number, toY: number, factor: number): void {
    const dx = toX - this.x;
    const dy = toY - this.y;
    const length = Math.hypot(dx, dy);
    const step = Math.min(length, this.speed * factor * TICK);
    this.moving = step > 0;
    if (length > 0) {
      this.x += (dx / length) * step;
      this.y += (dy / length) * step;
      this.face = dx < 0 ? -1 : 1;
    }
  }

  public stand(towardX: number): void {
    this.moving = false;
    this.face = towardX < this.x ? -1 : 1;
  }

  public fire(target: number, cooldown: number): void {
    this.target = target;
    this.cooldown = cooldown;
    if (this.stats.attack === Attack.Beam) {
      this.charge = SIM.charge;
    } else {
      this.shots = (this.shots + 1) % (NO_TARGET + 1);
    }
  }

  public charging(): boolean {
    if (this.charge <= 0) {
      return false;
    }
    this.charge -= TICK;
    if (this.charge > 0) {
      return false;
    }
    this.shots = (this.shots + 1) % (NO_TARGET + 1);
    return true;
  }

  public route(goal: number | null): void {
    this.goal = goal;
  }

  public settle(home: number): void {
    this.home = home;
    this.goal = null;
  }
}

interface Projectile {
  readonly target: number;
  readonly damage: number;
  readonly role: Role | null;
  readonly owner: number;
  readonly splash: number;
  readonly x: number;
  readonly y: number;
  arrival: number;
}

export interface Outcome {
  readonly winner: number;
}

function distance(
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class World {
  public readonly layout: Board.Layout;
  public readonly bases: Base[];
  public readonly players: Player[];
  public units: Unit[] = [];
  public time = 0;
  public tick = 0;
  public outcome: Outcome | null = null;
  public wave = 0;
  private readonly random: Random;
  private projectiles: Projectile[] = [];
  private nextId = 1;
  private readonly index = new Map<number, Unit>();

  public constructor(seats: readonly Seat[], seed: number) {
    this.random = new Random(seed);
    this.layout = Board.build(seats.length);
    this.players = seats.map((seat, index) => new Player(index, seat.team));
    this.bases = this.layout.bases.map((spec) => new Base(spec));
    for (const base of this.bases) {
      const player =
        base.spec.seat === null ? undefined : this.players[base.spec.seat];
      if (player === undefined) {
        this.garrison(base.id);
      } else {
        base.claim(player.seat, player.team);
      }
    }
    this.census();
  }

  public finished(): boolean {
    return this.outcome !== null;
  }

  public base(id: number): Base | undefined {
    return this.bases[id];
  }

  public unit(id: number): Unit | undefined {
    return this.index.get(id);
  }

  public teamOf(owner: number): number {
    return this.players[owner]?.team ?? NEUTRAL;
  }

  public perform(seat: number, order: Order): boolean {
    const player = this.players[seat];
    if (player === undefined || !player.alive || this.outcome !== null) {
      return false;
    }
    if (order.type === Command.Research) {
      return this.research(player, order.card);
    }
    const base = this.bases[order.base];
    if (base?.owner !== seat) {
      return false;
    }
    switch (order.type) {
      case Command.Specialize: {
        const cost = specializeCost(
          order.style,
          base.spec.site === Board.Site.Hq,
        );
        if (base.style !== null || !player.pay(cost)) {
          return false;
        }
        base.specialize(order.style);
        return true;
      }
      case Command.SetRole: {
        base.assign(order.role);
        return true;
      }
      case Command.Upgrade: {
        if (
          base.style === null ||
          base.level >= ECONOMY.maxLevel ||
          !player.pay(upgradeCost(base.level))
        ) {
          return false;
        }
        base.upgrade();
        return true;
      }
      case Command.Tower: {
        if (base.tower || !player.pay(this.towerCost(seat, base.id))) {
          return false;
        }
        base.build(
          base.style === Style.Gears && player.has(Card.TurretGrid)
            ? EFFECT.turretHealth
            : 1,
        );
        return true;
      }
      case Command.Route: {
        if (
          order.toward !== null &&
          this.layout.neighbors[base.id]?.includes(order.toward) !== true
        ) {
          return false;
        }
        base.steer(order.toward);
        return true;
      }
    }
  }

  public waveIn(): number {
    return WAVE_TICKS - (this.tick % WAVE_TICKS);
  }

  public towerCost(seat: number, baseId: number): number {
    return towerCost(
      this.players[seat]?.cards ?? new Set(),
      this.bases[baseId]?.style ?? null,
    );
  }

  public researchCost(seat: number, card: Card): number {
    return researchCost(this.players[seat]?.cards ?? new Set(), card);
  }

  public researchable(seat: number, card: Card): boolean {
    const player = this.players[seat];
    return (
      player !== undefined &&
      researchable(player.cards, card, this.styled(seat, CARDS[card].style))
    );
  }

  public styled(seat: number, style: Style): number {
    return this.bases.filter(
      (base) => base.owner === seat && base.style === style,
    ).length;
  }

  public income(seat: number): number {
    return income(
      this.bases
        .filter((base) => base.owner === seat)
        .map((base) => base.spec.income),
    );
  }

  public garrisonCap(base: Base): number {
    return base.spec.site === Board.Site.Hq ? SIM.garrison + 1 : SIM.garrison;
  }

  public step(): void {
    if (this.outcome !== null) {
      return;
    }
    this.time += TICK;
    this.tick += 1;
    this.economy();
    this.produce();
    if (this.tick % WAVE_TICKS === 0) {
      this.wave += 1;
      this.release();
    }
    const order =
      this.tick % (1 + 1) === 0 ? this.units : [...this.units].reverse();
    for (const unit of order) {
      this.think(unit.id);
    }
    this.towers();
    this.flight();
    this.separate();
    this.reap();
    this.capture();
    this.census();
  }

  private research(player: Player, card: Card): boolean {
    if (
      !this.researchable(player.seat, card) ||
      !player.pay(this.researchCost(player.seat, card))
    ) {
      return false;
    }
    player.learn(card);
    return true;
  }

  private economy(): void {
    for (const player of this.players) {
      if (player.alive) {
        player.earn(this.income(player.seat) * TICK);
      }
    }
  }

  private produce(): void {
    for (const base of this.bases) {
      const player = this.players[base.owner];
      if (player === undefined || base.style === null) {
        continue;
      }
      if (
        base.produce(this.productionRate(player, base)) &&
        player.army < unitCap(player.bases)
      ) {
        this.spawn(
          KINDS[base.style][base.role],
          base.owner,
          base.id,
          base.spec,
        );
        player.units += 1;
        player.army += armySize(base.style);
      }
    }
  }

  private productionRate(player: Player, base: Base): number {
    if (base.style === null) {
      return 0;
    }
    let rate =
      (1 + SIM.levelBonus * (base.level - 1)) / PRODUCTION_SECONDS[base.style];
    if (base.style === Style.Gears && player.has(Card.Overclock)) {
      rate *= EFFECT.overclock;
    }
    if (base.style === Style.Goo && player.has(Card.BroodSurge)) {
      rate *= EFFECT.broodSurge;
    }
    return rate;
  }

  private garrison(baseId: number): void {
    const base = this.bases[baseId];
    if (base === undefined) {
      return;
    }
    const roles = [Role.Runner, Role.Shooter, Role.Tank];
    const styles = [Style.Goo, Style.Gears];
    for (let index = 0; index < base.spec.garrison; index += 1) {
      const role = roles[index % roles.length] ?? Role.Runner;
      const style =
        styles[Math.floor(index / roles.length) % styles.length] ?? Style.Goo;
      this.spawn(KINDS[style][role], NEUTRAL, base.id, base.spec);
    }
  }

  private spawn(
    kind: Kind,
    owner: number,
    home: number,
    at: { readonly x: number; readonly y: number },
  ): Unit {
    const stats = STATS[kind];
    const player = this.players[owner];
    let health = stats.health;
    let speed = stats.speed;
    let shield = stats.shield;
    if (stats.style === Style.Gears && player !== undefined) {
      if (player.has(Card.PlatedHulls)) {
        health *= EFFECT.platedHulls;
      }
      if (player.has(Card.ServoLegs)) {
        speed *= EFFECT.servoLegs;
      }
      if (player.has(Card.ShieldMatrix)) {
        shield += health * EFFECT.shieldShare;
      }
    }
    const angle = this.random.range(0, Math.PI + Math.PI);
    const radius = this.random.range(
      SIM.baseRadius * SIM.jitter,
      SIM.baseRadius,
    );
    const unit = new Unit(
      this.nextId,
      kind,
      owner,
      this.teamOf(owner),
      home,
      {
        x: at.x + Math.cos(angle) * radius,
        y: at.y + Math.sin(angle) * radius,
      },
      health,
      shield,
      speed,
      this.random.range(-1, 1),
    );
    this.nextId = (this.nextId % SIM.idSpace) + 1;
    this.units.push(unit);
    this.index.set(unit.id, unit);
    return unit;
  }

  private release(): void {
    for (const base of this.bases) {
      if (base.owner === NEUTRAL) {
        continue;
      }
      const idle = this.units.filter(
        (unit) =>
          unit.home === base.id &&
          unit.goal === null &&
          unit.team === base.team,
      );
      const extra = idle.length - this.garrisonCap(base);
      if (extra <= 0) {
        continue;
      }
      const goal = this.nextGoal(base.id, base.team, null);
      for (const unit of idle.slice(0, extra)) {
        unit.route(goal);
      }
    }
  }

  private idleAt(base: Base): number {
    return this.units.filter(
      (unit) =>
        unit.home === base.id && unit.goal === null && unit.team === base.team,
    ).length;
  }

  private nextGoal(
    from: number,
    team: number,
    came: number | null,
  ): number | null {
    const base = this.bases[from];
    if (base?.team === team && base.lane !== null && base.lane !== came) {
      return base.lane;
    }
    return Board.nextHop(
      this.layout,
      from,
      (id) => this.bases[id]?.team !== team,
    );
  }

  private think(id: number): void {
    const unit = this.unit(id);
    if (unit === undefined || unit.dead) {
      return;
    }
    unit.tick(this.haste(unit));
    if (unit.charging()) {
      this.strike(unit.target, unit.stats.damage, unit);
    }
    if (unit.charge > 0) {
      return;
    }
    this.navigate(unit.id);
    const reach = Math.max(SIM.aggro, unit.stats.range);
    const enemy = this.nearestEnemy(unit, reach);
    if (enemy !== null) {
      const gap = distance(unit, enemy) - enemy.stats.radius;
      if (gap <= unit.stats.range) {
        unit.stand(enemy.x);
        this.tryAttack(unit.id, enemy.id);
      } else if (
        unit.owner !== NEUTRAL ||
        distance(unit, this.bases[unit.home]?.spec ?? unit) <
          SIM.leash + SIM.aggro
      ) {
        unit.walk(enemy.x, enemy.y, this.slow(unit));
      }
      return;
    }
    this.advance(unit.id);
  }

  private navigate(id: number): void {
    const unit = this.unit(id);
    if (unit === undefined || unit.owner === NEUTRAL) {
      return;
    }
    const home = this.bases[unit.home];
    if (unit.goal === null && home !== undefined && home.team !== unit.team) {
      unit.route(home.id);
    }
    const goal = unit.goal === null ? undefined : this.bases[unit.goal];
    if (
      goal?.team !== unit.team ||
      distance(unit, goal.spec) > SIM.arrive + SIM.spread
    ) {
      return;
    }
    const came = unit.home;
    unit.settle(goal.id);
    if (this.idleAt(goal) <= this.garrisonCap(goal)) {
      return;
    }
    unit.route(this.nextGoal(goal.id, unit.team, came));
  }

  private advance(id: number): void {
    const unit = this.unit(id);
    if (unit === undefined) {
      return;
    }
    const goal = unit.goal === null ? undefined : this.bases[unit.goal];
    if (goal === undefined) {
      const home = this.bases[unit.home];
      if (
        home !== undefined &&
        distance(unit, home.spec) > SIM.baseRadius + SIM.spread
      ) {
        unit.walk(home.spec.x, home.spec.y, 1);
      } else {
        unit.moving = false;
      }
      return;
    }
    if (
      goal.team !== unit.team &&
      goal.tower &&
      distance(unit, goal.spec) - SIM.baseRadius <= unit.stats.range
    ) {
      unit.stand(goal.spec.x);
      this.tryAttack(unit.id, goal.id | BASE_TARGET);
      return;
    }
    const from = this.bases[unit.home]?.spec ?? goal.spec;
    const dx = goal.spec.x - from.x;
    const dy = goal.spec.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const offset = unit.spread * SIM.spread;
    const near =
      goal.team !== unit.team ? SIM.captureRadius / (1 + 1) : SIM.arrive;
    if (distance(unit, goal.spec) <= near) {
      unit.moving = false;
      return;
    }
    unit.walk(
      goal.spec.x - (dy / length) * offset,
      goal.spec.y + (dx / length) * offset,
      this.slow(unit),
    );
  }

  private nearestEnemy(unit: Unit, reach: number): Unit | null {
    let best: Unit | null = null;
    let bestDistance = reach;
    for (const other of this.units) {
      if (other.dead || other.team === unit.team) {
        continue;
      }
      const gap = distance(unit, other);
      if (gap < bestDistance) {
        bestDistance = gap;
        best = other;
      }
    }
    return best;
  }

  private haste(unit: Unit): number {
    const player = this.players[unit.owner];
    if (player?.has(Card.Frenzy) !== true || unit.stats.style !== Style.Goo) {
      return 1;
    }
    const near = this.bases.some(
      (base) =>
        base.team !== unit.team &&
        distance(unit, base.spec) < EFFECT.frenzyRange,
    );
    return near ? EFFECT.frenzy : 1;
  }

  private slow(unit: Unit): number {
    const near = this.bases.some(
      (base) =>
        base.team !== unit.team &&
        base.style === Style.Goo &&
        this.players[base.owner]?.has(Card.CreepTrails) === true &&
        distance(unit, base.spec) < EFFECT.creepRange,
    );
    return near ? EFFECT.creepSlow : 1;
  }

  private tryAttack(attackerId: number, target: number): void {
    const unit = this.unit(attackerId);
    if (unit === undefined || unit.cooldown > 0) {
      return;
    }
    const cooldown =
      unit.stats.cooldown * this.random.range(1 - SIM.jitter, 1 + SIM.jitter);
    unit.fire(target, cooldown);
    const stats = unit.stats;
    if (stats.attack === Attack.Bite) {
      this.strike(target, stats.damage, unit);
    } else if (stats.attack !== Attack.Beam) {
      const point = this.targetPoint(target);
      if (point !== null) {
        this.projectiles.push({
          target,
          damage: this.scaled(stats.damage, unit, target),
          role: stats.role,
          owner: unit.owner,
          splash: stats.splash,
          x: point.x,
          y: point.y,
          arrival: this.time + distance(unit, point) / stats.projectileSpeed,
        });
      }
    }
  }

  private targetPoint(
    target: number,
  ): { readonly x: number; readonly y: number } | null {
    if ((target & BASE_TARGET) !== 0) {
      return this.bases[target & ~BASE_TARGET]?.spec ?? null;
    }
    const unit = this.unit(target);
    return unit === undefined || unit.dead ? null : unit;
  }

  private scaled(amount: number, attacker: Unit, target: number): number {
    const player = this.players[attacker.owner];
    let damage = amount;
    if (player === undefined) {
      return damage;
    }
    if (attacker.stats.style === Style.Gears && player.has(Card.HeavyPlasma)) {
      damage *= EFFECT.heavyPlasma;
    }
    if (attacker.stats.style === Style.Goo) {
      if (player.has(Card.HiveMind)) {
        damage *= 1 + EFFECT.hiveMind * this.styled(player.seat, Style.Goo);
      }
      const victim = this.unit(target);
      if (player.has(Card.AcidSpit) && victim?.stats.style === Style.Gears) {
        damage *= EFFECT.acidSpit;
      }
    }
    return damage;
  }

  private strike(target: number, amount: number, attacker: Unit): void {
    this.damage(
      target,
      this.scaled(amount, attacker, target),
      attacker.stats.role,
      attacker,
    );
  }

  private damage(
    target: number,
    amount: number,
    role: Role | null,
    from: { readonly x: number; readonly y: number } | null,
  ): void {
    if ((target & BASE_TARGET) !== 0) {
      this.bases[target & ~BASE_TARGET]?.hurtTower(amount);
      return;
    }
    const victim = this.unit(target);
    if (victim === undefined || victim.dead) {
      return;
    }
    victim.hurt(
      role === null ? amount : amount * counter(role, victim.stats.role),
    );
    if (from !== null) {
      const gap = distance(victim, from) || 1;
      victim.push(
        ((victim.x - from.x) / gap) * SIM.knockback,
        ((victim.y - from.y) / gap) * SIM.knockback,
      );
    }
  }

  private towers(): void {
    for (const base of this.bases) {
      base.cool();
      if (!base.tower || base.towerCooldown > 0) {
        continue;
      }
      let best: Unit | null = null;
      let bestDistance: number = TOWER.range;
      for (const unit of this.units) {
        const gap = distance(unit, base.spec);
        if (!unit.dead && unit.team !== base.team && gap < bestDistance) {
          best = unit;
          bestDistance = gap;
        }
      }
      if (best === null) {
        base.aim(NO_TARGET, 0);
        continue;
      }
      const boosted =
        base.style === Style.Gears &&
        this.players[base.owner]?.has(Card.TurretGrid) === true;
      base.aim(best.id, TOWER.cooldown);
      this.damage(
        best.id,
        boosted ? TOWER.damage * EFFECT.turretDamage : TOWER.damage,
        null,
        null,
      );
    }
  }

  private flight(): void {
    const landed = this.projectiles.filter((shot) => shot.arrival <= this.time);
    this.projectiles = this.projectiles.filter(
      (shot) => shot.arrival > this.time,
    );
    for (const shot of landed) {
      this.damage(shot.target, shot.damage, shot.role, null);
      if (shot.splash <= 0) {
        continue;
      }
      const team = this.teamOf(shot.owner);
      for (const unit of this.units) {
        if (
          !unit.dead &&
          unit.team !== team &&
          unit.id !== shot.target &&
          distance(unit, shot) < shot.splash
        ) {
          this.damage(unit.id, shot.damage * SIM.splashShare, shot.role, shot);
        }
      }
    }
  }

  private separate(): void {
    const units = this.units;
    for (let i = 0; i < units.length; i += 1) {
      const a = units[i];
      if (a === undefined) {
        continue;
      }
      for (let j = i + 1; j < units.length; j += 1) {
        const b = units[j];
        if (b?.team !== a.team) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const gap = Math.hypot(dx, dy) || SIM.jitter;
        const minimum = (a.stats.radius + b.stats.radius) * SIM.separation;
        if (gap < minimum) {
          const share = (minimum - gap) / (1 + 1) / gap;
          a.shift(-dx * share, -dy * share);
          b.shift(dx * share, dy * share);
        }
      }
    }
  }

  private reap(): void {
    const fallen = this.units.filter((unit) => unit.dead);
    if (fallen.length === 0) {
      return;
    }
    this.units = this.units.filter((unit) => !unit.dead);
    for (const unit of fallen) {
      this.index.delete(unit.id);
    }
    for (const unit of fallen) {
      const player = this.players[unit.owner];
      let split = 0;
      if (unit.kind === Kind.Crusher) {
        split = SIM.crusherSplit;
      } else if (
        unit.stats.style === Style.Goo &&
        unit.kind !== Kind.Gooling &&
        player?.has(Card.SplitSpawn) === true
      ) {
        split = EFFECT.splitCount;
      }
      for (let index = 0; index < split; index += 1) {
        const ling = this.spawn(Kind.Gooling, unit.owner, unit.home, unit);
        const angle = this.random.range(0, Math.PI + Math.PI);
        ling.shift(unit.x - ling.x, unit.y - ling.y);
        ling.push(
          Math.cos(angle) * SIM.burstSpeed,
          Math.sin(angle) * SIM.burstSpeed,
        );
        ling.route(unit.goal);
      }
    }
  }

  private capture(): void {
    for (const base of this.bases) {
      const present = this.units.filter(
        (unit) => distance(unit, base.spec) < SIM.captureRadius,
      );
      const defenders = present.filter(
        (unit) => unit.team === base.team,
      ).length;
      const invaders = present.filter(
        (unit) => unit.team !== base.team && unit.owner !== NEUTRAL,
      );
      const teams = new Set(invaders.map((unit) => unit.team));
      const edge = invaders.length - defenders;
      const defended = base.tower || edge <= 0;
      const goo =
        invaders.filter((unit) => unit.stats.style === Style.Goo).length /
        Math.max(1, invaders.length);
      const pressure =
        teams.size === 1
          ? Math.min(SIM.crowdCap, edge) * (1 + goo * (ECONOMY.gooDrain - 1))
          : 0;
      const leader = invaders[0];
      base.siege(pressure, defended, leader?.owner ?? NEUTRAL);
      if (base.hold > 0 || leader === undefined) {
        continue;
      }
      const loser = this.players[base.owner];
      if (base.spec.site === Board.Site.Hq && loser !== undefined) {
        this.players[leader.owner]?.earn(ECONOMY.hqBounty);
      }
      base.claim(leader.owner, leader.team);
      for (const unit of invaders) {
        if (unit.goal === base.id) {
          unit.settle(base.id);
        }
      }
    }
  }

  private census(): void {
    for (const player of this.players) {
      if (!player.alive) {
        continue;
      }
      const units = this.units.filter((unit) => unit.owner === player.seat);
      const bases = this.bases.filter(
        (base) => base.owner === player.seat,
      ).length;
      player.count(
        units.length,
        units.reduce((sum, unit) => sum + armySize(unit.stats.style), 0),
        bases,
      );
    }
    const teams = new Set(
      this.players
        .filter((player) => player.alive)
        .map((player) => player.team),
    );
    if (teams.size <= 1) {
      this.outcome = { winner: [...teams][0] ?? NEUTRAL };
    }
  }
}
