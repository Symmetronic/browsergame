const INCREMENT = 0x6d2b79f5;
const SHIFT_A = 15;
const SHIFT_B = 7;
const SHIFT_C = 14;
const MIX = 61;
const RANGE = 4294967296;

export class Random {
  public constructor(private state: number) {}

  public next(): number {
    this.state = (this.state + INCREMENT) | 0;
    let value = Math.imul(
      this.state ^ (this.state >>> SHIFT_A),
      1 | this.state,
    );
    value =
      (value + Math.imul(value ^ (value >>> SHIFT_B), MIX | value)) ^ value;
    return ((value ^ (value >>> SHIFT_C)) >>> 0) / RANGE;
  }

  public range(low: number, high: number): number {
    return low + this.next() * (high - low);
  }

  public int(count: number): number {
    return Math.floor(this.next() * count);
  }

  public chance(probability: number): boolean {
    return this.next() < probability;
  }
}
