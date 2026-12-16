export enum Site {
  Hq = "hq",
  Outpost = "outpost",
  Inner = "inner",
  Core = "core",
}

export interface BaseSpec {
  readonly id: number;
  readonly site: Site;
  readonly x: number;
  readonly y: number;
  readonly seat: number | null;
  readonly income: number;
  readonly garrison: number;
}

export interface Layout {
  readonly size: number;
  readonly bases: readonly BaseSpec[];
  readonly lanes: readonly (readonly [number, number])[];
  readonly neighbors: readonly (readonly number[])[];
}

const GEOMETRY = {
  minRadius: 680,
  radiusPerSeat: 200,
  innerShare: 0.52,
  margin: 420,
} as const;

const INCOME: Readonly<Record<Site, number>> = {
  [Site.Hq]: 4,
  [Site.Outpost]: 2,
  [Site.Inner]: 2.5,
  [Site.Core]: 6,
};

const NEUTRAL_GARRISON: Readonly<Record<Site, number>> = {
  [Site.Hq]: 0,
  [Site.Outpost]: 4,
  [Site.Inner]: 6,
  [Site.Core]: 12,
};

function radiusFor(seats: number): number {
  return Math.max(GEOMETRY.minRadius, seats * GEOMETRY.radiusPerSeat);
}

export function build(seats: number): Layout {
  const radius = radiusFor(seats);
  const center = radius + GEOMETRY.margin;
  const bases: BaseSpec[] = [];
  const lanes: [number, number][] = [];
  const add = (
    site: Site,
    angle: number,
    distance: number,
    seat: number | null,
  ): number => {
    const id = bases.length;
    bases.push({
      id,
      site,
      x: center + Math.cos(angle) * distance,
      y: center + Math.sin(angle) * distance,
      seat,
      income: INCOME[site],
      garrison: NEUTRAL_GARRISON[site],
    });
    return id;
  };
  const turn = (Math.PI * (1 + 1)) / seats;
  const start = -Math.PI / (1 + 1);
  const core = add(Site.Core, 0, 0, null);
  const hqs: number[] = [];
  const outposts: number[] = [];
  const inners: number[] = [];
  for (let seat = 0; seat < seats; seat += 1) {
    const angle = start + seat * turn;
    hqs.push(add(Site.Hq, angle, radius, seat));
    outposts.push(add(Site.Outpost, angle + turn / (1 + 1), radius, null));
    inners.push(add(Site.Inner, angle, radius * GEOMETRY.innerShare, null));
  }
  for (let seat = 0; seat < seats; seat += 1) {
    const next = (seat + 1) % seats;
    const hq = hqs[seat] ?? core;
    const outpost = outposts[seat] ?? core;
    const inner = inners[seat] ?? core;
    lanes.push(
      [hq, outpost],
      [outpost, hqs[next] ?? core],
      [hq, inner],
      [inner, core],
    );
  }
  const neighbors = bases.map((base) =>
    lanes.flatMap(([a, b]) => {
      if (a === base.id) {
        return [b];
      }
      return b === base.id ? [a] : [];
    }),
  );
  return { size: center * (1 + 1), bases, lanes, neighbors };
}

export function nextHop(
  layout: Layout,
  from: number,
  isGoal: (base: number) => boolean,
): number | null {
  const previous = new Map<number, number>([[from, from]]);
  const queue = [from];
  for (const current of queue) {
    if (current !== from && isGoal(current)) {
      let step = current;
      while ((previous.get(step) ?? from) !== from) {
        step = previous.get(step) ?? from;
      }
      return step;
    }
    for (const neighbor of layout.neighbors[current] ?? []) {
      if (!previous.has(neighbor)) {
        previous.set(neighbor, current);
        queue.push(neighbor);
      }
    }
  }
  return null;
}
