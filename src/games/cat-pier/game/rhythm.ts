import { Judgement, type Note } from "#/src/games/cat-pier/game/events.ts";

export enum Grade {
  Perfect = "perfect",
  Good = "good",
  Miss = "miss",
  Stray = "stray",
}

export interface Judged {
  readonly id: number;
  readonly lane: number;
  readonly grade: Grade;
  readonly judgement: Judgement | null;
}

export interface LaneNote extends Note {
  readonly grade: Grade | null;
  readonly judgedAt: number;
}

const PERFECT_SHARE = 0.4;
const FADE_MS = 400;

export class Rhythm {
  private notes: LaneNote[] = [];

  public constructor(private readonly windowMs: number) {}

  public load(notes: readonly Note[], lanes: readonly number[]): void {
    this.notes = notes
      .filter((n) => lanes.includes(n.lane))
      .map((n) => ({ ...n, grade: null, judgedAt: 0 }));
  }

  public stop(): void {
    this.notes = [];
  }

  public active(lane: number): boolean {
    return this.notes.some((n) => n.lane === lane && n.grade === null);
  }

  public visible(): readonly LaneNote[] {
    return this.notes;
  }

  public tap(lane: number, at: number): Judged {
    let best: LaneNote | null = null;
    let bestDistance = Infinity;
    for (const note of this.notes) {
      const distance = Math.abs(at - note.at);
      if (
        note.lane === lane &&
        note.grade === null &&
        distance < bestDistance
      ) {
        best = note;
        bestDistance = distance;
      }
    }
    if (best === null || bestDistance > this.windowMs) {
      return { id: 0, lane, grade: Grade.Stray, judgement: null };
    }
    const grade =
      bestDistance <= this.windowMs * PERFECT_SHARE
        ? Grade.Perfect
        : Grade.Good;
    this.mark(best.id, grade, at);
    return { id: best.id, lane, grade, judgement: Judgement.Hit };
  }

  public expire(now: number): Judged[] {
    const missed: Judged[] = [];
    for (const note of this.notes) {
      if (note.grade === null && now > note.at + this.windowMs) {
        missed.push({
          id: note.id,
          lane: note.lane,
          grade: Grade.Miss,
          judgement: Judgement.Miss,
        });
      }
    }
    for (const miss of missed) {
      this.mark(miss.id, Grade.Miss, now);
    }
    this.notes = this.notes.filter(
      (n) => n.grade === null || now - n.judgedAt < FADE_MS,
    );
    return missed;
  }

  private mark(id: number, grade: Grade, at: number): void {
    this.notes = this.notes.map((n) =>
      n.id === id ? { ...n, grade, judgedAt: at } : n,
    );
  }
}
