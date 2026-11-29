import crypto from 'node:crypto';
import type { LoanStatus, LoanType, Role } from '../../shared/types.ts';
import { getDb } from '../config/databaseConfig.ts';
import type { LoanApplicationEntity, LoanNoteEntity } from '../entities/index.ts';

export const loanRepository = {
  countAll(): number {
    const row = getDb()
      .prepare('SELECT COUNT(*) as total FROM loan_applications')
      .get() as { total: number };
    return row?.total ?? 0;
  },

  findByIdWithApplicantEmail(loanId: string): LoanApplicationEntity | undefined {
    return getDb()
      .prepare(
        `SELECT l.*, u.email AS applicant_email
         FROM loan_applications l
         JOIN users u ON u.id = l.applicant_id
         WHERE l.id = ?`
      )
      .get(loanId) as unknown as LoanApplicationEntity | undefined;
  },

  findFiltered(filters: {
    applicantIdOnly?: string;
    status?: LoanStatus;
    search?: string;
  }): LoanApplicationEntity[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filters.applicantIdOnly) {
      conditions.push('l.applicant_id = ?');
      params.push(filters.applicantIdOnly);
    }
    if (filters.status) {
      conditions.push('l.status = ?');
      params.push(filters.status);
    }
    if (filters.search && filters.search.length > 0) {
      conditions.push('(l.reference_code LIKE ? OR l.applicant_name LIKE ? OR l.purpose LIKE ?)');
      const pattern = `%${filters.search}%`;
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return getDb()
      .prepare(
        `SELECT l.*, u.email AS applicant_email
         FROM loan_applications l
         JOIN users u ON u.id = l.applicant_id
         ${whereClause}
         ORDER BY l.updated_at DESC
         LIMIT 200`
      )
      .all(...params) as unknown as LoanApplicationEntity[];
  },

  create(input: {
    referenceCode: string;
    applicantId: string;
    applicantName: string;
    loanType: LoanType;
    requestedAmountCents: number;
    termMonths: number;
    annualIncomeCents: number;
    existingMonthlyDebtCents: number;
    creditScore: number;
    purpose: string;
    status: LoanStatus;
    dtiRatio: number;
    now: string;
  }): LoanApplicationEntity {
    const id = crypto.randomUUID();
    getDb()
      .prepare(
        `INSERT INTO loan_applications (
          id, reference_code, applicant_id, applicant_name, loan_type,
          requested_amount_cents, term_months, annual_income_cents,
          existing_monthly_debt_cents, credit_score, purpose, status,
          dti_ratio, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.referenceCode,
        input.applicantId,
        input.applicantName,
        input.loanType,
        input.requestedAmountCents,
        input.termMonths,
        input.annualIncomeCents,
        input.existingMonthlyDebtCents,
        input.creditScore,
        input.purpose,
        input.status,
        input.dtiRatio,
        input.now,
        input.now
      );
    return this.findByIdWithApplicantEmail(id)!;
  },

  updateDraft(
    loanId: string,
    input: {
      loanType: LoanType;
      requestedAmountCents: number;
      termMonths: number;
      annualIncomeCents: number;
      existingMonthlyDebtCents: number;
      creditScore: number;
      purpose: string;
      dtiRatio: number;
      now: string;
    }
  ): LoanApplicationEntity {
    getDb()
      .prepare(
        `UPDATE loan_applications
         SET loan_type = ?, requested_amount_cents = ?, term_months = ?,
             annual_income_cents = ?, existing_monthly_debt_cents = ?,
             credit_score = ?, purpose = ?, dti_ratio = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.loanType,
        input.requestedAmountCents,
        input.termMonths,
        input.annualIncomeCents,
        input.existingMonthlyDebtCents,
        input.creditScore,
        input.purpose,
        input.dtiRatio,
        input.now,
        loanId
      );
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  updateStatus(loanId: string, status: LoanStatus, now: string): LoanApplicationEntity {
    getDb()
      .prepare(`UPDATE loan_applications SET status = ?, updated_at = ? WHERE id = ?`)
      .run(status, now, loanId);
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  markKycVerified(loanId: string, officerId: string, now: string): LoanApplicationEntity {
    getDb()
      .prepare(
        `UPDATE loan_applications
         SET status = 'KYC_VERIFIED',
             kyc_verified_by = ?,
             kyc_verified_at = ?,
             assigned_officer_id = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(officerId, now, officerId, now, loanId);
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  markUnderwritingStarted(
    loanId: string,
    officerId: string,
    riskScore: number,
    now: string
  ): LoanApplicationEntity {
    getDb()
      .prepare(
        `UPDATE loan_applications
         SET status = 'UNDERWRITING',
             assigned_officer_id = COALESCE(assigned_officer_id, ?),
             risk_score = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(officerId, riskScore, now, loanId);
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  recordDecision(
    loanId: string,
    input: {
      status: 'APPROVED' | 'REJECTED';
      underwriterId: string;
      riskScore: number;
      approvedRateBps: number | null;
      decisionNotes: string;
      now: string;
    }
  ): LoanApplicationEntity {
    getDb()
      .prepare(
        `UPDATE loan_applications
         SET status = ?, underwriter_id = ?, risk_score = ?,
             approved_rate_bps = ?, decision_notes = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.status,
        input.underwriterId,
        input.riskScore,
        input.approvedRateBps,
        input.decisionNotes,
        input.now,
        loanId
      );
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  markDisbursed(loanId: string, adminId: string, now: string): LoanApplicationEntity {
    getDb()
      .prepare(
        `UPDATE loan_applications
         SET status = 'DISBURSED', disbursed_by = ?, disbursed_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(adminId, now, now, loanId);
    return this.findByIdWithApplicantEmail(loanId)!;
  },

  findNotesByLoan(loanId: string, includeInternal: boolean): LoanNoteEntity[] {
    return getDb()
      .prepare(
        includeInternal
          ? `SELECT * FROM loan_notes WHERE loan_id = ? ORDER BY created_at DESC`
          : `SELECT * FROM loan_notes WHERE loan_id = ? AND visibility = 'APPLICANT' ORDER BY created_at DESC`
      )
      .all(loanId) as unknown as LoanNoteEntity[];
  },

  addNote(input: {
    loanId: string;
    authorId: string;
    authorName: string;
    authorRole: Role;
    visibility: 'INTERNAL' | 'APPLICANT';
    content: string;
    now: string;
  }): LoanNoteEntity {
    const id = crypto.randomUUID();
    getDb()
      .prepare(
        `INSERT INTO loan_notes (id, loan_id, author_id, author_name, author_role, visibility, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.loanId,
        input.authorId,
        input.authorName,
        input.authorRole,
        input.visibility,
        input.content,
        input.now
      );
    return getDb()
      .prepare('SELECT * FROM loan_notes WHERE id = ?')
      .get(id) as unknown as LoanNoteEntity;
  },

  findOverdueUnderwriting(thresholdIso: string): Array<{ id: string; reference_code: string; updated_at: string }> {
    return getDb()
      .prepare(
        `SELECT id, reference_code, updated_at
         FROM loan_applications
         WHERE status = 'UNDERWRITING' AND updated_at <= ?`
      )
      .all(thresholdIso) as Array<{ id: string; reference_code: string; updated_at: string }>;
  },
};
