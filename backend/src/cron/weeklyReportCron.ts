import cron from 'node-cron';
import { env } from '../config/env.js';
import { crewReport } from '../services/reportService.js';
import { generateCrewReportPdf } from '../services/pdfGenerator.js';
import { whatsapp } from '../services/whatsapp/whatsappService.js';
import { getSettings } from '../services/settingsService.js';
import { formatEuro, sleep } from '../utils/helpers.js';
import { formatDateNl, startOfWeekMonday, todayISO } from '../utils/time.js';
import { logger } from '../utils/logger.js';

/** Builds the Monday–Sunday crew report for the current week and sends it to the manager's WhatsApp. */
export async function sendWeeklyReport(): Promise<{ sent: boolean; reason?: string }> {
  const settings = await getSettings();
  if (!settings.weeklyReportEnabled) return { sent: false, reason: 'disabled' };
  if (!settings.managerPhone) return { sent: false, reason: 'no manager phone' };

  // WhatsApp may be reconnecting right after a deploy: wait up to 5 minutes.
  for (let i = 0; i < 10 && !whatsapp.isConnected(); i++) await sleep(30_000);
  if (!whatsapp.isConnected()) return { sent: false, reason: 'whatsapp disconnected' };

  const to = todayISO();
  const from = startOfWeekMonday(to);
  const report = await crewReport({ from, to });
  const pdf = await generateCrewReportPdf(report);
  await whatsapp.sendDocument(
    settings.managerPhone,
    pdf,
    `ARKO_Weekrapport_${from}_${to}.pdf`,
    `📊 *Weekrapport* ${formatDateNl(from)} – ${formatDateNl(to)}\n${report.workers.length} schilders · totaal ${formatEuro(report.grandTotal)}`,
  );
  settings.lastWeeklyReportAt = new Date();
  await settings.save();
  return { sent: true };
}

export function scheduleWeeklyReport(): void {
  if (!cron.validate(env.WEEKLY_REPORT_CRON)) {
    logger.error({ expr: env.WEEKLY_REPORT_CRON }, 'Invalid WEEKLY_REPORT_CRON — weekly report not scheduled');
    return;
  }
  cron.schedule(
    env.WEEKLY_REPORT_CRON,
    () => {
      sendWeeklyReport()
        .then((r) => logger.info(r, 'Weekly report job finished'))
        .catch((err: unknown) => logger.error({ err }, 'Weekly report job failed'));
    },
    { timezone: env.TIMEZONE },
  );
  logger.info({ expr: env.WEEKLY_REPORT_CRON, tz: env.TIMEZONE }, 'Weekly report scheduled');
}
