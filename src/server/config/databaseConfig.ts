import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function initializeDatabase(customPath?: string): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const targetPath =
    customPath ??
    process.env.LOAN_CORE_DB_PATH ??
    path.resolve(process.cwd(), 'data', 'loan_core.db');

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('APPLICANT', 'LOAN_OFFICER', 'UNDERWRITER', 'AUDITOR', 'ADMIN')),
      is_active INTEGER NOT NULL DEFAULT 1,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT NULL,
      ip_address TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS loan_applications (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      applicant_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      loan_type TEXT NOT NULL CHECK (loan_type IN ('MORTGAGE', 'COMMERCIAL', 'PERSONAL', 'EQUIPMENT')),
      requested_amount_cents INTEGER NOT NULL,
      term_months INTEGER NOT NULL,
      annual_income_cents INTEGER NOT NULL,
      existing_monthly_debt_cents INTEGER NOT NULL,
      credit_score INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'KYC_VERIFIED', 'UNDERWRITING', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'DISBURSED', 'WITHDRAWN')),
      kyc_verified_by TEXT NULL,
      kyc_verified_at TEXT NULL,
      assigned_officer_id TEXT NULL,
      underwriter_id TEXT NULL,
      risk_score INTEGER NULL,
      dti_ratio REAL NOT NULL,
      approved_rate_bps INTEGER NULL,
      decision_notes TEXT NULL,
      disbursed_by TEXT NULL,
      disbursed_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (applicant_id) REFERENCES users(id),
      FOREIGN KEY (kyc_verified_by) REFERENCES users(id),
      FOREIGN KEY (assigned_officer_id) REFERENCES users(id),
      FOREIGN KEY (underwriter_id) REFERENCES users(id),
      FOREIGN KEY (disbursed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS loan_notes (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('INTERNAL', 'APPLICANT')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (loan_id) REFERENCES loan_applications(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      actor_id TEXT NULL,
      actor_email TEXT NULL,
      actor_role TEXT NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'ERROR')),
      http_status INTEGER NOT NULL,
      details TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_loans_applicant ON loan_applications(applicant_id);
    CREATE INDEX IF NOT EXISTS idx_loans_status ON loan_applications(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_outcome ON audit_logs(outcome);
  `);

  dbInstance = db;
  return db;
}

export function getDb(): DatabaseSync {
  return dbInstance ?? initializeDatabase();
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
