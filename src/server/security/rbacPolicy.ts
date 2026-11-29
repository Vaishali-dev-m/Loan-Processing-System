import type { Permission, RbacMatrixResponse, Role, RoleMetadata } from '../../shared/types.ts';
import { PERMISSIONS } from '../../shared/types.ts';

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  APPLICANT: [
    'loan:create',
    'loan:read:own',
    'loan:update:own_draft',
    'loan:submit:own',
    'loan:withdraw:own',
    'loan:note:applicant',
    'rbac:read',
  ],
  LOAN_OFFICER: [
    'loan:read:all',
    'loan:verify_kyc',
    'loan:request_info',
    'loan:start_underwriting',
    'loan:note:internal',
    'loan:note:applicant',
    'rbac:read',
  ],
  UNDERWRITER: [
    'loan:read:all',
    'loan:request_info',
    'loan:approve_reject',
    'loan:note:internal',
    'loan:note:applicant',
    'rbac:read',
  ],
  AUDITOR: [
    'loan:read:all',
    'audit:read',
    'rbac:read',
  ],
  ADMIN: [
    'loan:read:all',
    'loan:disburse',
    'loan:note:internal',
    'user:read',
    'user:create',
    'user:update_role',
    'user:toggle_active',
    'audit:read',
    'rbac:read',
  ],
};

export const ROLE_METADATA: RoleMetadata[] = [
  {
    role: 'APPLICANT',
    label: 'Applicant',
    summary: 'Creates, edits, submits, and withdraws personal or business loan applications.',
    separationOfDutiesNote: 'Scoped strictly to own applications; cannot read internal underwriting notes or other applicants.',
    permissions: [...ROLE_PERMISSIONS.APPLICANT],
  },
  {
    role: 'LOAN_OFFICER',
    label: 'Loan Officer',
    summary: 'Performs KYC verification, requests missing documents, and advances files to underwriting.',
    separationOfDutiesNote: 'Cannot approve/reject credit decisions or disburse funds; blocked from processing own applications.',
    permissions: [...ROLE_PERMISSIONS.LOAN_OFFICER],
  },
  {
    role: 'UNDERWRITER',
    label: 'Credit Underwriter',
    summary: 'Evaluates DTI and credit risk scores and issues binding approval or rejection decisions.',
    separationOfDutiesNote: 'Cannot verify initial KYC, disburse funds, or manage user roles; blocked from own applications.',
    permissions: [...ROLE_PERMISSIONS.UNDERWRITER],
  },
  {
    role: 'AUDITOR',
    label: 'Compliance Auditor',
    summary: 'Read-only oversight of all loan files and immutable security audit trail.',
    separationOfDutiesNote: 'Zero write or state-transition permissions across loans and user accounts.',
    permissions: [...ROLE_PERMISSIONS.AUDITOR],
  },
  {
    role: 'ADMIN',
    label: 'System Administrator',
    summary: 'Manages staff roles, account activation, audit oversight, and final fund disbursement.',
    separationOfDutiesNote: 'Cannot approve credit underwriting decisions; role changes revoke target sessions immediately.',
    permissions: [...ROLE_PERMISSIONS.ADMIN],
  },
];

export function getPermissionsForRole(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getRbacMatrixPayload(): RbacMatrixResponse {
  return {
    roles: ROLE_METADATA,
    allPermissions: [...PERMISSIONS],
    workflowTransitions: [
      { from: 'DRAFT', to: 'SUBMITTED', requiredPermission: 'loan:submit:own', separationOfDuties: false },
      { from: 'INFO_REQUESTED', to: 'SUBMITTED', requiredPermission: 'loan:submit:own', separationOfDuties: false },
      { from: 'SUBMITTED', to: 'KYC_VERIFIED', requiredPermission: 'loan:verify_kyc', separationOfDuties: true },
      { from: 'SUBMITTED', to: 'INFO_REQUESTED', requiredPermission: 'loan:request_info', separationOfDuties: true },
      { from: 'KYC_VERIFIED', to: 'UNDERWRITING', requiredPermission: 'loan:start_underwriting', separationOfDuties: true },
      { from: 'KYC_VERIFIED', to: 'INFO_REQUESTED', requiredPermission: 'loan:request_info', separationOfDuties: true },
      { from: 'UNDERWRITING', to: 'INFO_REQUESTED', requiredPermission: 'loan:request_info', separationOfDuties: true },
      { from: 'UNDERWRITING', to: 'APPROVED', requiredPermission: 'loan:approve_reject', separationOfDuties: true },
      { from: 'UNDERWRITING', to: 'REJECTED', requiredPermission: 'loan:approve_reject', separationOfDuties: true },
      { from: 'APPROVED', to: 'DISBURSED', requiredPermission: 'loan:disburse', separationOfDuties: true },
    ],
  };
}
