import type { LoanStatus, LoanType, Role } from '../../shared/types.ts';

export interface UserEntity {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: Role;
  is_active: number;
  failed_login_attempts: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionEntity {
  id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
  ip_address: string;
  user_agent: string;
  created_at: string;
}

export interface LoanApplicationEntity {
  id: string;
  reference_code: string;
  applicant_id: string;
  applicant_name: string;
  applicant_email?: string;
  loan_type: LoanType;
  requested_amount_cents: number;
  term_months: number;
  annual_income_cents: number;
  existing_monthly_debt_cents: number;
  credit_score: number;
  purpose: string;
  status: LoanStatus;
  kyc_verified_by: string | null;
  kyc_verified_at: string | null;
  assigned_officer_id: string | null;
  underwriter_id: string | null;
  risk_score: number | null;
  dti_ratio: number;
  approved_rate_bps: number | null;
  decision_notes: string | null;
  disbursed_by: string | null;
  disbursed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanNoteEntity {
  id: string;
  loan_id: string;
  author_id: string;
  author_name: string;
  author_role: Role;
  visibility: 'INTERNAL' | 'APPLICANT';
  content: string;
  created_at: string;
}

export interface AuditLogEntity {
  id: number;
  event_id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  http_status: number;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface SystemConfigEntity {
  key: string;
  value: string;
  updated_at: string;
}
