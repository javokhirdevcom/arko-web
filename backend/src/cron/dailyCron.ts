import cron from 'node-cron';
import { env } from '../config/env.js';
import { WorkLog } from '../models/WorkLog.js';
import { todayISO } from '../utils/time.js';
import { logger } from '../utils/logger.js';

/** End of day: painters who were planned but never checked in are marked ABSENT (earn nothing). */
export async function markAbsentees(date = todayISO()): Promise<number> {
  const logs = await WorkLog.find({ date: { $lte: date }, status: 'PLANNED' });
  for (const log of logs) {
    log.status = 'ABSENT';
    await log.save();
  }
  return logs.length;
}

export function scheduleDailyJobs(): void {
  if (!cron.validate(env.ABSENT_MARK_CRON)) {
    logger.error({ expr: env.ABSENT_MARK_CRON }, 'Invalid ABSENT_MARK_CRON — absentee job not scheduled');
    return;
  }
  cron.schedule(
    env.ABSENT_MARK_CRON,
    () => {
      markAbsentees()
        .then((count) => logger.info({ count }, 'Marked planned-but-not-checked-in painters as ABSENT'))
        .catch((err: unknown) => logger.error({ err }, 'Absentee job failed'));
    },
    { timezone: env.TIMEZONE },
  );
}
