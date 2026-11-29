import crypto from 'node:crypto';
import type { Role } from '../../shared/types.ts';
import { getDb } from '../config/databaseConfig.ts';
import type { UserEntity } from '../entities/index.ts';

export type PublicUserEntity = Omit<UserEntity, 'password_hash'>;

const PUBLIC_COLUMNS = `id, email, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at`;

export const userRepository = {
  countAdmins(): number {
    const row = getDb()
      .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'ADMIN'`)
      .get() as { count: number };
    return row?.count ?? 0;
  },

  countActiveAdmins(): number {
    const row = getDb()
      .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'ADMIN' AND is_active = 1`)
      .get() as { count: number };
    return row?.count ?? 0;
  },

  findPublicById(id: string): PublicUserEntity | undefined {
    return getDb()
      .prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`)
      .get(id) as unknown as PublicUserEntity | undefined;
  },

  findAuthByEmail(email: string): UserEntity | undefined {
    return getDb()
      .prepare(`SELECT * FROM users WHERE email = ?`)
      .get(email) as unknown as UserEntity | undefined;
  },

  existsByEmail(email: string): boolean {
    const row = getDb()
      .prepare(`SELECT id FROM users WHERE email = ?`)
      .get(email) as { id: string } | undefined;
    return Boolean(row);
  },

  findAllPublic(): PublicUserEntity[] {
    return getDb()
      .prepare(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY created_at ASC`)
      .all() as unknown as PublicUserEntity[];
  },

  create(input: {
    email: string;
    fullName: string;
    passwordHash: string;
    role: Role;
    now: string;
  }): PublicUserEntity {
    const id = crypto.randomUUID();
    getDb()
      .prepare(
        `INSERT INTO users (
          id, email, full_name, password_hash, role, is_active,
          failed_login_attempts, locked_until, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 0, NULL, ?, ?)`
      )
      .run(id, input.email, input.fullName, input.passwordHash, input.role, input.now, input.now);

    return this.findPublicById(id)!;
  },

  recordFailedAttempt(id: string, attempts: number, lockedUntil: string | null, now: string): void {
    getDb()
      .prepare(
        `UPDATE users
         SET failed_login_attempts = ?, locked_until = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(attempts, lockedUntil, now, id);
  },

  resetLoginFailures(id: string, now: string): void {
    getDb()
      .prepare(
        `UPDATE users
         SET failed_login_attempts = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
      )
      .run(now, id);
  },

  updateAccess(id: string, role: Role, isActive: number, now: string): PublicUserEntity {
    getDb()
      .prepare(`UPDATE users SET role = ?, is_active = ?, updated_at = ? WHERE id = ?`)
      .run(role, isActive, now, id);
    return this.findPublicById(id)!;
  },

  clearExpiredLockouts(nowIso: string): number {
    const result = getDb()
      .prepare(
        `UPDATE users
         SET locked_until = NULL, failed_login_attempts = 0, updated_at = ?
         WHERE locked_until IS NOT NULL AND locked_until <= ?`
      )
      .run(nowIso, nowIso);
    return Number(result.changes ?? 0);
  },
};
