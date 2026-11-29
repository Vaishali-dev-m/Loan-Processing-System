import crypto from 'node:crypto';
import type { Role } from '../../shared/types.ts';
import { getDb } from '../config/databaseConfig.ts';
import type { AuditLogEntity } from '../entities/index.ts';

export interface WriteAuditInput {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  httpStatus: number;
  details?: Record<string, unknown>;
  ipAddress: string;
}

export const auditLogRepository = {
  append(entry: WriteAuditInput): void {
    getDb()
      .prepare(
        `INSERT INTO audit_logs (
          event_id, actor_id, actor_email, actor_role, action,
          resource_type, resource_id, outcome, http_status, details, ip_address, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        entry.actorId ?? null,
        entry.actorEmail ?? null,
        entry.actorRole ?? null,
        entry.action,
        entry.resourceType,
        entry.resourceId ?? null,
        entry.outcome,
        entry.httpStatus,
        JSON.stringify(entry.details ?? {}),
        entry.ipAddress,
        new Date().toISOString()
      );
  },

  findFiltered(filters: {
    outcome?: 'SUCCESS' | 'DENIED' | 'ERROR';
    role?: Role;
    search?: string;
    limit: number;
  }): AuditLogEntity[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filters.outcome) {
      conditions.push('outcome = ?');
      params.push(filters.outcome);
    }
    if (filters.role) {
      conditions.push('actor_role = ?');
      params.push(filters.role);
    }
    if (filters.search && filters.search.length > 0) {
      conditions.push('(action LIKE ? OR actor_email LIKE ? OR resource_id LIKE ?)');
      const pattern = `%${filters.search}%`;
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return getDb()
      .prepare(
        `SELECT * FROM audit_logs
         ${whereClause}
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(...params, filters.limit) as unknown as AuditLogEntity[];
  },
};
