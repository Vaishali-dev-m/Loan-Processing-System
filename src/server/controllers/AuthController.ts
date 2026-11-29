import type { NextFunction, Request, Response } from 'express';
import type { ClaimAdminRequestDto, LoginRequestDto, RegisterRequestDto } from '../dtos/index.ts';
import { authService } from '../services/AuthService.ts';
import { extractUserAgent, getClientIp } from '../utils/networkUtil.ts';

export const authController = {
  getBootstrapStatus(_req: Request, res: Response): void {
    res.json(authService.getBootstrapStatus());
  },

  async claimAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = await authService.claimInitialAdmin(req.body as ClaimAdminRequestDto, {
        ipAddress: getClientIp(req),
        userAgent: extractUserAgent(req),
      });
      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  },

  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = await authService.registerApplicant(req.body as RegisterRequestDto, {
        ipAddress: getClientIp(req),
        userAgent: extractUserAgent(req),
      });
      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = await authService.login(req.body as LoginRequestDto, {
        ipAddress: getClientIp(req),
        userAgent: extractUserAgent(req),
      });
      res.json(payload);
    } catch (err) {
      next(err);
    }
  },

  logout(req: Request, res: Response, next: NextFunction): void {
    try {
      authService.logout(
        {
          userId: req.auth!.user.id,
          email: req.auth!.user.email,
          role: req.auth!.user.role,
          sessionId: req.auth!.sessionId,
        },
        getClientIp(req)
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  me(req: Request, res: Response): void {
    res.json({
      user: req.auth!.user,
      permissions: req.auth!.permissions,
    });
  },
};
