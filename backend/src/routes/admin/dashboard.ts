import { Router } from 'express';
import { z } from 'zod';
import { WorkLog } from '../../models/WorkLog.js';
import { User } from '../../models/User.js';
import { projectedDayTotal } from '../../services/payroll.js';
import { round2 } from '../../utils/helpers.js';
import { parseInput } from '../../utils/http.js';
import { todayISO, tomorrowISO } from '../../utils/time.js';
import { serializeLog, serializeSite } from '../serializers.js';

export const dashboardRouter = Router();

type SiteRef = Parameters<typeof serializeSite>[0];

/** Map data: one entry per site with its painters for today (live) or tomorrow (planned). */
dashboardRouter.get('/map', async (req, res) => {
  const q = parseInput(z.object({ day: z.enum(['today', 'tomorrow']).default('today') }), req.query);
  const date = q.day === 'today' ? todayISO() : tomorrowISO();
  const logs = await WorkLog.find({ date, status: { $ne: 'ABSENT' } })
    .populate<{ workerId: { _id: unknown; name: string } }>('workerId', 'name')
    .populate<{ siteId: SiteRef }>('siteId', 'address city lat lng status geocodeStatus geocodeDisplayName')
    .lean();

  const sites = new Map<
    string,
    {
      site: ReturnType<typeof serializeSite>;
      workers: Array<ReturnType<typeof serializeLog> & { workerName: string }>;
      actualCost: number;
      projectedCost: number;
      checkedIn: number;
      cars: number;
    }
  >();
  for (const log of logs) {
    if (!log.siteId) continue;
    const key = log.siteId._id.toString();
    let entry = sites.get(key);
    if (!entry) {
      entry = { site: serializeSite(log.siteId), workers: [], actualCost: 0, projectedCost: 0, checkedIn: 0, cars: 0 };
      sites.set(key, entry);
    }
    entry.workers.push({ ...serializeLog(log as never), workerName: log.workerId?.name ?? '' });
    entry.actualCost = round2(entry.actualCost + log.totalEarned);
    entry.projectedCost = round2(entry.projectedCost + projectedDayTotal(log));
    if (log.status === 'CHECKED_IN') entry.checkedIn += 1;
    if (log.hasCarToday) entry.cars += 1;
  }
  const items = [...sites.values()].sort((a, b) => a.site.address.localeCompare(b.site.address));
  items.forEach((s) => s.workers.sort((a, b) => a.workerName.localeCompare(b.workerName)));
  res.json({ date, day: q.day, items });
});

dashboardRouter.get('/kpis', async (_req, res) => {
  const date = todayISO();
  const [logs, pendingExtras, activeWorkers, tomorrowCount] = await Promise.all([
    WorkLog.find({ date, status: { $ne: 'ABSENT' } }).lean(),
    WorkLog.countDocuments({ extraStatus: 'PENDING' }),
    User.countDocuments({ role: 'WORKER', isActive: true }),
    WorkLog.countDocuments({ date: tomorrowISO(), status: { $ne: 'ABSENT' } }),
  ]);
  const checkedIn = logs.filter((l) => l.status === 'CHECKED_IN');
  res.json({
    date,
    activePaintersToday: checkedIn.length,
    plannedToday: logs.length,
    notCheckedIn: logs.length - checkedIn.length,
    carsUsedToday: checkedIn.filter((l) => l.hasCarToday).length,
    pendingExtras,
    totalWageCostToday: round2(checkedIn.reduce((s, l) => s + l.totalEarned, 0)),
    projectedWageCostToday: round2(logs.reduce((s, l) => s + projectedDayTotal(l), 0)),
    activeWorkers,
    plannedTomorrow: tomorrowCount,
  });
});
