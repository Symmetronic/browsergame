export enum Failure {
  RoomTaken = "room-taken",
  RoomNotFound = "room-not-found",
  Unreachable = "unreachable",
}

export class NetworkError extends Error {
  public readonly failure: Failure;

  public constructor(failure: Failure) {
    super(failure);
    this.failure = failure;
  }
}
