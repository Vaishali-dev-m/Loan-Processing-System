import type { NextFunction, Request, Response } from 'express';
import { appConfig } from '../config/appConfig.ts';
import { ForbiddenException } from '../exceptions/AppException.ts';

export function corsFilter(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin) {
    const allowedOrigins = appConfig.getAllowedOrigins(req.headers.host);
    if (allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    } else {
      next(new ForbiddenException('Origin not allowed.'));
      return;
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}
