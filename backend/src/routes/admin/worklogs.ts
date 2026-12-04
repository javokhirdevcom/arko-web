import { Router } from 'express';
import { z } from 'zod';
import { Site } from '../../models/Site.js';
import { User } from '../../models/User.js';
import { WorkLog } from '../../models/WorkLog.js';
import { assignWorker, decideExtra, findOrCreateSite, manualCheckIn } from '../../services/assignmentService.js';
import { authOf } from '../../middleware/auth.js';
import { badRequest, notFound, parseInput } from '../../utils/http.js';
import { todayISO } from '../../utils/time.js';
import { extraAmount, idParams, isoDate, objectId } from '../schemas.js';
import { serializeLog } from '../serializers.js';

export const worklogsRouter = Router();

worklogsRouter.get('/', async (req, res) => {
  const q = parseInput(z.object({ date: isoDate.optional() }), req.query);
  const date = q.date ?? todayISO();
  const logs = await WorkLog.find({ date })
    .populate<{ workerId: { _id: unknown; name: string } }>('workerId', 'name')
    .populate<{ siteId: { _id: unknown; address: string; city: string } }>('siteId', 'address city')
    .lean();
  res.json({
    date,
    items: logs.map((l) => ({
      ...serializeLog(l as never),
      workerName: l.workerId?.name ?? '',
      address: l.siteId?.address ?? '',
      city: l.siteId?.city ?? '',
    })),
  });
});

/** All PENDING extras, newest first, with worker + address for the approval panel. */
worklogsRouter.get('/extras/pending', async (_req, res) => {
  const logs = await WorkLog.find({ extraStatus: 'PENDING' })
    .sort({ extraRequestedAt: -1 })
    .limit(200)
    .populate<{ workerId: { _id: unknown; name: string } }>('workerId', 'name')
    .populate<{ siteId: { _id: unknown; address: string; city: string } }>('siteId', 'address city')
    .lean();
  res.json({
    items: logs.map((l) => ({
      ...serializeLog(l as never),
      workerName: l.workerId?.name ?? '',
      address: l.siteId?.address ?? '',
      city: l.siteId?.city ?? '',
    })),
  });
});

/** Manual assign / move: by existing siteId or by a new address. */
worklogsRouter.post('/', async (req, res) => {
  const body = parseInput(
    z
      .object({
        workerId: objectId,
        date: isoDate,
        siteId: objectId.optional(),
        address: z.string().trim().min(3).max(200).optional(),
        city: z.string().trim().max(100).default(''),
        hasCarToday: z.boolean().optional(),
        markCheckedIn: z.boolean().default(false),
      })
      .refine((b) => Boolean(b.siteId) !== Boolean(b.address), 'Geef een bestaand adres óf een nieuw adres op'),
    req.body,
  );

  let siteObjectId;
  if (body.siteId) {
    const site = await Site.findById(body.siteId);
    if (!site) throw notFound('Adres niet gevonden');
    if (site.status === 'COMPLETED') {
      site.status = 'ACTIVE';
      await site.save();
    }
    siteObjectId = site._id;
  } else {
    siteObjectId = (await findOrCreateSite(body.address ?? '', body.city))._id;
  }

  const { log, action } = await assignWorker({
    workerId: body.workerId,
    siteId: siteObjectId,
    date: body.date,
    source: 'MANUAL',
    hasCarToday: body.hasCarToday,
  });
  const final = body.markCheckedIn ? await manualCheckIn(log._id.toString(), 'Handmatig ingecheckt door beheerder') : log;
  res.status(action === 'created' ? 201 : 200).json({ action, item: serializeLog(final.toObject()) });
});

worklogsRouter.patch('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const body = parseInput(
    z
      .object({
        siteId: objectId,
        status: z.enum(['PLANNED', 'ABSENT']),
        hasCarToday: z.boolean(),
        snapshotDailyRate: z.number().min(0).max(5000),
        notes: z.string().max(500),
      })
      .partial(),
    req.body,
  );
  const log = await WorkLog.findById(id);
  if (!log) throw notFound('Werkregistratie niet gevonden');

  if (body.siteId !== undefined) {
    const site = await Site.findById(body.siteId).select('_id').lean();
    if (!site) throw notFound('Adres niet gevonden');
    log.siteId = site._id;
  }
  if (body.status !== undefined) {
    // Undo a check-in (e.g. wrong person) or mark absent: both clear any check-in data.
    log.status = body.status;
    log.checkInTime = null;
    log.checkInCoords = null;
    log.checkInDistanceM = null;
    log.checkInAccuracyM = null;
    log.gpsVerified = false;
    log.manualCheckIn = false;
  }
  if (body.hasCarToday !== undefined) log.hasCarToday = body.hasCarToday;
  if (body.snapshotDailyRate !== undefined) log.snapshotDailyRate = body.snapshotDailyRate;
  if (body.notes !== undefined) log.notes = body.notes;
  await log.save();
  res.json({ item: serializeLog(log.toObject()) });
});

/** Manager marks a painter checked-in (e.g. phone battery died). */
worklogsRouter.post('/:id/checkin', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const body = parseInput(z.object({ note: z.string().max(500).optional() }).default({}), req.body ?? {});
  const log = await manualCheckIn(id, body.note ?? 'Handmatig ingecheckt door beheerder');
  res.json({ item: serializeLog(log.toObject()) });
});

/** Approve as requested / modify & approve / reject. */
worklogsRouter.post('/:id/extra', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const body = parseInput(
    z.object({ decision: z.enum(['APPROVE', 'MODIFY', 'REJECT']), amount: extraAmount.optional() }),
    req.body,
  );
  if (body.decision === 'MODIFY' && body.amount === undefined) throw badRequest('Kies 0.5 of 1.0');
  const { userId } = authOf(req);
  const log = await decideExtra(id, body.decision, body.amount, userId);
  const [worker, site] = await Promise.all([
    User.findById(log.workerId).select('name').lean(),
    Site.findById(log.siteId).select('address city').lean(),
  ]);
  res.json({
    item: { ...serializeLog(log.toObject()), workerName: worker?.name ?? '', address: site?.address ?? '', city: site?.city ?? '' },
  });
});

worklogsRouter.delete('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const log = await WorkLog.findById(id);
  if (!log) throw notFound('Werkregistratie niet gevonden');
  await log.deleteOne();
  res.json({ deleted: true });
});
