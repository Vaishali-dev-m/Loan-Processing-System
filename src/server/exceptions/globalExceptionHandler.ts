import type { NextFunction, Request, Response } from 'express';
import { AppException } from './AppException.ts';

export function globalExceptionHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppException) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // Handle malformed JSON bodies cleanly as 400 Bad Request
  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({
      error: 'Malformed JSON request payload.',
      code: 'MALFORMED_JSON',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  console.error('Unhandled backend exception:', err);
  res.status(500).json({
    error: 'Internal server error.',
    code: 'INTERNAL_SERVER_ERROR',
    timestamp: new Date().toISOString(),
  });
}
