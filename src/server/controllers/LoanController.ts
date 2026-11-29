import type { NextFunction, Request, Response } from 'express';
import type { LoanStatus } from '../../shared/types.ts';
import type {
  CreateLoanRequestDto,
  UnderwritingDecisionRequestDto,
  UpdateLoanDraftRequestDto,
} from '../dtos/index.ts';
import { loanService } from '../services/LoanService.ts';
import { getClientIp } from '../utils/networkUtil.ts';

export const loanController = {
  list(req: Request, res: Response, next: NextFunction): void {
    try {
      const query = (req as Request & { validatedQuery?: { status?: LoanStatus; q?: string } })
        .validatedQuery ?? {};
      const loans = loanService.listLoans(req.auth!.user, query);
      res.json({ loans });
    } catch (err) {
      next(err);
    }
  },

  create(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.createLoan(
        req.auth!.user,
        req.body as CreateLoanRequestDto,
        getClientIp(req)
      );
      res.status(201).json({ loan });
    } catch (err) {
      next(err);
    }
  },

  getById(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.getLoanDetails(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  updateDraft(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.updateDraft(
        req.auth!.user,
        String(req.params.id),
        req.body as UpdateLoanDraftRequestDto,
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  submit(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.submitLoan(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  withdraw(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.withdrawLoan(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  verifyKyc(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.verifyKyc(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  requestInfo(req: Request, res: Response, next: NextFunction): void {
    try {
      const { message } = req.body as { message: string };
      const loan = loanService.requestInfo(
        req.auth!.user,
        String(req.params.id),
        message,
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  startUnderwriting(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.startUnderwriting(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  decision(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.submitDecision(
        req.auth!.user,
        String(req.params.id),
        req.body as UnderwritingDecisionRequestDto,
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  disburse(req: Request, res: Response, next: NextFunction): void {
    try {
      const loan = loanService.disburseLoan(
        req.auth!.user,
        String(req.params.id),
        getClientIp(req)
      );
      res.json({ loan });
    } catch (err) {
      next(err);
    }
  },

  addNote(req: Request, res: Response, next: NextFunction): void {
    try {
      const note = loanService.addNote(
        req.auth!.user,
        String(req.params.id),
        req.body as { visibility: 'INTERNAL' | 'APPLICANT'; content: string },
        getClientIp(req)
      );
      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  },
};
