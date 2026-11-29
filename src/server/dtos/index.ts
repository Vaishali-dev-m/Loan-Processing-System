import type {
  AuditLogEntry,
  LoanApplication,
  LoanNote,
  LoanType,
  Role,
  UserSummary,
} from '../../shared/types.ts';
import type {
  AuditLogEntity,
  LoanApplicationEntity,
  LoanNoteEntity,
  UserEntity,
} from '../entities/index.ts';

export interface ClaimAdminRequestDto {
  email: string;
  fullName: string;
  password: string;
  passcode?: string;
}

export interface RegisterRequestDto {
  email: string;
  fullName: string;
  password: string;
}

export interface LoginRequestDto {
  email: string;
  password: string;
}

export interface CreateLoanRequestDto {
  loanType: LoanType;
  requestedAmountCents: number;
  termMonths: number;
  annualIncomeCents: number;
  existingMonthlyDebtCents: number;
  creditScore: number;
  purpose: string;
  submitImmediately: boolean;
}

export interface UpdateLoanDraftRequestDto {
  loanType?: LoanType;
  requestedAmountCents?: number;
  termMonths?: number;
  annualIncomeCents?: number;
  existingMonthlyDebtCents?: number;
  creditScore?: number;
  purpose?: string;
}

export interface UnderwritingDecisionRequestDto {
  decision: 'APPROVED' | 'REJECTED';
  approvedRateBps?: number;
  decisionNotes: string;
}

export interface CreateUserRequestDto {
  email: string;
  fullName: string;
  role: Role;
  password: string;
}

export interface UpdateUserRequestDto {
  role?: Role;
  isActive?: boolean;
}

export function toUserDto(entity: Omit<UserEntity, 'password_hash'>): UserSummary {
  return {
    id: entity.id,
    email: entity.email,
    fullName: entity.full_name,
    role: entity.role,
    isActive: entity.is_active === 1,
    failedLoginAttempts: entity.failed_login_attempts,
    lockedUntil: entity.locked_until,
    createdAt: entity.created_at,
    updatedAt: entity.updated_at,
  };
}

export function toLoanDto(entity: LoanApplicationEntity): LoanApplication {
  return {
    id: entity.id,
    referenceCode: entity.reference_code,
    applicantId: entity.applicant_id,
    applicantName: entity.applicant_name,
    applicantEmail: entity.applicant_email ?? '',
    loanType: entity.loan_type,
    requestedAmountCents: entity.requested_amount_cents,
    termMonths: entity.term_months,
    annualIncomeCents: entity.annual_income_cents,
    existingMonthlyDebtCents: entity.existing_monthly_debt_cents,
    creditScore: entity.credit_score,
    purpose: entity.purpose,
    status: entity.status,
    kycVerifiedBy: entity.kyc_verified_by,
    kycVerifiedAt: entity.kyc_verified_at,
    assignedOfficerId: entity.assigned_officer_id,
    underwriterId: entity.underwriter_id,
    riskScore: entity.risk_score,
    dtiRatio: entity.dti_ratio,
    approvedRateBps: entity.approved_rate_bps,
    decisionNotes: entity.decision_notes,
    disbursedBy: entity.disbursed_by,
    disbursedAt: entity.disbursed_at,
    createdAt: entity.created_at,
    updatedAt: entity.updated_at,
  };
}

export function toLoanNoteDto(entity: LoanNoteEntity): LoanNote {
  return {
    id: entity.id,
    loanId: entity.loan_id,
    authorId: entity.author_id,
    authorName: entity.author_name,
    authorRole: entity.author_role,
    visibility: entity.visibility,
    content: entity.content,
    createdAt: entity.created_at,
  };
}

export function toAuditLogDto(entity: AuditLogEntity): AuditLogEntry {
  let parsedDetails: Record<string, unknown> = {};
  try {
    parsedDetails = JSON.parse(entity.details) as Record<string, unknown>;
  } catch {
    parsedDetails = {};
  }
  return {
    id: entity.id,
    eventId: entity.event_id,
    actorId: entity.actor_id,
    actorEmail: entity.actor_email,
    actorRole: entity.actor_role,
    action: entity.action,
    resourceType: entity.resource_type,
    resourceId: entity.resource_id,
    outcome: entity.outcome,
    httpStatus: entity.http_status,
    details: parsedDetails,
    ipAddress: entity.ip_address,
    createdAt: entity.created_at,
  };
}
