import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface ISystemSettings {
  _id: Types.ObjectId;
  key: 'global';
  /** WhatsApp group the AI parser listens to, e.g. 1203630xxxx@g.us */
  targetGroupJid: string | null;
  targetGroupName: string | null;
  /** Manager WhatsApp number (digits) that receives PDF reports and Extra alerts. */
  managerPhone: string | null;
  weeklyReportEnabled: boolean;
  extraAlertsEnabled: boolean;
  sendParseConfirmations: boolean;
  lastWeeklyReportAt: Date | null;
  updatedAt: Date;
  createdAt: Date;
}

const systemSettingsSchema = new Schema<ISystemSettings>(
  {
    key: { type: String, enum: ['global'], default: 'global', unique: true },
    targetGroupJid: { type: String, default: null, match: /@g\.us$/ },
    targetGroupName: { type: String, default: null },
    managerPhone: { type: String, default: null, match: /^\d{9,15}$/ },
    weeklyReportEnabled: { type: Boolean, default: true },
    extraAlertsEnabled: { type: Boolean, default: true },
    sendParseConfirmations: { type: Boolean, default: true },
    lastWeeklyReportAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'system_settings' },
);

systemSettingsSchema.set('toJSON', { versionKey: false });

export type SystemSettingsDoc = HydratedDocument<ISystemSettings>;
export const SystemSettings = model<ISystemSettings>('SystemSettings', systemSettingsSchema);
