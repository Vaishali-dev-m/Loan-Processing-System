import 'dotenv/config';
import { createBackendApp } from './src/server/app.ts';
import { appConfig } from './src/server/config/appConfig.ts';
import { maintenanceScheduler } from './src/server/schedulers/maintenanceScheduler.ts';

function startServer() {
  const app = createBackendApp();

  app.get('/', (_req, res) => {
    res.json({
      service: 'Meridian Loan Core Backend',
      status: 'running',
      endpoints: {
        health: '/api/health',
        auth: '/api/auth/*',
        loans: '/api/loans/*',
        users: '/api/users/*',
        auditLogs: '/api/audit-logs',
        rbacMatrix: '/api/rbac/matrix',
        schedulerStatus: '/api/scheduler/status',
      },
    });
  });

  maintenanceScheduler.start();

  app.listen(appConfig.port, '0.0.0.0', () => {
    console.log(`Meridian Loan Core backend listening on http://0.0.0.0:${appConfig.port}`);
  });
}

startServer();
