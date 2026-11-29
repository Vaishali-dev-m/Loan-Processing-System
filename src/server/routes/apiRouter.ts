import { Router } from 'express';
import { adminController } from '../controllers/AdminController.ts';
import { authController } from '../controllers/AuthController.ts';
import { loanController } from '../controllers/LoanController.ts';
import { jwtAuthFilter } from '../filters/jwtAuthFilter.ts';
import { authRateLimiter } from '../security/rateLimiter.ts';
import { requireAnyPermission, requirePermission } from '../security/rbacGuard.ts';
import {
  auditFilterQuerySchema,
  claimAdminSchema,
  createLoanSchema,
  createUserSchema,
  decisionSchema,
  loanFilterQuerySchema,
  loginSchema,
  noteSchema,
  registerSchema,
  requestInfoSchema,
  updateLoanDraftSchema,
  updateUserSchema,
} from '../validators/schemas.ts';
import { validateBody, validateQuery } from '../validators/validateMiddleware.ts';

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Public authentication & bootstrap routes
  const authRouter = Router();
  authRouter.get('/bootstrap-status', authController.getBootstrapStatus);
  authRouter.post(
    '/claim-admin',
    authRateLimiter,
    validateBody(claimAdminSchema),
    authController.claimAdmin
  );
  authRouter.post(
    '/register',
    authRateLimiter,
    validateBody(registerSchema),
    authController.register
  );
  authRouter.post(
    '/login',
    authRateLimiter,
    validateBody(loginSchema),
    authController.login
  );
  authRouter.post('/logout', jwtAuthFilter, authController.logout);
  authRouter.get('/me', jwtAuthFilter, authController.me);
  router.use('/auth', authRouter);

  // Authenticated loan processing routes
  const loanRouter = Router();
  loanRouter.use(jwtAuthFilter);
  loanRouter.get(
    '/',
    requireAnyPermission('loan:read:own', 'loan:read:all'),
    validateQuery(loanFilterQuerySchema),
    loanController.list
  );
  loanRouter.post(
    '/',
    requirePermission('loan:create'),
    validateBody(createLoanSchema),
    loanController.create
  );
  loanRouter.get(
    '/:id',
    requireAnyPermission('loan:read:own', 'loan:read:all'),
    loanController.getById
  );
  loanRouter.patch(
    '/:id',
    requirePermission('loan:update:own_draft'),
    validateBody(updateLoanDraftSchema),
    loanController.updateDraft
  );
  loanRouter.post('/:id/submit', requirePermission('loan:submit:own'), loanController.submit);
  loanRouter.post('/:id/withdraw', requirePermission('loan:withdraw:own'), loanController.withdraw);
  loanRouter.post('/:id/verify-kyc', requirePermission('loan:verify_kyc'), loanController.verifyKyc);
  loanRouter.post(
    '/:id/request-info',
    requirePermission('loan:request_info'),
    validateBody(requestInfoSchema),
    loanController.requestInfo
  );
  loanRouter.post(
    '/:id/start-underwriting',
    requirePermission('loan:start_underwriting'),
    loanController.startUnderwriting
  );
  loanRouter.post(
    '/:id/decision',
    requirePermission('loan:approve_reject'),
    validateBody(decisionSchema),
    loanController.decision
  );
  loanRouter.post('/:id/disburse', requirePermission('loan:disburse'), loanController.disburse);
  loanRouter.post(
    '/:id/notes',
    requireAnyPermission('loan:note:applicant', 'loan:note:internal'),
    validateBody(noteSchema),
    loanController.addNote
  );
  router.use('/loans', loanRouter);

  // Authenticated RBAC, User Management, Audit Trail, & Scheduler routes
  router.get(
    '/rbac/matrix',
    jwtAuthFilter,
    requirePermission('rbac:read'),
    adminController.getRbacMatrix
  );
  router.get(
    '/users',
    jwtAuthFilter,
    requirePermission('user:read'),
    adminController.listUsers
  );
  router.post(
    '/users',
    jwtAuthFilter,
    requirePermission('user:create'),
    validateBody(createUserSchema),
    adminController.createUser
  );
  router.patch(
    '/users/:id',
    jwtAuthFilter,
    requirePermission('user:update_role', 'user:toggle_active'),
    validateBody(updateUserSchema),
    adminController.updateUser
  );
  router.get(
    '/audit-logs',
    jwtAuthFilter,
    requirePermission('audit:read'),
    validateQuery(auditFilterQuerySchema),
    adminController.listAuditLogs
  );
  router.get(
    '/scheduler/status',
    jwtAuthFilter,
    requirePermission('audit:read'),
    adminController.getSchedulerStatus
  );

  return router;
}
