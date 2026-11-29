import type { NextFunction, Request, Response } from 'express';
import type { Permission, UserSummary } from '../../shared/types.ts';
import { toUserDto } from '../dtos/index.ts';
import { UnauthorizedException } from '../exceptions/AppException.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { sessionRepository } from '../repositories/SessionRepository.ts';
import { userRepository } from '../repositories/UserRepository.ts';
import { getPermissionsForRole } from '../security/rbacPolicy.ts';
import { verifyAccessToken } from '../utils/cryptoUtil.ts';
import { getClientIp } from '../utils/networkUtil.ts';

export interface AuthContext {
  user: UserSummary;
  sessionId: string;
  permissions: Permission[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function jwtAuthFilter(req: Request, _res: Response, next: NextFunction): void {
  const ip = getClientIp(req);
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedException('Authentication required. Provide a valid Bearer token.'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    auditLogRepository.append({
      action: 'AUTH_INVALID_TOKEN',
      resourceType: 'session',
      outcome: 'DENIED',
      httpStatus: 401,
      details: { method: req.method, path: req.originalUrl },
      ipAddress: ip,
    });
    next(new UnauthorizedException('Session token is invalid or expired.'));
    return;
  }

  const session = sessionRepository.findByIdAndUser(payload.jti, payload.sub);
  if (
    !session ||
    session.revoked_at !== null ||
    new Date(session.expires_at).getTime() <= Date.now()
  ) {
    auditLogRepository.append({
      actorId: payload.sub,
      actorRole: payload.role,
      action: 'AUTH_REVOKED_OR_EXPIRED_SESSION',
      resourceType: 'session',
      resourceId: payload.jti,
      outcome: 'DENIED',
      httpStatus: 401,
      details: { method: req.method, path: req.originalUrl },
      ipAddress: ip,
    });
    next(new UnauthorizedException('Session has been revoked or expired. Please sign in again.'));
    return;
  }

  const userEntity = userRepository.findPublicById(payload.sub);
  if (!userEntity || userEntity.is_active !== 1) {
    auditLogRepository.append({
      actorId: payload.sub,
      actorRole: payload.role,
      action: 'AUTH_INACTIVE_ACCOUNT',
      resourceType: 'user',
      resourceId: payload.sub,
      outcome: 'DENIED',
      httpStatus: 401,
      details: { method: req.method, path: req.originalUrl },
      ipAddress: ip,
    });
    next(new UnauthorizedException('Account is inactive or no longer exists.'));
    return;
  }

  const user = toUserDto(userEntity);
  req.auth = {
    user,
    sessionId: session.id,
    permissions: getPermissionsForRole(user.role),
  };

  next();
}
