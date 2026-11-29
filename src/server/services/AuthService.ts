import crypto from 'node:crypto';
import type { AuthSessionResponse, BootstrapStatusResponse } from '../../shared/types.ts';
import { appConfig } from '../config/appConfig.ts';
import { runInTransaction } from '../config/databaseConfig.ts';
import {
  toUserDto,
  type ClaimAdminRequestDto,
  type LoginRequestDto,
  type RegisterRequestDto,
} from '../dtos/index.ts';
import {
  ConflictException,
  ForbiddenException,
  LockedException,
  UnauthorizedException,
} from '../exceptions/AppException.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { sessionRepository } from '../repositories/SessionRepository.ts';
import { systemConfigRepository } from '../repositories/SystemConfigRepository.ts';
import { userRepository, type PublicUserEntity } from '../repositories/UserRepository.ts';
import { getPermissionsForRole } from '../security/rbacPolicy.ts';
import {
  hasConfiguredAdminPasscode,
  hashPassword,
  signAccessToken,
  verifyConfiguredAdminPasscode,
  verifyPassword,
} from '../utils/cryptoUtil.ts';

function issueSession(
  userEntity: PublicUserEntity,
  ipAddress: string,
  userAgent: string
): AuthSessionResponse {
  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const { token, expiresAt } = signAccessToken({
    sub: userEntity.id,
    jti: sessionId,
    role: userEntity.role,
  });

  sessionRepository.create({
    id: sessionId,
    userId: userEntity.id,
    expiresAt,
    ipAddress,
    userAgent,
    now,
  });

  const user = toUserDto(userEntity);
  return {
    token,
    expiresAt,
    user,
    permissions: getPermissionsForRole(user.role),
  };
}

export const authService = {
  getBootstrapStatus(): BootstrapStatusResponse {
    return {
      needsAdminClaim: userRepository.countAdmins() === 0,
      passcodeRequired: hasConfiguredAdminPasscode(),
    };
  },

  async claimInitialAdmin(
    input: ClaimAdminRequestDto,
    meta: { ipAddress: string; userAgent: string }
  ): Promise<AuthSessionResponse> {
    if (hasConfiguredAdminPasscode()) {
      const provided = input.passcode ?? '';
      if (!provided || !verifyConfiguredAdminPasscode(provided)) {
        auditLogRepository.append({
          actorEmail: input.email,
          action: 'ADMIN_CLAIM_INVALID_PASSCODE',
          resourceType: 'system_config',
          outcome: 'DENIED',
          httpStatus: 403,
          details: {},
          ipAddress: meta.ipAddress,
        });
        throw new ForbiddenException('Invalid administrator setup passcode.');
      }
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date().toISOString();

    const createdUser = runInTransaction(() => {
      if (userRepository.countAdmins() > 0) {
        throw new ConflictException(
          'Initial administrator account has already been claimed. Sign in instead.'
        );
      }
      if (userRepository.existsByEmail(input.email)) {
        throw new ConflictException('An account with this email already exists.');
      }
      const user = userRepository.create({
        email: input.email,
        fullName: input.fullName,
        passwordHash,
        role: 'ADMIN',
        now,
      });
      systemConfigRepository.set('admin_claimed', '1', now);
      return user;
    });

    const sessionPayload = issueSession(createdUser, meta.ipAddress, meta.userAgent);

    auditLogRepository.append({
      actorId: createdUser.id,
      actorEmail: createdUser.email,
      actorRole: createdUser.role,
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      resourceType: 'user',
      resourceId: createdUser.id,
      outcome: 'SUCCESS',
      httpStatus: 201,
      details: { email: createdUser.email },
      ipAddress: meta.ipAddress,
    });

    return sessionPayload;
  },

  async registerApplicant(
    input: RegisterRequestDto,
    meta: { ipAddress: string; userAgent: string }
  ): Promise<AuthSessionResponse> {
    if (userRepository.existsByEmail(input.email)) {
      throw new ConflictException('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date().toISOString();

    // Self-registration strictly assigns lowest-privilege APPLICANT role.
    const createdUser = userRepository.create({
      email: input.email,
      fullName: input.fullName,
      passwordHash,
      role: 'APPLICANT',
      now,
    });

    const sessionPayload = issueSession(createdUser, meta.ipAddress, meta.userAgent);

    auditLogRepository.append({
      actorId: createdUser.id,
      actorEmail: createdUser.email,
      actorRole: createdUser.role,
      action: 'USER_REGISTERED',
      resourceType: 'user',
      resourceId: createdUser.id,
      outcome: 'SUCCESS',
      httpStatus: 201,
      details: { assignedRole: 'APPLICANT' },
      ipAddress: meta.ipAddress,
    });

    return sessionPayload;
  },

  async login(
    input: LoginRequestDto,
    meta: { ipAddress: string; userAgent: string }
  ): Promise<AuthSessionResponse> {
    const userWithHash = userRepository.findAuthByEmail(input.email);
    if (!userWithHash) {
      auditLogRepository.append({
        actorEmail: input.email,
        action: 'LOGIN_FAILED',
        resourceType: 'session',
        outcome: 'DENIED',
        httpStatus: 401,
        details: { reason: 'unknown_email' },
        ipAddress: meta.ipAddress,
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (userWithHash.is_active !== 1) {
      auditLogRepository.append({
        actorId: userWithHash.id,
        actorEmail: userWithHash.email,
        actorRole: userWithHash.role,
        action: 'LOGIN_BLOCKED_INACTIVE',
        resourceType: 'user',
        resourceId: userWithHash.id,
        outcome: 'DENIED',
        httpStatus: 403,
        details: {},
        ipAddress: meta.ipAddress,
      });
      throw new ForbiddenException('Account has been deactivated by an administrator.');
    }

    if (userWithHash.locked_until && new Date(userWithHash.locked_until).getTime() > Date.now()) {
      auditLogRepository.append({
        actorId: userWithHash.id,
        actorEmail: userWithHash.email,
        actorRole: userWithHash.role,
        action: 'LOGIN_BLOCKED_LOCKOUT',
        resourceType: 'user',
        resourceId: userWithHash.id,
        outcome: 'DENIED',
        httpStatus: 423,
        details: { lockedUntil: userWithHash.locked_until },
        ipAddress: meta.ipAddress,
      });
      throw new LockedException(
        'Account temporarily locked due to repeated failed sign-in attempts.'
      );
    }

    const passwordValid = await verifyPassword(input.password, userWithHash.password_hash);
    if (!passwordValid) {
      const nextAttempts = userWithHash.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= appConfig.security.maxFailedLoginAttempts;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + appConfig.security.lockoutDurationMs).toISOString()
        : null;

      userRepository.recordFailedAttempt(
        userWithHash.id,
        nextAttempts,
        lockedUntil,
        new Date().toISOString()
      );

      auditLogRepository.append({
        actorId: userWithHash.id,
        actorEmail: userWithHash.email,
        actorRole: userWithHash.role,
        action: shouldLock ? 'ACCOUNT_LOCKED_OUT' : 'LOGIN_FAILED',
        resourceType: 'user',
        resourceId: userWithHash.id,
        outcome: 'DENIED',
        httpStatus: shouldLock ? 423 : 401,
        details: { failedAttempts: nextAttempts },
        ipAddress: meta.ipAddress,
      });

      if (shouldLock) {
        throw new LockedException('Too many failed attempts. Account locked for 15 minutes.');
      }
      throw new UnauthorizedException('Invalid email or password.');
    }

    const now = new Date().toISOString();
    userRepository.resetLoginFailures(userWithHash.id, now);
    const refreshedUser = userRepository.findPublicById(userWithHash.id)!;

    const sessionPayload = issueSession(refreshedUser, meta.ipAddress, meta.userAgent);

    auditLogRepository.append({
      actorId: refreshedUser.id,
      actorEmail: refreshedUser.email,
      actorRole: refreshedUser.role,
      action: 'LOGIN_SUCCESS',
      resourceType: 'session',
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: {},
      ipAddress: meta.ipAddress,
    });

    return sessionPayload;
  },

  logout(actor: { userId: string; email: string; role: string; sessionId: string }, ipAddress: string): void {
    sessionRepository.revokeById(actor.sessionId, new Date().toISOString());

    auditLogRepository.append({
      actorId: actor.userId,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'LOGOUT',
      resourceType: 'session',
      resourceId: actor.sessionId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: {},
      ipAddress,
    });
  },
};
