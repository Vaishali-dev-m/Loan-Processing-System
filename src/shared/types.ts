export const ROLES = [
  'APPLICANT',
  'LOAN_OFFICER',
  'UNDERWRITER',
  'AUDITOR',
  'ADMIN',
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'loan:create',
  'loan:read:own',
  'loan:read:all',
  'loan:update:own_draft',
  'loan:submit:own',
  'loan:withdraw:own',
  'loan:verify_kyc',
  'loan:request_info',
  'loan:start_underwriting',
  'loan:approve_reject',
  'loan:disburse',
  'loan:note:internal',
  'loan:note:applicant',
  'user:read',
  'user:create',
  'user:update_role',
  'user:toggle_active',
  'audit:read',
  'rbac:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const LOAN_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'KYC_VERIFIED',
  'UNDERWRITING',
  'INFO_REQUESTED',
  'APPROVED',
  'REJECTED',
  'DISBURSED',
  'WITHDRAWN',
] as const;

export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const LOAN_TYPES = [
  'MORTGAGE',
  'COMMERCIAL',
  'PERSONAL',
  'EQUIPMENT',
] as const;

export type LoanType = (typeof LOAN_TYPES)[number];

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: UserSummary;
  permissions: Permission[];
}

export interface BootstrapStatusResponse {
  needsAdminClaim: boolean;
  passcodeRequired: boolean;
}

export interface LoanNote {
  id: string;
  loanId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  visibility: 'INTERNAL' | 'APPLICANT';
  content: string;
  createdAt: string;
}

export interface LoanApplication {
  id: string;
  referenceCode: string;
  applicantId: string;
  applicantName: string;
  applicantEmail: string;
  loanType: LoanType;
  requestedAmountCents: number;
  termMonths: number;
  annualIncomeCents: number;
  existingMonthlyDebtCents: number;
  creditScore: number;
  purpose: string;
  status: LoanStatus;
  kycVerifiedBy: string | null;
  kycVerifiedAt: string | null;
  assignedOfficerId: string | null;
  underwriterId: string | null;
  riskScore: number | null;
  dtiRatio: number;
  approvedRateBps: number | null;
  decisionNotes: string | null;
  disbursedBy: string | null;
  disbursedAt: string | null;
  createdAt: string;
  updatedAt: string;
  notes?: LoanNote[];
}

export interface AuditLogEntry {
  id: number;
  eventId: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  httpStatus: number;
  details: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface RoleMetadata {
  role: Role;
  label: string;
  summary: string;
  separationOfDutiesNote: string;
  permissions: Permission[];
}

export interface RbacMatrixResponse {
  roles: RoleMetadata[];
  allPermissions: Permission[];
  workflowTransitions: Array<{
    from: LoanStatus;
    to: LoanStatus;
    requiredPermission: Permission;
    separationOfDuties: boolean;
  }>;
}
