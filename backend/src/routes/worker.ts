import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Site } from '../models/Site.js';
import { WorkLog } from '../models/WorkLog.js';
import { authOf, requireAuth, requireRole } from '../middleware/auth.js';
import { gpsCheckIn, requestExtra, setCarToday } from '../services/assignmentService.js';
import { notFound, parseInput } from '../utils/http.js';
import { todayISO, tomorrowISO } from '../utils/time.js';
import { serializeLog, serializeSite } from './serializers.js';
import { extraAmount } from './schemas.js';

/** Mobile PWA endpoints for the logged-in painter. */
export const workerRouter = Router();
workerRouter.use(requireAuth, requireRole('WORKER'));

async function dayView(workerId: string, date: string) {
  const log = await WorkLog.findOne({ workerId, date }).lean();
  if (!log) return { date, log: null, site: null, teammates: [] as string[] };
  const site = await Site.findById(log.siteId).lean();
  const mates = await WorkLog.find({ date, siteId: log.siteId, workerId: { $ne: log.workerId } })
    .populate<{ workerId: { _id: unknown; name: string } }>('workerId', 'name')
    .lean();
  return {
    date,
    log: serializeLog(log),
    site: site ? serializeSite(site) : null,
    teammates: mates.map((m) => m.workerId?.name).filter((n): n is string => Boolean(n)),
  };
}

workerRouter.get('/today', async (req, res) => {
  const { userId } = authOf(req);
  const worker = await User.findById(userId).lean();
  if (!worker) throw notFound();
  const [today, tomorrow] = await Promise.all([dayView(userId, todayISO()), dayView(userId, tomorrowISO())]);
  res.json({
    worker: {
      id: worker._id.toString(),
      name: worker.name,
      language: worker.language,
      hasCar: worker.hasCar,
      carBonusAmount: worker.carBonusAmount,
      dailyRate: worker.dailyRate,
    },
    geofenceRadiusM: env.GEOFENCE_RADIUS_M,
    today,
    tomorrow: { date: tomorrow.date, site: tomorrow.site, teammates: tomorrow.teammates },
  });
});

workerRouter.patch('/today/car', async (req, res) => {
  const { userId } = authOf(req);
  const body = parseInput(z.object({ hasCarToday: z.boolean() }), req.body);
  const log = await setCarToday(userId, body.hasCarToday);
  res.json({ log: serializeLog(log.toObject()) });
});

workerRouter.post('/today/checkin', async (req, res) => {
  const { userId } = authOf(req);
  const body = parseInput(
    z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(100_000).nullable().optional(),
      hasCarToday: z.boolean().optional(),
    }),
    req.body,
  );
  const { log, distanceM } = await gpsCheckIn(userId, body);
  res.json({ log: serializeLog(log.toObject()), distanceM });
});

workerRouter.post('/today/extra', async (req, res) => {
  const { userId } = authOf(req);
  const body = parseInput(z.object({ amount: extraAmount }), req.body);
  const log = await requestExtra(userId, body.amount);
  res.json({ log: serializeLog(log.toObject()) });
});

workerRouter.get('/history', async (req, res) => {
  const { userId } = authOf(req);
  const logs = await WorkLog.find({ workerId: userId, status: 'CHECKED_IN' })
    .sort({ date: -1 })
    .limit(30)
    .populate<{ siteId: { _id: unknown; address: string; city: string } }>('siteId', 'address city')
    .lean();
  res.json({
    items: logs.map((l) => ({
      date: l.date,
      address: l.siteId ? `${l.siteId.address}${l.siteId.city ? `, ${l.siteId.city}` : ''}` : '',
      extraStatus: l.extraStatus,
      extraApproved: l.extraApproved,
      hasCarToday: l.hasCarToday,
      totalEarned: l.totalEarned,
    })),
  });
});
