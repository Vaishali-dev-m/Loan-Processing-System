import { getDb } from '../config/databaseConfig.ts';
import type { SessionEntity } from '../entities/index.ts';

export const sessionRepository = {
  create(input: {
    id: string;
    userId: string;
    expiresAt: string;
    ipAddress: string;
    userAgent: string;
    now: string;
  }): void {
    getDb()
      .prepare(
        `INSERT INTO sessions (id, user_id, expires_at, revoked_at, ip_address, user_agent, created_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?)`
      )
      .run(
        input.id,
        input.userId,
        input.expiresAt,
        input.ipAddress,
        input.userAgent,
        input.now
      );
  },

  findByIdAndUser(sessionId: string, userId: string): SessionEntity | undefined {
    return getDb()
      .prepare(
        `SELECT id, user_id, expires_at, revoked_at, ip_address, user_agent, created_at
         FROM sessions
         WHERE id = ? AND user_id = ?`
      )
      .get(sessionId, userId) as unknown as SessionEntity | undefined;
  },

  revokeById(sessionId: string, now: string): void {
    getDb()
      .prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`)
      .run(now, sessionId);
  },

  revokeAllActiveForUser(userId: string, now: string): void {
    getDb()
      .prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`)
      .run(now, userId);
  },

  purgeExpiredAndStale(nowIso: string, revokedBeforeIso: string): number {
    const result = getDb()
      .prepare(
        `DELETE FROM sessions
         WHERE expires_at <= ?
            OR (revoked_at IS NOT NULL AND revoked_at <= ?)`
      )
      .run(nowIso, revokedBeforeIso);
    return Number(result.changes ?? 0);
  },
};
