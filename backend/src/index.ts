import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { User } from './models/User.js';
import { whatsapp } from './services/whatsapp/whatsappService.js';
import { handleGroupMessage } from './services/messageProcessor.js';
import { getSettings } from './services/settingsService.js';
import { scheduleWeeklyReport } from './cron/weeklyReportCron.js';
import { scheduleDailyJobs } from './cron/dailyCron.js';
import { isValidPhone, normalizePhone } from './utils/helpers.js';
import { logger } from './utils/logger.js';

/** Creates the first manager account from ADMIN_PHONE / ADMIN_PASSWORD when no admin exists yet. */
async function ensureAdmin(): Promise<void> {
  if (await User.exists({ role: 'ADMIN' })) return;
  if (!env.ADMIN_PHONE || !env.ADMIN_PASSWORD) {
    logger.warn('No admin account exists. Set ADMIN_PHONE and ADMIN_PASSWORD and restart to create one.');
    return;
  }
  const phone = normalizePhone(env.ADMIN_PHONE);
  if (!isValidPhone(phone) || env.ADMIN_PASSWORD.length < 8) {
    logger.error('ADMIN_PHONE must be a valid number and ADMIN_PASSWORD at least 8 characters');
    return;
  }
  await User.create({
    name: env.ADMIN_NAME,
    phone,
    role: 'ADMIN',
    passwordHash: await bcrypt.hash(env.ADMIN_PASSWORD, 12),
    dailyRate: 0,
  });
  logger.info({ phone }, 'Admin account created');
}

async function main(): Promise<void> {
  await connectDatabase();
  await ensureAdmin();
  await getSettings();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  if (env.corsOrigins.length) {
    app.use(cors({ origin: env.corsOrigins, credentials: true }));
  }
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  app.get('/', (_req, res) => {
    res.json({ name: 'ARKO-WEB API', ok: true });
  });
  app.use('/api', apiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  // '::' listens on IPv6 + IPv4, required for Railway private networking (backend.railway.internal).
  const server = app.listen(env.PORT, '::', () => logger.info({ port: env.PORT }, 'ARKO-WEB API listening'));

  whatsapp.onGroupMessage(handleGroupMessage);
  void whatsapp.start();
  scheduleWeeklyReport();
  scheduleDailyJobs();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');
    server.close();
    await whatsapp.stop();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'Unhandled promise rejection'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
