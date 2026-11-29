import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '../../shared/types.ts';
import { ForbiddenException, UnauthorizedException } from '../exceptions/AppException.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { getClientIp } from '../utils/networkUtil.ts';
import { hasPermission } from './rbacPolicy.ts';

export function requirePermission(...required: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedException('Authentication required.'));
      return;
    }

    const missing = required.filter((perm) => !hasPermission(req.auth!.user.role, perm));
    if (missing.length > 0) {
      auditLogRepository.append({
        actorId: req.auth.user.id,
        actorEmail: req.auth.user.email,
        actorRole: req.auth.user.role,
        action: 'RBAC_PERMISSION_DENIED',
        resourceType: 'endpoint',
        resourceId: `${req.method} ${req.baseUrl}${req.path}`,
        outcome: 'DENIED',
        httpStatus: 403,
        details: { missingPermissions: missing, requiredPermissions: required },
        ipAddress: getClientIp(req),
      });
      next(
        new ForbiddenException(
          `Access denied. Role ${req.auth.user.role} lacks required permission: ${missing.join(', ')}.`
        )
      );
      return;
    }

    next();
  };
}

export function requireAnyPermission(...options: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedException('Authentication required.'));
      return;
    }

    const allowed = options.some((perm) => hasPermission(req.auth!.user.role, perm));
    if (!allowed) {
      auditLogRepository.append({
        actorId: req.auth.user.id,
        actorEmail: req.auth.user.email,
        actorRole: req.auth.user.role,
        action: 'RBAC_PERMISSION_DENIED',
        resourceType: 'endpoint',
        resourceId: `${req.method} ${req.baseUrl}${req.path}`,
        outcome: 'DENIED',
        httpStatus: 403,
        details: { requiredAnyOf: options },
        ipAddress: getClientIp(req),
      });
      next(
        new ForbiddenException(
          `Access denied. Role ${req.auth.user.role} lacks any required permission (${options.join(' or ')}).`
        )
      );
      return;
    }

    next();
  };
}

export function assertSeparationOfDuties(params: {
  actorId: string;
  actorEmail: string;
  actorRole: string;
  loanId: string;
  applicantId: string;
  actionName: string;
  ipAddress: string;
}): void {
  if (params.applicantId === params.actorId) {
    auditLogRepository.append({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'SOD_CONFLICT_DENIED',
      resourceType: 'loan_application',
      resourceId: params.loanId,
      outcome: 'DENIED',
      httpStatus: 403,
      details: {
        attemptedAction: params.actionName,
        reason: 'Staff cannot process their own loan application',
      },
      ipAddress: params.ipAddress,
    });
    throw new ForbiddenException(
      'Separation of duties violation: you cannot review, underwrite, or disburse your own loan application.'
    );
  }
}
