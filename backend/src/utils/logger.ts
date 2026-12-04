import { pino } from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  base: { service: 'arko-backend' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Quiet logger handed to Baileys so its internal chatter does not flood Railway logs. */
export const waLogger = pino({ level: process.env.WA_LOG_LEVEL ?? 'warn', base: { service: 'baileys' } });
