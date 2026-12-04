import { SystemSettings, type SystemSettingsDoc } from '../models/SystemSettings.js';
import { env } from '../config/env.js';
import { normalizePhone, isValidPhone } from '../utils/helpers.js';

/** Returns the singleton settings document, creating it on first use. */
export async function getSettings(): Promise<SystemSettingsDoc> {
  const existing = await SystemSettings.findOne({ key: 'global' });
  if (existing) return existing;

  const envManager = env.MANAGER_PHONE ? normalizePhone(env.MANAGER_PHONE) : null;
  try {
    return await SystemSettings.create({
      key: 'global',
      managerPhone: envManager && isValidPhone(envManager) ? envManager : null,
    });
  } catch (err) {
    // Concurrent first boot: another request created it.
    const again = await SystemSettings.findOne({ key: 'global' });
    if (again) return again;
    throw err;
  }
}

export interface SettingsPatch {
  targetGroupJid?: string | null;
  targetGroupName?: string | null;
  managerPhone?: string | null;
  weeklyReportEnabled?: boolean;
  extraAlertsEnabled?: boolean;
  sendParseConfirmations?: boolean;
}

export async function updateSettings(patch: SettingsPatch): Promise<SystemSettingsDoc> {
  const settings = await getSettings();
  if (patch.targetGroupJid !== undefined) settings.targetGroupJid = patch.targetGroupJid;
  if (patch.targetGroupName !== undefined) settings.targetGroupName = patch.targetGroupName;
  if (patch.managerPhone !== undefined) {
    settings.managerPhone = patch.managerPhone ? normalizePhone(patch.managerPhone) : null;
  }
  if (patch.weeklyReportEnabled !== undefined) settings.weeklyReportEnabled = patch.weeklyReportEnabled;
  if (patch.extraAlertsEnabled !== undefined) settings.extraAlertsEnabled = patch.extraAlertsEnabled;
  if (patch.sendParseConfirmations !== undefined) settings.sendParseConfirmations = patch.sendParseConfirmations;
  await settings.save();
  return settings;
}
