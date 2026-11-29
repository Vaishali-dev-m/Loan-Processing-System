export class AppException extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestException extends AppException {
  constructor(message: string, details?: Record<string, unknown>) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class ValidationException extends AppException {
  constructor(message: string, details?: Record<string, unknown>) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedException extends AppException {
  constructor(message = 'Authentication required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenException extends AppException {
  constructor(message = 'Access denied.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundException extends AppException {
  constructor(message = 'Resource not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictException extends AppException {
  constructor(message: string) {
    super(409, 'CONFLICT', message);
  }
}

export class LockedException extends AppException {
  constructor(message: string) {
    super(423, 'ACCOUNT_LOCKED', message);
  }
}

export class TooManyRequestsException extends AppException {
  constructor(message = 'Too many requests. Please wait before retrying.') {
    super(429, 'TOO_MANY_REQUESTS', message);
  }
}
