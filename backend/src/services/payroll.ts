import { round2 } from '../utils/helpers.js';

export interface PayInput {
  status: string;
  snapshotDailyRate: number;
  hasCarToday: boolean;
  snapshotCarBonus: number;
  extraStatus: string;
  extraApproved: number;
}

/** PENDING / REJECTED / NONE extras are never paid. */
export function effectiveExtra(log: Pick<PayInput, 'extraStatus' | 'extraApproved'>): number {
  return log.extraStatus === 'APPROVED' || log.extraStatus === 'MODIFIED' ? log.extraApproved : 0;
}

/** totalPay = (1 + approvedExtra) * dailyRate + (hasCarToday ? carBonus : 0), regardless of check-in status. */
export function projectedDayTotal(log: PayInput): number {
  const rate = Number(log.snapshotDailyRate) || 0;
  const car = log.hasCarToday ? Number(log.snapshotCarBonus) || 0 : 0;
  return round2((1 + effectiveExtra(log)) * rate + car);
}

/** Money actually earned: only a verified (CHECKED_IN) day earns pay. */
export function calcDayTotal(log: PayInput): number {
  return log.status === 'CHECKED_IN' ? projectedDayTotal(log) : 0;
}

export interface PayBreakdown {
  baseRate: number;
  carBonus: number;
  extra: number;
  extraAmount: number;
  total: number;
}

export function payBreakdown(log: PayInput): PayBreakdown {
  const baseRate = Number(log.snapshotDailyRate) || 0;
  const carBonus = log.hasCarToday ? Number(log.snapshotCarBonus) || 0 : 0;
  const extra = effectiveExtra(log);
  return {
    baseRate,
    carBonus,
    extra,
    extraAmount: round2(extra * baseRate),
    total: calcDayTotal(log),
  };
}
