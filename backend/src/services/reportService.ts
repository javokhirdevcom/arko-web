import { Types } from 'mongoose';
import { WorkLog } from '../models/WorkLog.js';
import { User } from '../models/User.js';
import { Site } from '../models/Site.js';
import { payBreakdown } from './payroll.js';
import { round2 } from '../utils/helpers.js';
import { notFound } from '../utils/http.js';

export interface DateRange {
  from: string;
  to: string;
}

interface PopulatedSite {
  _id: Types.ObjectId;
  address: string;
  city: string;
}
interface PopulatedWorker {
  _id: Types.ObjectId;
  name: string;
}

export interface WorkerReportRow {
  logId: string;
  date: string;
  siteId: string;
  address: string;
  city: string;
  baseRate: number;
  carBonus: number;
  extra: number;
  extraAmount: number;
  extraStatus: string;
  gpsVerified: boolean;
  total: number;
}

export interface Totals {
  days: number;
  baseTotal: number;
  carDays: number;
  carTotal: number;
  extraDays: number;
  extraTotal: number;
  grandTotal: number;
}

function emptyTotals(): Totals {
  return { days: 0, baseTotal: 0, carDays: 0, carTotal: 0, extraDays: 0, extraTotal: 0, grandTotal: 0 };
}

function addToTotals(t: Totals, row: { baseRate: number; carBonus: number; extra: number; extraAmount: number; total: number }) {
  t.days += 1;
  t.baseTotal = round2(t.baseTotal + row.baseRate);
  if (row.carBonus > 0) t.carDays += 1;
  t.carTotal = round2(t.carTotal + row.carBonus);
  t.extraDays = round2(t.extraDays + row.extra);
  t.extraTotal = round2(t.extraTotal + row.extraAmount);
  t.grandTotal = round2(t.grandTotal + row.total);
}

export interface WorkerReport {
  worker: { id: string; name: string; phone: string; dailyRate: number; hasCar: boolean };
  range: DateRange;
  rows: WorkerReportRow[];
  totals: Totals;
  pendingExtras: number;
}

export async function workerReport(workerId: string, range: DateRange): Promise<WorkerReport> {
  const worker = await User.findOne({ _id: workerId, role: 'WORKER' }).lean();
  if (!worker) throw notFound('Schilder niet gevonden');

  const logs = await WorkLog.find({ workerId: worker._id, date: { $gte: range.from, $lte: range.to }, status: 'CHECKED_IN' })
    .sort({ date: 1 })
    .populate<{ siteId: PopulatedSite }>('siteId', 'address city')
    .lean();

  const totals = emptyTotals();
  let pendingExtras = 0;
  const rows = logs.map((log) => {
    const b = payBreakdown(log);
    if (log.extraStatus === 'PENDING') pendingExtras += 1;
    const row: WorkerReportRow = {
      logId: log._id.toString(),
      date: log.date,
      siteId: log.siteId?._id.toString() ?? '',
      address: log.siteId?.address ?? '(verwijderd adres)',
      city: log.siteId?.city ?? '',
      baseRate: b.baseRate,
      carBonus: b.carBonus,
      extra: b.extra,
      extraAmount: b.extraAmount,
      extraStatus: log.extraStatus,
      gpsVerified: log.gpsVerified,
      total: b.total,
    };
    addToTotals(totals, row);
    return row;
  });

  return {
    worker: {
      id: worker._id.toString(),
      name: worker.name,
      phone: worker.phone,
      dailyRate: worker.dailyRate,
      hasCar: worker.hasCar,
    },
    range,
    rows,
    totals,
    pendingExtras,
  };
}

export interface SiteReportRow {
  logId: string;
  date: string;
  workerId: string;
  workerName: string;
  baseRate: number;
  carBonus: number;
  extra: number;
  extraAmount: number;
  extraStatus: string;
  total: number;
}

export async function siteReport(siteId: string, range: DateRange) {
  const site = await Site.findById(siteId).lean();
  if (!site) throw notFound('Adres niet gevonden');

  const logs = await WorkLog.find({ siteId: site._id, date: { $gte: range.from, $lte: range.to }, status: 'CHECKED_IN' })
    .sort({ date: 1 })
    .populate<{ workerId: PopulatedWorker }>('workerId', 'name')
    .lean();

  const totals = emptyTotals();
  const workers = new Set<string>();
  const rows: SiteReportRow[] = logs.map((log) => {
    const b = payBreakdown(log);
    const row: SiteReportRow = {
      logId: log._id.toString(),
      date: log.date,
      workerId: log.workerId?._id.toString() ?? '',
      workerName: log.workerId?.name ?? '(verwijderd)',
      baseRate: b.baseRate,
      carBonus: b.carBonus,
      extra: b.extra,
      extraAmount: b.extraAmount,
      extraStatus: log.extraStatus,
      total: b.total,
    };
    workers.add(row.workerId);
    addToTotals(totals, row);
    return row;
  });

  const firstDate = rows[0]?.date ?? null;
  const lastDate = rows.length ? rows[rows.length - 1].date : null;

  return {
    site: { id: site._id.toString(), address: site.address, city: site.city, status: site.status },
    range,
    rows,
    totals,
    uniqueWorkers: workers.size,
    firstDate,
    lastDate,
  };
}

export interface DailySummaryDay {
  date: string;
  workerCount: number;
  carCount: number;
  total: number;
  workers: Array<{ workerId: string; name: string; address: string; hasCar: boolean; extra: number; total: number }>;
}

export async function dailySummary(range: DateRange): Promise<{ range: DateRange; days: DailySummaryDay[]; grandTotal: number }> {
  const logs = await WorkLog.find({ date: { $gte: range.from, $lte: range.to }, status: 'CHECKED_IN' })
    .sort({ date: -1 })
    .populate<{ workerId: PopulatedWorker }>('workerId', 'name')
    .populate<{ siteId: PopulatedSite }>('siteId', 'address city')
    .lean();

  const byDate = new Map<string, DailySummaryDay>();
  let grandTotal = 0;
  for (const log of logs) {
    const b = payBreakdown(log);
    let day = byDate.get(log.date);
    if (!day) {
      day = { date: log.date, workerCount: 0, carCount: 0, total: 0, workers: [] };
      byDate.set(log.date, day);
    }
    day.workerCount += 1;
    if (b.carBonus > 0) day.carCount += 1;
    day.total = round2(day.total + b.total);
    grandTotal = round2(grandTotal + b.total);
    day.workers.push({
      workerId: log.workerId?._id.toString() ?? '',
      name: log.workerId?.name ?? '(verwijderd)',
      address: log.siteId ? `${log.siteId.address}${log.siteId.city ? `, ${log.siteId.city}` : ''}` : '',
      hasCar: b.carBonus > 0,
      extra: b.extra,
      total: b.total,
    });
  }
  const days = [...byDate.values()];
  days.forEach((d) => d.workers.sort((a, b) => a.name.localeCompare(b.name)));
  return { range, days, grandTotal };
}

export interface CrewReport {
  range: DateRange;
  workers: WorkerReport[];
  daily: DailySummaryDay[];
  grandTotal: number;
}

/** Weekly crew report: one section per painter who worked in the range. */
export async function crewReport(range: DateRange): Promise<CrewReport> {
  const workerIds = await WorkLog.distinct('workerId', {
    date: { $gte: range.from, $lte: range.to },
    status: 'CHECKED_IN',
  });
  const reports = await Promise.all(workerIds.map((id) => workerReport(id.toString(), range)));
  reports.sort((a, b) => a.worker.name.localeCompare(b.worker.name));
  const { days, grandTotal } = await dailySummary(range);
  return { range, workers: reports, daily: days.sort((a, b) => a.date.localeCompare(b.date)), grandTotal };
}
