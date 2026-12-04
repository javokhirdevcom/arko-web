import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { whatsapp } from '../services/whatsapp/whatsappService.js';
import { authRouter } from './auth.js';
import { workerRouter } from './worker.js';
import { workersRouter } from './admin/workers.js';
import { sitesRouter } from './admin/sites.js';
import { worklogsRouter } from './admin/worklogs.js';
import { dashboardRouter } from './admin/dashboard.js';
import { reportsRouter } from './admin/reports.js';
import { systemRouter } from './admin/system.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ ok: dbUp, db: dbUp ? 'up' : 'down', whatsapp: whatsapp.status, time: new Date().toISOString() });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/worker', workerRouter);

const admin = Router();
admin.use(requireAuth, requireRole('ADMIN'));
admin.use('/workers', workersRouter);
admin.use('/sites', sitesRouter);
admin.use('/worklogs', worklogsRouter);
admin.use('/dashboard', dashboardRouter);
admin.use('/reports', reportsRouter);
admin.use('/', systemRouter);
apiRouter.use('/admin', admin);
