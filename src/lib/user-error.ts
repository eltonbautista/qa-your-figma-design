/** An error whose message is written for the visitor and is safe to send to the browser. */
export class UserFacingError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'UserFacingError';
  }
}
