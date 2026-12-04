import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { calcDayTotal } from '../services/payroll.js';

export const WORKLOG_STATUSES = ['PLANNED', 'CHECKED_IN', 'ABSENT'] as const;
export type WorkLogStatus = (typeof WORKLOG_STATUSES)[number];
export const EXTRA_VALUES = [0, 0.5, 1] as const;
export type ExtraValue = (typeof EXTRA_VALUES)[number];
export const EXTRA_STATUSES = ['NONE', 'PENDING', 'APPROVED', 'MODIFIED', 'REJECTED'] as const;
export type ExtraStatus = (typeof EXTRA_STATUSES)[number];
export const WORKLOG_SOURCES = ['WHATSAPP', 'MANUAL'] as const;
export type WorkLogSource = (typeof WORKLOG_SOURCES)[number];

export interface IWorkLog {
  _id: Types.ObjectId;
  /** Company-local calendar day, YYYY-MM-DD */
  date: string;
  workerId: Types.ObjectId;
  siteId: Types.ObjectId;
  status: WorkLogStatus;
  source: WorkLogSource;
  parseLogId?: Types.ObjectId | null;
  checkInTime?: Date | null;
  checkInCoords?: { lat: number; lng: number } | null;
  checkInDistanceM?: number | null;
  checkInAccuracyM?: number | null;
  gpsVerified: boolean;
  manualCheckIn: boolean;
  snapshotDailyRate: number;
  hasCarToday: boolean;
  snapshotCarBonus: number;
  extraRequested: ExtraValue;
  extraApproved: ExtraValue;
  extraStatus: ExtraStatus;
  extraRequestedAt?: Date | null;
  extraDecidedAt?: Date | null;
  extraDecidedBy?: Types.ObjectId | null;
  /** Auto-calculated in the pre-save hook. Only CHECKED_IN days earn money. */
  totalEarned: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const extraValidator = {
  validator: (v: number) => (EXTRA_VALUES as readonly number[]).includes(v),
  message: 'Extra moet 0, 0.5 of 1 zijn',
};

const workLogSchema = new Schema<IWorkLog>(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    workerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    siteId: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
    status: { type: String, enum: WORKLOG_STATUSES, default: 'PLANNED' },
    source: { type: String, enum: WORKLOG_SOURCES, default: 'MANUAL' },
    parseLogId: { type: Schema.Types.ObjectId, ref: 'ParseLog', default: null },
    checkInTime: { type: Date, default: null },
    checkInCoords: {
      type: new Schema({ lat: { type: Number, required: true }, lng: { type: Number, required: true } }, { _id: false }),
      default: null,
    },
    checkInDistanceM: { type: Number, default: null },
    checkInAccuracyM: { type: Number, default: null },
    gpsVerified: { type: Boolean, default: false },
    manualCheckIn: { type: Boolean, default: false },
    snapshotDailyRate: { type: Number, required: true, min: 0 },
    hasCarToday: { type: Boolean, default: false },
    snapshotCarBonus: { type: Number, default: 50, min: 0 },
    extraRequested: { type: Number, default: 0, validate: extraValidator },
    extraApproved: { type: Number, default: 0, validate: extraValidator },
    extraStatus: { type: String, enum: EXTRA_STATUSES, default: 'NONE', index: true },
    extraRequestedAt: { type: Date, default: null },
    extraDecidedAt: { type: Date, default: null },
    extraDecidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    totalEarned: { type: Number, default: 0 },
    notes: { type: String, maxlength: 500 },
  },
  { timestamps: true },
);

// One record per painter per day: re-posting an assignment moves the painter instead of duplicating pay.
workLogSchema.index({ workerId: 1, date: 1 }, { unique: true });
workLogSchema.index({ date: 1, siteId: 1 });
workLogSchema.index({ siteId: 1, date: 1 });

workLogSchema.pre('save', function () {
  // Extras that are not approved can never carry an approved amount.
  if (this.extraStatus !== 'APPROVED' && this.extraStatus !== 'MODIFIED') this.extraApproved = 0;
  if (this.extraStatus === 'NONE') this.extraRequested = 0;
  this.totalEarned = calcDayTotal(this);
});

workLogSchema.set('toJSON', { versionKey: false });

export type WorkLogDoc = HydratedDocument<IWorkLog>;
export const WorkLog = model<IWorkLog>('WorkLog', workLogSchema);
