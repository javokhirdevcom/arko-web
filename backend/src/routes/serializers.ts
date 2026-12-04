import type { Types } from 'mongoose';
import type { IWorkLog } from '../models/WorkLog.js';
import type { ISite } from '../models/Site.js';
import { payBreakdown, projectedDayTotal } from '../services/payroll.js';

type LeanLog = Omit<IWorkLog, 'workerId' | 'siteId'> & {
  workerId: Types.ObjectId | { _id: Types.ObjectId };
  siteId: Types.ObjectId | { _id: Types.ObjectId };
};

function idOf(ref: Types.ObjectId | { _id: Types.ObjectId }): string {
  return '_id' in ref ? ref._id.toString() : (ref as Types.ObjectId).toString();
}

export function serializeLog(log: LeanLog) {
  const b = payBreakdown(log);
  return {
    id: log._id.toString(),
    date: log.date,
    workerId: idOf(log.workerId),
    siteId: idOf(log.siteId),
    status: log.status,
    source: log.source,
    checkInTime: log.checkInTime ?? null,
    checkInDistanceM: log.checkInDistanceM ?? null,
    gpsVerified: log.gpsVerified,
    manualCheckIn: log.manualCheckIn,
    snapshotDailyRate: log.snapshotDailyRate,
    hasCarToday: log.hasCarToday,
    snapshotCarBonus: log.snapshotCarBonus,
    extraRequested: log.extraRequested,
    extraApproved: log.extraApproved,
    extraStatus: log.extraStatus,
    extraRequestedAt: log.extraRequestedAt ?? null,
    totalEarned: log.totalEarned,
    projectedTotal: projectedDayTotal(log),
    breakdown: b,
    notes: log.notes ?? null,
  };
}

export function serializeSite(site: Pick<ISite, '_id' | 'address' | 'city' | 'lat' | 'lng' | 'status' | 'geocodeStatus'> & { geocodeDisplayName?: string | null }) {
  return {
    id: site._id.toString(),
    address: site.address,
    city: site.city,
    lat: site.lat,
    lng: site.lng,
    status: site.status,
    geocodeStatus: site.geocodeStatus,
    geocodeDisplayName: site.geocodeDisplayName ?? null,
  };
}
