/** A rule was broken. The code is for programs, the message is for people and the AI. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409,
  ) {
    super(message);
  }
}
