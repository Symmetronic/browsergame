export enum Failure {
  RoomTaken = "room-taken",
  RoomNotFound = "room-not-found",
  Unreachable = "unreachable",
  NoPath = "no-path",
}

export class NetworkError extends Error {
  public readonly failure: Failure;
  public readonly detail: string | null;

  public constructor(failure: Failure, detail: string | null = null) {
    super(failure);
    this.failure = failure;
    this.detail = detail;
  }
}
