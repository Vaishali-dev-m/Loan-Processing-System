import { getDb } from '../config/databaseConfig.ts';

export const systemConfigRepository = {
  set(key: string, value: string, now: string): void {
    getDb()
      .prepare(
        `INSERT INTO system_config (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, now);
  },

  get(key: string): string | null {
    const row = getDb()
      .prepare(`SELECT value FROM system_config WHERE key = ?`)
      .get(key) as { value: string } | undefined;
    return row?.value ?? null;
  },
};
