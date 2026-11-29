import { z } from 'zod';
import { LOAN_STATUSES, LOAN_TYPES, ROLES } from '../../shared/types.ts';

export const passwordPolicySchema = z
  .string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password cannot exceed 128 characters.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.');

export const claimAdminSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  password: passwordPolicySchema,
  passcode: z.string().optional(),
});

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  password: passwordPolicySchema,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const createLoanSchema = z.object({
  loanType: z.enum(LOAN_TYPES),
  requestedAmountCents: z
    .number()
    .int()
    .min(100_000, 'Minimum loan amount is $1,000.')
    .max(1_000_000_000),
  termMonths: z.number().int().min(6).max(360),
  annualIncomeCents: z
    .number()
    .int()
    .min(1_000_000, 'Annual income must be at least $10,000.')
    .max(10_000_000_000),
  existingMonthlyDebtCents: z.number().int().min(0).max(500_000_000),
  creditScore: z.number().int().min(300).max(850),
  purpose: z
    .string()
    .trim()
    .min(8, 'Describe the loan purpose (at least 8 characters).')
    .max(500),
  submitImmediately: z.boolean().optional().default(true),
});

export const updateLoanDraftSchema = z.object({
  loanType: z.enum(LOAN_TYPES).optional(),
  requestedAmountCents: z.number().int().min(100_000).max(1_000_000_000).optional(),
  termMonths: z.number().int().min(6).max(360).optional(),
  annualIncomeCents: z.number().int().min(1_000_000).max(10_000_000_000).optional(),
  existingMonthlyDebtCents: z.number().int().min(0).max(500_000_000).optional(),
  creditScore: z.number().int().min(300).max(850).optional(),
  purpose: z.string().trim().min(8).max(500).optional(),
});

export const requestInfoSchema = z.object({
  message: z
    .string()
    .trim()
    .min(5, 'Provide clear instructions for the applicant.')
    .max(1000),
});

export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    approvedRateBps: z.number().int().min(150).max(3600).optional(),
    decisionNotes: z
      .string()
      .trim()
      .min(5, 'Underwriting rationale is required.')
      .max(1000),
  })
  .refine(
    (data) => data.decision !== 'APPROVED' || typeof data.approvedRateBps === 'number',
    {
      message: 'Approved loans require an approved interest rate (in basis points).',
      path: ['approvedRateBps'],
    }
  );

export const noteSchema = z.object({
  visibility: z.enum(['INTERNAL', 'APPLICANT']),
  content: z.string().trim().min(2).max(1000),
});

export const loanFilterQuerySchema = z.object({
  status: z.enum(LOAN_STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  fullName: z.string().trim().min(2).max(100),
  role: z.enum(ROLES),
  password: passwordPolicySchema,
});

export const updateUserSchema = z.object({
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const auditFilterQuerySchema = z.object({
  outcome: z.enum(['SUCCESS', 'DENIED', 'ERROR']).optional(),
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(10).max(250).optional().default(100),
});
