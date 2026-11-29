import crypto from 'node:crypto';

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export const appConfig = {
  port: 3000,
  jsonBodyLimit: '256kb',
  security: {
    jwtTtlSeconds: 7200,
    maxFailedLoginAttempts: 5,
    lockoutDurationMs: 15 * 60 * 1000,
    authRateLimitWindowMs: 15 * 60 * 1000,
    authRateLimitMaxRequests: 30,
    scryptParams: {
      N: 16384,
      r: 8,
      p: 1,
      keyLength: 64,
    },
    getSigningSecret(): string {
      const configured = process.env.SESSION_SECRET?.trim();
      return configured && configured.length >= 16 ? configured : RUNTIME_FALLBACK_SECRET;
    },
    getAdminPasscode(): string | null {
      const configured = process.env.ADMIN_PASSCODE?.trim();
      return configured && configured.length > 0 ? configured : null;
    },
  },
  scheduler: {
    maintenanceIntervalMs: 60 * 1000,
    revokedSessionRetentionMs: 7 * 24 * 60 * 60 * 1000,
    underwritingSlaHours: 48,
  },
  getAllowedOrigins(hostHeader?: string): Set<string> {
    const allowed = new Set<string>([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    if (process.env.APP_URL) {
      try {
        allowed.add(new URL(process.env.APP_URL).origin);
      } catch {
        // Ignore malformed APP_URL
      }
    }
    if (hostHeader) {
      allowed.add(`https://${hostHeader}`);
      allowed.add(`http://${hostHeader}`);
    }
    return allowed;
  },
} as const;
