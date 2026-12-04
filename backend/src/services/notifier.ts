import { whatsapp } from './whatsapp/whatsappService.js';
import { getSettings } from './settingsService.js';
import { logger } from '../utils/logger.js';
import { formatDateNl } from '../utils/time.js';

/** Sends a WhatsApp text to the manager. Never throws: notifications must not break the main flow. */
export async function notifyManager(text: string): Promise<boolean> {
  try {
    const settings = await getSettings();
    if (!settings.managerPhone) {
      logger.warn('Manager phone not configured — notification skipped');
      return false;
    }
    if (!whatsapp.isConnected()) {
      logger.warn('WhatsApp not connected — notification skipped');
      return false;
    }
    await whatsapp.sendText(settings.managerPhone, text);
    return true;
  } catch (err) {
    logger.error({ err }, 'Manager notification failed');
    return false;
  }
}

export async function notifyExtraRequested(info: {
  workerName: string;
  address: string;
  city: string;
  amount: number;
  date: string;
}): Promise<void> {
  const settings = await getSettings();
  if (!settings.extraAlertsEnabled) return;
  const amount = info.amount === 1 ? '1.0' : '0.5';
  const where = info.city ? `${info.address}, ${info.city}` : info.address;
  await notifyManager(
    [
      `🔔 *Extra aanvraag*`,
      `Schilder *${info.workerName}* op ${where} vraagt *+${amount}* Extra.`,
      `Datum: ${formatDateNl(info.date)}`,
      `Keur goed of wijs af in het ARKO dashboard.`,
    ].join('\n'),
  );
}
