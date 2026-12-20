import {
  Phase,
  Sound,
  type Judgement,
  type MatchEvent,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import { Fish, Mode, type Swimmer } from "#/src/games/cat-pier/game/fish.ts";
import { catPosition, type Look } from "#/src/games/cat-pier/game/lake.ts";
import { Cue } from "#/src/games/cat-pier/game/lines.ts";
import { Pier, type Pond } from "#/src/games/cat-pier/game/pier.ts";
import { canBuy, Item } from "#/src/games/cat-pier/game/shop.ts";
import { FEEL, MATCH, Team } from "#/src/games/cat-pier/game/tuning.ts";

export interface Options {
  readonly teams: readonly Team[];
  readonly random: () => number;
  readonly now: () => number;
  readonly emit: (event: MatchEvent) => void;
  readonly windowMs?: number;
}

const RESPAWN_FLOOR = 1;

function rival(team: Team): Team {
  return team === Team.Red ? Team.Blue : Team.Red;
}

export class Match {
  private phaseNow = Phase.Countdown;
  private roundNow = 1;
  private timer: number = MATCH.countdownSeconds;
  private lastId = 0;
  private readonly fish: Fish[] = [];
  private readonly piers: Pier[];
  private readonly swimmer: Swimmer;

  public constructor(private readonly options: Options) {
    const pond: Pond = {
      random: options.random,
      now: options.now,
      windowMs: options.windowMs ?? FEEL.defaultWindowMs,
      emit: options.emit,
      fish: () => this.fish,
      remove: (fish) => {
        const index = this.fish.indexOf(fish);
        if (index >= 0) {
          this.fish.splice(index, 1);
        }
      },
      nextId: () => this.nextId(),
    };
    this.piers = options.teams.map((team) => new Pier(team, pond));
    this.swimmer = {
      random: options.random,
      lights: () =>
        this.piers
          .filter((p) => p.has(Item.FairyLights))
          .map((p) => catPosition(p.team)),
      homes: () => this.piers.map((p) => catPosition(p.team)),
      ripple: (p, size) => {
        options.emit({ type: "ripple", x: p.x, z: p.z, size });
      },
    };
    while (this.fish.length < this.fishTarget()) {
      this.spawn();
    }
  }

  public get phase(): Phase {
    return this.phaseNow;
  }

  public get round(): number {
    return this.roundNow;
  }

  public teams(): Team[] {
    return this.piers.map((p) => p.team);
  }

  public setLook(team: Team, look: Look): void {
    const pier = this.pier(team);
    if (pier !== null) {
      pier.look = look;
    }
  }

  public setAssist(team: Team, assist: boolean): void {
    const pier = this.pier(team);
    if (pier !== null) {
      pier.assist = assist;
    }
  }

  public swipe(team: Team, lane: number, speed: number, at: number): void {
    if (this.phaseNow === Phase.Fishing) {
      this.pier(team)?.swipe(lane, speed, at);
    }
  }

  public tap(team: Team, lane: number, at: number): void {
    if (this.phaseNow === Phase.Fishing) {
      this.pier(team)?.tap(lane, at);
    }
  }

  public judge(team: Team, id: number, judgement: Judgement): void {
    this.pier(team)?.judge(id, judgement);
  }

  public stray(team: Team): void {
    this.pier(team)?.stray();
  }

  public offered(item: Item): boolean {
    return item !== Item.Snowball || this.piers.length > 1;
  }

  public buy(team: Team, item: Item): boolean {
    const pier = this.pier(team);
    if (
      pier === null ||
      this.phaseNow !== Phase.Shop ||
      !this.offered(item) ||
      !canBuy(pier.purse, item)
    ) {
      return false;
    }
    pier.buy(item);
    return true;
  }

  public setReady(team: Team, ready: boolean): void {
    const pier = this.pier(team);
    if (pier !== null && this.phaseNow === Phase.Shop) {
      pier.ready = ready;
    }
  }

  public update(dt: number): void {
    for (const pier of this.piers) {
      pier.runScheduled();
    }
    this.timer -= dt;
    switch (this.phaseNow) {
      case Phase.Countdown:
        if (this.timer <= 0) {
          this.startFishing();
        }
        break;
      case Phase.Fishing:
        for (const pier of this.piers) {
          pier.update(dt);
        }
        if (this.timer <= 0) {
          this.endRound();
        }
        break;
      case Phase.Shop:
        if (this.timer <= 0 || this.piers.every((p) => p.ready)) {
          this.roundNow += 1;
          this.phaseNow = Phase.Countdown;
          this.timer = MATCH.countdownSeconds;
        }
        break;
      case Phase.Over:
        break;
    }
    while (
      this.fish.filter((f) => f.mode !== Mode.Carried).length <
      this.fishTarget() - RESPAWN_FLOOR
    ) {
      this.spawn();
    }
    for (const fish of this.fish) {
      fish.swim(dt);
    }
  }

  public snapshot(): Snapshot {
    return {
      phase: this.phaseNow,
      round: this.roundNow,
      timeLeft: Math.max(0, this.timer),
      piers: this.piers.map((p) => p.view()),
      fish: this.fish.map((f) => ({
        id: f.id,
        species: f.species,
        x: f.x,
        y: f.y,
        z: f.z,
        yaw: f.yaw,
        pitch: f.pitch,
        hooked: f.mode === Mode.Hooked,
      })),
    };
  }

  private nextId(): number {
    this.lastId += 1;
    return this.lastId;
  }

  private pier(team: Team): Pier | null {
    return this.piers.find((p) => p.team === team) ?? null;
  }

  private fishTarget(): number {
    return MATCH.fishPerTeam * Math.max(1, this.piers.length);
  }

  private spawn(): void {
    const home =
      this.piers[Math.floor(this.options.random() * this.piers.length)]?.team ??
      Team.Red;
    this.fish.push(new Fish(this.nextId(), this.swimmer, catPosition(home)));
  }

  private startFishing(): void {
    this.phaseNow = Phase.Fishing;
    this.timer = MATCH.roundSeconds;
    this.options.emit({ type: "sfx", team: null, sound: Sound.Bell });
    for (const pier of this.piers) {
      pier.ready = false;
      pier.lastSpeech = this.options.now();
      pier.say(Cue.Start, true);
    }
    for (const pier of this.piers) {
      const target = this.pier(rival(pier.team));
      if (pier.snowballs > 0 && target !== null) {
        this.options.emit({
          type: "snow",
          team: target.team,
          seconds: FEEL.snowSeconds * pier.snowballs,
        });
        target.sayLater(Cue.Snowed);
      }
      pier.snowballs = 0;
    }
  }

  private endRound(): void {
    for (const pier of this.piers) {
      pier.reset();
      pier.ready = false;
    }
    if (this.roundNow < MATCH.rounds) {
      this.phaseNow = Phase.Shop;
      this.timer = MATCH.shopSeconds;
      for (const pier of this.piers) {
        pier.say(this.standing(pier) ?? Cue.Shopping, true);
      }
      return;
    }
    this.phaseNow = Phase.Over;
    this.timer = 0;
    this.options.emit({ type: "sfx", team: null, sound: Sound.Bell });
    for (const pier of this.piers) {
      pier.say(this.standing(pier) ?? Cue.Won, true);
    }
  }

  private standing(pier: Pier): Cue | null {
    const other = this.pier(rival(pier.team));
    if (other === null) {
      return null;
    }
    if (pier.score === other.score) {
      return Cue.Tie;
    }
    if (pier.score < other.score) {
      return Cue.Behind;
    }
    return this.phaseNow === Phase.Over ? Cue.Won : Cue.Lead;
  }
}
