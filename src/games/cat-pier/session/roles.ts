import { Team, TEAMS } from "#/src/games/cat-pier/game/tuning.ts";

export enum Role {
  Eyes = "eyes",
  PawOne = "paw1",
  PawTwo = "paw2",
}

export const ROLES: readonly Role[] = [Role.Eyes, Role.PawOne, Role.PawTwo];

export interface Seat {
  readonly slot: number;
  readonly team: Team;
  readonly roles: readonly Role[];
}

export type Lineup = Readonly<
  Record<Team, Readonly<Record<Role, number | null>>>
>;

export function laneRole(lane: number): Role {
  return lane === 0 ? Role.PawOne : Role.PawTwo;
}

export function autoSeats(slots: readonly number[]): Seat[] {
  const perTeam = new Map<Team, number[]>(TEAMS.map((team) => [team, []]));
  slots.forEach((slot, index) => {
    const team = TEAMS[index % TEAMS.length] ?? Team.Red;
    perTeam.get(team)?.push(slot);
  });
  const seats: Seat[] = [];
  for (const [team, members] of perTeam) {
    members.forEach((slot, index) => {
      const role = ROLES[index];
      seats.push({ slot, team, roles: role === undefined ? [] : [role] });
    });
  }
  return seats;
}

export function lineup(seats: readonly Seat[]): Lineup {
  const build = (team: Team): Record<Role, number | null> => {
    const members = seats.filter((seat) => seat.team === team);
    const owners: Record<Role, number | null> = {
      [Role.Eyes]: null,
      [Role.PawOne]: null,
      [Role.PawTwo]: null,
    };
    for (const role of ROLES) {
      owners[role] =
        members.find((seat) => seat.roles.includes(role))?.slot ?? null;
    }
    const captain = members[0]?.slot ?? null;
    for (const role of ROLES) {
      owners[role] ??= captain;
    }
    return owners;
  };
  return { [Team.Red]: build(Team.Red), [Team.Blue]: build(Team.Blue) };
}

export function activeTeams(seats: readonly Seat[]): Team[] {
  return TEAMS.filter((team) => seats.some((seat) => seat.team === team));
}

export function rolesOf(
  lineupNow: Lineup,
  slot: number,
): { readonly team: Team | null; readonly roles: Role[] } {
  for (const team of TEAMS) {
    const roles = ROLES.filter((role) => lineupNow[team][role] === slot);
    if (roles.length > 0) {
      return { team, roles };
    }
  }
  return { team: null, roles: [] };
}

export function toggleRole(
  seats: readonly Seat[],
  slot: number,
  team: Team,
  role: Role,
): Seat[] {
  const moved = seats.map((seat) => {
    if (seat.slot === slot) {
      const roles = seat.team === team ? seat.roles : [];
      return {
        slot,
        team,
        roles: roles.includes(role)
          ? roles.filter((r) => r !== role)
          : [...roles, role],
      };
    }
    if (seat.team === team && seat.roles.includes(role)) {
      return { ...seat, roles: seat.roles.filter((r) => r !== role) };
    }
    return seat;
  });
  return moved;
}

export function joinTeam(
  seats: readonly Seat[],
  slot: number,
  team: Team,
): Seat[] {
  return seats.map((seat) =>
    seat.slot === slot && seat.team !== team ? { slot, team, roles: [] } : seat,
  );
}

export function withoutSlot(seats: readonly Seat[], slot: number): Seat[] {
  return seats.filter((seat) => seat.slot !== slot);
}
