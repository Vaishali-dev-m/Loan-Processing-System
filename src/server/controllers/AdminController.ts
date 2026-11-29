import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../../shared/types.ts';
import type { CreateUserRequestDto, UpdateUserRequestDto } from '../dtos/index.ts';
import { maintenanceScheduler } from '../schedulers/maintenanceScheduler.ts';
import { adminService } from '../services/AdminService.ts';
import { getClientIp } from '../utils/networkUtil.ts';

export const adminController = {
  getRbacMatrix(_req: Request, res: Response): void {
    res.json(adminService.getRbacMatrix());
  },

  listUsers(_req: Request, res: Response, next: NextFunction): void {
    try {
      res.json({ users: adminService.listUsers() });
    } catch (err) {
      next(err);
    }
  },

  async createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await adminService.createUser(
        req.auth!.user,
        req.body as CreateUserRequestDto,
        getClientIp(req)
      );
      res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  },

  updateUser(req: Request, res: Response, next: NextFunction): void {
    try {
      const user = adminService.updateUser(
        req.auth!.user,
        String(req.params.id),
        req.body as UpdateUserRequestDto,
        getClientIp(req)
      );
      res.json({ user });
    } catch (err) {
      next(err);
    }
  },

  listAuditLogs(req: Request, res: Response, next: NextFunction): void {
    try {
      const query = (
        req as Request & {
          validatedQuery?: {
            outcome?: 'SUCCESS' | 'DENIED' | 'ERROR';
            role?: Role;
            q?: string;
            limit: number;
          };
        }
      ).validatedQuery ?? { limit: 100 };
      const logs = adminService.listAuditLogs(query);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  },

  getSchedulerStatus(_req: Request, res: Response): void {
    res.json(maintenanceScheduler.getStatus());
  },
};
