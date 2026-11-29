import type { Request } from 'express';

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function extractUserAgent(req: Request): string {
  const raw = req.headers['user-agent'];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.slice(0, 200) : 'unknown';
}
