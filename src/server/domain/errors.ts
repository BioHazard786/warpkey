// One small hierarchy of domain errors; keeping them together is the point.
/* eslint-disable max-classes-per-file */
export class DomainError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export class ForbiddenError extends DomainError {
  override name = "ForbiddenError";
  constructor(message = "You don't have permission to do that.") {
    super("FORBIDDEN", message);
  }
}

export class NotFoundError extends DomainError {
  override name = "NotFoundError";
  constructor(message = "Not found.") {
    super("NOT_FOUND", message);
  }
}

export class ConflictError extends DomainError {
  override name = "ConflictError";
  constructor(message = "That already exists.") {
    super("CONFLICT", message);
  }
}

export class InvalidInputError extends DomainError {
  override name = "InvalidInputError";
  constructor(message = "Invalid input.") {
    super("INVALID_INPUT", message);
  }
}

export class InvalidLinkError extends DomainError {
  override name = "InvalidLinkError";
  constructor(message = "This link is invalid or has expired.") {
    super("INVALID_LINK", message);
  }
}
