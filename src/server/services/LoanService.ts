import type { LoanApplication, LoanNote, LoanStatus, UserSummary } from '../../shared/types.ts';
import { runInTransaction } from '../config/databaseConfig.ts';
import {
  toLoanDto,
  toLoanNoteDto,
  type CreateLoanRequestDto,
  type UnderwritingDecisionRequestDto,
  type UpdateLoanDraftRequestDto,
} from '../dtos/index.ts';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../exceptions/AppException.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { loanRepository } from '../repositories/LoanRepository.ts';
import { assertSeparationOfDuties } from '../security/rbacGuard.ts';
import { hasPermission } from '../security/rbacPolicy.ts';
import {
  calculateDtiRatio,
  computeRiskScore,
  generateLoanReference,
} from '../utils/financialUtil.ts';

export const loanService = {
  listLoans(
    actor: UserSummary,
    filters: { status?: LoanStatus; q?: string }
  ): LoanApplication[] {
    const canReadAll = hasPermission(actor.role, 'loan:read:all');
    const rows = loanRepository.findFiltered({
      applicantIdOnly: canReadAll ? undefined : actor.id,
      status: filters.status,
      search: filters.q,
    });
    return rows.map(toLoanDto);
  },

  getLoanDetails(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }

    const canReadAll = hasPermission(actor.role, 'loan:read:all');
    if (!canReadAll && loan.applicant_id !== actor.id) {
      auditLogRepository.append({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'LOAN_OWNERSHIP_DENIED',
        resourceType: 'loan_application',
        resourceId: loanId,
        outcome: 'DENIED',
        httpStatus: 403,
        details: { ownerId: loan.applicant_id },
        ipAddress,
      });
      throw new ForbiddenException(
        'Access denied. You may only inspect your own loan applications.'
      );
    }

    const canSeeInternalNotes =
      hasPermission(actor.role, 'loan:note:internal') || actor.role === 'AUDITOR';
    const noteEntities = loanRepository.findNotesByLoan(loanId, canSeeInternalNotes);

    const dto = toLoanDto(loan);
    dto.notes = noteEntities.map(toLoanNoteDto);
    return dto;
  },

  createLoan(
    actor: UserSummary,
    input: CreateLoanRequestDto,
    ipAddress: string
  ): LoanApplication {
    const dtiRatio = calculateDtiRatio(
      input.requestedAmountCents,
      input.termMonths,
      input.annualIncomeCents,
      input.existingMonthlyDebtCents
    );
    const now = new Date().toISOString();
    const initialStatus: LoanStatus = input.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    const created = runInTransaction(() => {
      const referenceCode = generateLoanReference(loanRepository.countAll());
      return loanRepository.create({
        referenceCode,
        applicantId: actor.id,
        applicantName: actor.fullName,
        loanType: input.loanType,
        requestedAmountCents: input.requestedAmountCents,
        termMonths: input.termMonths,
        annualIncomeCents: input.annualIncomeCents,
        existingMonthlyDebtCents: input.existingMonthlyDebtCents,
        creditScore: input.creditScore,
        purpose: input.purpose,
        status: initialStatus,
        dtiRatio,
        now,
      });
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: input.submitImmediately ? 'LOAN_CREATED_AND_SUBMITTED' : 'LOAN_DRAFT_CREATED',
      resourceType: 'loan_application',
      resourceId: created.id,
      outcome: 'SUCCESS',
      httpStatus: 201,
      details: {
        referenceCode: created.reference_code,
        loanType: input.loanType,
        requestedAmountCents: input.requestedAmountCents,
      },
      ipAddress,
    });

    return toLoanDto(created);
  },

  updateDraft(
    actor: UserSummary,
    loanId: string,
    input: UpdateLoanDraftRequestDto,
    ipAddress: string
  ): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    if (loan.applicant_id !== actor.id) {
      auditLogRepository.append({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'LOAN_OWNERSHIP_DENIED',
        resourceType: 'loan_application',
        resourceId: loanId,
        outcome: 'DENIED',
        httpStatus: 403,
        details: {},
        ipAddress,
      });
      throw new ForbiddenException('You may only update your own loan applications.');
    }
    if (loan.status !== 'DRAFT' && loan.status !== 'INFO_REQUESTED') {
      throw new ConflictException(`Cannot edit application while in ${loan.status} status.`);
    }

    const nextLoanType = input.loanType ?? loan.loan_type;
    const nextAmount = input.requestedAmountCents ?? loan.requested_amount_cents;
    const nextTerm = input.termMonths ?? loan.term_months;
    const nextIncome = input.annualIncomeCents ?? loan.annual_income_cents;
    const nextDebt = input.existingMonthlyDebtCents ?? loan.existing_monthly_debt_cents;
    const nextCredit = input.creditScore ?? loan.credit_score;
    const nextPurpose = input.purpose ?? loan.purpose;
    const nextDti = calculateDtiRatio(nextAmount, nextTerm, nextIncome, nextDebt);

    const updated = loanRepository.updateDraft(loanId, {
      loanType: nextLoanType,
      requestedAmountCents: nextAmount,
      termMonths: nextTerm,
      annualIncomeCents: nextIncome,
      existingMonthlyDebtCents: nextDebt,
      creditScore: nextCredit,
      purpose: nextPurpose,
      dtiRatio: nextDti,
      now: new Date().toISOString(),
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_DRAFT_UPDATED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { referenceCode: loan.reference_code },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  submitLoan(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    if (loan.applicant_id !== actor.id) {
      throw new ForbiddenException('You may only submit your own loan application.');
    }
    if (loan.status !== 'DRAFT' && loan.status !== 'INFO_REQUESTED') {
      throw new ConflictException(`Cannot submit application from ${loan.status} state.`);
    }

    const updated = loanRepository.updateStatus(loanId, 'SUBMITTED', new Date().toISOString());

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_SUBMITTED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { fromStatus: loan.status, toStatus: 'SUBMITTED' },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  withdrawLoan(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    if (loan.applicant_id !== actor.id) {
      throw new ForbiddenException('You may only withdraw your own loan application.');
    }
    if (loan.status === 'DISBURSED' || loan.status === 'REJECTED' || loan.status === 'WITHDRAWN') {
      throw new ConflictException(`Cannot withdraw application in ${loan.status} state.`);
    }

    const updated = loanRepository.updateStatus(loanId, 'WITHDRAWN', new Date().toISOString());

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_WITHDRAWN',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { fromStatus: loan.status },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  verifyKyc(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    assertSeparationOfDuties({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      loanId,
      applicantId: loan.applicant_id,
      actionName: 'verify-kyc',
      ipAddress,
    });
    if (loan.status !== 'SUBMITTED') {
      throw new ConflictException(
        `KYC verification requires SUBMITTED status (currently ${loan.status}).`
      );
    }

    const updated = loanRepository.markKycVerified(loanId, actor.id, new Date().toISOString());

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_KYC_VERIFIED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { referenceCode: loan.reference_code },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  requestInfo(
    actor: UserSummary,
    loanId: string,
    message: string,
    ipAddress: string
  ): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    assertSeparationOfDuties({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      loanId,
      applicantId: loan.applicant_id,
      actionName: 'request-info',
      ipAddress,
    });
    if (!['SUBMITTED', 'KYC_VERIFIED', 'UNDERWRITING'].includes(loan.status)) {
      throw new ConflictException(
        `Cannot request additional info from ${loan.status} state.`
      );
    }

    const now = new Date().toISOString();
    const updated = runInTransaction(() => {
      const updatedLoan = loanRepository.updateStatus(loanId, 'INFO_REQUESTED', now);
      loanRepository.addNote({
        loanId,
        authorId: actor.id,
        authorName: actor.fullName,
        authorRole: actor.role,
        visibility: 'APPLICANT',
        content: message,
        now,
      });
      return updatedLoan;
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_INFO_REQUESTED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { fromStatus: loan.status },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  startUnderwriting(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    assertSeparationOfDuties({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      loanId,
      applicantId: loan.applicant_id,
      actionName: 'start-underwriting',
      ipAddress,
    });
    if (loan.status !== 'KYC_VERIFIED') {
      throw new ConflictException(
        `Underwriting requires KYC_VERIFIED status (currently ${loan.status}).`
      );
    }

    const initialRisk = computeRiskScore(loan.credit_score, loan.dti_ratio);
    const updated = loanRepository.markUnderwritingStarted(
      loanId,
      actor.id,
      initialRisk,
      new Date().toISOString()
    );

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_SENT_TO_UNDERWRITING',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: { riskScore: initialRisk },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  submitDecision(
    actor: UserSummary,
    loanId: string,
    input: UnderwritingDecisionRequestDto,
    ipAddress: string
  ): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    assertSeparationOfDuties({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      loanId,
      applicantId: loan.applicant_id,
      actionName: 'decision',
      ipAddress,
    });
    if (loan.status !== 'UNDERWRITING') {
      throw new ConflictException(
        `Underwriting decision requires UNDERWRITING status (currently ${loan.status}).`
      );
    }

    const riskScore = computeRiskScore(loan.credit_score, loan.dti_ratio);
    const approvedRate = input.decision === 'APPROVED' ? input.approvedRateBps! : null;
    const updated = loanRepository.recordDecision(loanId, {
      status: input.decision,
      underwriterId: actor.id,
      riskScore,
      approvedRateBps: approvedRate,
      decisionNotes: input.decisionNotes,
      now: new Date().toISOString(),
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: input.decision === 'APPROVED' ? 'LOAN_APPROVED' : 'LOAN_REJECTED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: {
        riskScore,
        approvedRateBps: approvedRate,
        referenceCode: loan.reference_code,
      },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  disburseLoan(actor: UserSummary, loanId: string, ipAddress: string): LoanApplication {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }
    assertSeparationOfDuties({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      loanId,
      applicantId: loan.applicant_id,
      actionName: 'disburse',
      ipAddress,
    });
    if (loan.status !== 'APPROVED') {
      throw new ConflictException(
        `Disbursement requires APPROVED status (currently ${loan.status}).`
      );
    }

    const updated = loanRepository.markDisbursed(loanId, actor.id, new Date().toISOString());

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_DISBURSED',
      resourceType: 'loan_application',
      resourceId: loanId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: {
        referenceCode: loan.reference_code,
        requestedAmountCents: loan.requested_amount_cents,
        approvedRateBps: loan.approved_rate_bps,
      },
      ipAddress,
    });

    return toLoanDto(updated);
  },

  addNote(
    actor: UserSummary,
    loanId: string,
    input: { visibility: 'INTERNAL' | 'APPLICANT'; content: string },
    ipAddress: string
  ): LoanNote {
    const loan = loanRepository.findByIdWithApplicantEmail(loanId);
    if (!loan) {
      throw new NotFoundException('Loan application not found.');
    }

    const canReadAll = hasPermission(actor.role, 'loan:read:all');
    if (!canReadAll && loan.applicant_id !== actor.id) {
      throw new ForbiddenException('You may only comment on your own loan applications.');
    }

    const requiredPerm =
      input.visibility === 'INTERNAL' ? 'loan:note:internal' : 'loan:note:applicant';
    if (!hasPermission(actor.role, requiredPerm)) {
      auditLogRepository.append({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'RBAC_PERMISSION_DENIED',
        resourceType: 'loan_note',
        resourceId: loanId,
        outcome: 'DENIED',
        httpStatus: 403,
        details: { missingPermission: requiredPerm },
        ipAddress,
      });
      throw new ForbiddenException(
        `Role ${actor.role} cannot post ${input.visibility} notes.`
      );
    }

    const noteEntity = loanRepository.addNote({
      loanId,
      authorId: actor.id,
      authorName: actor.fullName,
      authorRole: actor.role,
      visibility: input.visibility,
      content: input.content,
      now: new Date().toISOString(),
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOAN_NOTE_ADDED',
      resourceType: 'loan_note',
      resourceId: noteEntity.id,
      outcome: 'SUCCESS',
      httpStatus: 201,
      details: { loanId, visibility: input.visibility },
      ipAddress,
    });

    return toLoanNoteDto(noteEntity);
  },
};
