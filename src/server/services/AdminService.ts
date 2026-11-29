import type {
  AuditLogEntry,
  RbacMatrixResponse,
  Role,
  UserSummary,
} from '../../shared/types.ts';
import { runInTransaction } from '../config/databaseConfig.ts';
import {
  toAuditLogDto,
  toUserDto,
  type CreateUserRequestDto,
  type UpdateUserRequestDto,
} from '../dtos/index.ts';
import { ConflictException, NotFoundException } from '../exceptions/AppException.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { sessionRepository } from '../repositories/SessionRepository.ts';
import { userRepository } from '../repositories/UserRepository.ts';
import { getRbacMatrixPayload } from '../security/rbacPolicy.ts';
import { hashPassword } from '../utils/cryptoUtil.ts';

export const adminService = {
  getRbacMatrix(): RbacMatrixResponse {
    return getRbacMatrixPayload();
  },

  listUsers(): UserSummary[] {
    return userRepository.findAllPublic().map(toUserDto);
  },

  async createUser(
    actor: UserSummary,
    input: CreateUserRequestDto,
    ipAddress: string
  ): Promise<UserSummary> {
    if (userRepository.existsByEmail(input.email)) {
      throw new ConflictException('A user with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date().toISOString();
    const created = userRepository.create({
      email: input.email,
      fullName: input.fullName,
      passwordHash,
      role: input.role,
      now,
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'USER_PROVISIONED',
      resourceType: 'user',
      resourceId: created.id,
      outcome: 'SUCCESS',
      httpStatus: 201,
      details: { targetEmail: input.email, assignedRole: input.role },
      ipAddress,
    });

    return toUserDto(created);
  },

  updateUser(
    actor: UserSummary,
    targetUserId: string,
    input: UpdateUserRequestDto,
    ipAddress: string
  ): UserSummary {
    const target = userRepository.findPublicById(targetUserId);
    if (!target) {
      throw new NotFoundException('Target user not found.');
    }

    const nextRole: Role = input.role ?? target.role;
    const nextActive =
      typeof input.isActive === 'boolean' ? (input.isActive ? 1 : 0) : target.is_active;

    if (target.role === 'ADMIN' && (nextRole !== 'ADMIN' || nextActive === 0)) {
      if (userRepository.countActiveAdmins() <= 1) {
        throw new ConflictException(
          'Cannot demote or deactivate the sole remaining active administrator.'
        );
      }
    }

    const shouldRevokeSessions = nextRole !== target.role || nextActive === 0;
    const now = new Date().toISOString();

    const updated = runInTransaction(() => {
      const updatedUser = userRepository.updateAccess(targetUserId, nextRole, nextActive, now);
      if (shouldRevokeSessions) {
        sessionRepository.revokeAllActiveForUser(targetUserId, now);
      }
      return updatedUser;
    });

    auditLogRepository.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'USER_ACCESS_UPDATED',
      resourceType: 'user',
      resourceId: targetUserId,
      outcome: 'SUCCESS',
      httpStatus: 200,
      details: {
        previousRole: target.role,
        newRole: nextRole,
        previousActive: target.is_active === 1,
        newActive: nextActive === 1,
        sessionsRevoked: shouldRevokeSessions,
      },
      ipAddress,
    });

    return toUserDto(updated);
  },

  listAuditLogs(filters: {
    outcome?: 'SUCCESS' | 'DENIED' | 'ERROR';
    role?: Role;
    q?: string;
    limit: number;
  }): AuditLogEntry[] {
    return auditLogRepository
      .findFiltered({
        outcome: filters.outcome,
        role: filters.role,
        search: filters.q,
        limit: filters.limit,
      })
      .map(toAuditLogDto);
  },
};
