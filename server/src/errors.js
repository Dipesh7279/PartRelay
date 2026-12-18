export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function ensure(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}
