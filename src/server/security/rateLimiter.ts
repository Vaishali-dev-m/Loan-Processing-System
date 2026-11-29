import type { NextFunction, Request, Response } from 'express';
import { appConfig } from '../config/appConfig.ts';
import { TooManyRequestsException } from '../exceptions/AppException.ts';
import { getClientIp } from '../utils/networkUtil.ts';

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, number[]>();

  return (req: Request, _res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (buckets.get(ip) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      next(
        new TooManyRequestsException(
          'Too many authentication attempts. Please wait before retrying.'
        )
      );
      return;
    }

    recent.push(now);
    buckets.set(ip, recent);
    next();
  };
}

export const authRateLimiter = createRateLimiter({
  windowMs: appConfig.security.authRateLimitWindowMs,
  maxRequests: appConfig.security.authRateLimitMaxRequests,
});
