import express from 'express';
import { appConfig } from './config/appConfig.ts';
import { initializeDatabase } from './config/databaseConfig.ts';
import { NotFoundException } from './exceptions/AppException.ts';
import { globalExceptionHandler } from './exceptions/globalExceptionHandler.ts';
import { corsFilter } from './filters/corsFilter.ts';
import { securityHeadersFilter } from './filters/securityHeadersFilter.ts';
import { createApiRouter } from './routes/apiRouter.ts';

export function createBackendApp(options?: { dbPath?: string }): express.Express {
  initializeDatabase(options?.dbPath);

  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');

  app.use(securityHeadersFilter);
  app.use('/api', corsFilter);
  app.use(express.json({ limit: appConfig.jsonBodyLimit }));

  app.use('/api', createApiRouter());

  app.use('/api', (_req, _res, next) => {
    next(new NotFoundException('API endpoint not found.'));
  });

  app.use('/api', globalExceptionHandler);

  return app;
}
