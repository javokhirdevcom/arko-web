import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { WorkLog } from '../../models/WorkLog.js';
import { isValidPhone, normalizePhone } from '../../utils/helpers.js';
import { badRequest, notFound, parseInput } from '../../utils/http.js';
import { tomorrowISO } from '../../utils/time.js';
import { idParams, isoDate, pinSchema } from '../schemas.js';
import { serializeSite } from '../serializers.js';

export const workersRouter = Router();

const phoneSchema = z
  .string()
  .min(6)
  .max(30)
  .transform(normalizePhone)
  .refine(isValidPhone, 'Ongeldig telefoonnummer');

const aliasesSchema = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .transform((list) => [...new Set(list)]);

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  aliases: aliasesSchema.default([]),
  phone: phoneSchema,
  pin: pinSchema,
  dailyRate: z.number().min(0).max(5000).default(150),
  hasCar: z.boolean().default(false),
  carBonusAmount: z.number().min(0).max(1000).default(50),
  language: z.enum(['nl', 'tr', 'uz']).default('nl'),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    aliases: aliasesSchema,
    phone: phoneSchema,
    pin: pinSchema,
    dailyRate: z.number().min(0).max(5000),
    hasCar: z.boolean(),
    carBonusAmount: z.number().min(0).max(1000),
    isActive: z.boolean(),
    language: z.enum(['nl', 'tr', 'uz']),
  })
  .partial();

function serializeWorker(u: {
  _id: { toString(): string };
  name: string;
  aliases: string[];
  phone: string;
  dailyRate: number;
  hasCar: boolean;
  carBonusAmount: number;
  isActive: boolean;
  language: string;
}) {
  return {
    id: u._id.toString(),
    name: u.name,
    aliases: u.aliases,
    phone: u.phone,
    dailyRate: u.dailyRate,
    hasCar: u.hasCar,
    carBonusAmount: u.carBonusAmount,
    isActive: u.isActive,
    language: u.language,
  };
}

workersRouter.get('/', async (req, res) => {
  const q = parseInput(z.object({ includeInactive: z.enum(['true', 'false']).optional() }), req.query);
  const filter = q.includeInactive === 'true' ? { role: 'WORKER' } : { role: 'WORKER', isActive: true };
  const workers = await User.find(filter).sort({ isActive: -1, name: 1 }).lean();
  res.json({ items: workers.map(serializeWorker) });
});

workersRouter.post('/', async (req, res) => {
  const body = parseInput(createSchema, req.body);
  const worker = await User.create({
    name: body.name,
    aliases: body.aliases,
    phone: body.phone,
    pinCode: await bcrypt.hash(body.pin, 10),
    role: 'WORKER',
    dailyRate: body.dailyRate,
    hasCar: body.hasCar,
    carBonusAmount: body.carBonusAmount,
    language: body.language,
  });
  res.status(201).json({ item: serializeWorker(worker) });
});

/** Tomorrow's status matrix: who is scheduled where vs. who has no work. */
workersRouter.get('/roster', async (req, res) => {
  const q = parseInput(z.object({ date: isoDate.optional() }), req.query);
  const date = q.date ?? tomorrowISO();
  const [workers, logs] = await Promise.all([
    User.find({ role: 'WORKER', isActive: true }).sort({ name: 1 }).lean(),
    WorkLog.find({ date })
      .populate<{ siteId: Parameters<typeof serializeSite>[0] }>('siteId', 'address city lat lng status geocodeStatus')
      .lean(),
  ]);
  const byWorker = new Map(logs.map((l) => [l.workerId.toString(), l]));
  const scheduled: Array<{ worker: ReturnType<typeof serializeWorker>; logId: string; status: string; hasCarToday: boolean; site: ReturnType<typeof serializeSite> | null }> = [];
  const unassigned: Array<ReturnType<typeof serializeWorker> & { absent: boolean }> = [];
  for (const w of workers) {
    const log = byWorker.get(w._id.toString());
    if (log && log.status !== 'ABSENT') {
      scheduled.push({
        worker: serializeWorker(w),
        logId: log._id.toString(),
        status: log.status,
        hasCarToday: log.hasCarToday,
        site: log.siteId ? serializeSite(log.siteId) : null,
      });
    } else {
      unassigned.push({ ...serializeWorker(w), absent: Boolean(log) });
    }
  }
  scheduled.sort((a, b) => (a.site?.address ?? '').localeCompare(b.site?.address ?? '') || a.worker.name.localeCompare(b.worker.name));
  res.json({ date, scheduled, unassigned });
});

workersRouter.get('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const worker = await User.findOne({ _id: id, role: 'WORKER' }).lean();
  if (!worker) throw notFound('Schilder niet gevonden');
  res.json({ item: serializeWorker(worker) });
});

workersRouter.patch('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const body = parseInput(updateSchema, req.body);
  if (Object.keys(body).length === 0) throw badRequest('Niets om bij te werken');
  const worker = await User.findOne({ _id: id, role: 'WORKER' });
  if (!worker) throw notFound('Schilder niet gevonden');
  if (body.name !== undefined) worker.name = body.name;
  if (body.aliases !== undefined) worker.aliases = body.aliases;
  if (body.phone !== undefined) worker.phone = body.phone;
  if (body.pin !== undefined) worker.pinCode = await bcrypt.hash(body.pin, 10);
  if (body.dailyRate !== undefined) worker.dailyRate = body.dailyRate;
  if (body.hasCar !== undefined) worker.hasCar = body.hasCar;
  if (body.carBonusAmount !== undefined) worker.carBonusAmount = body.carBonusAmount;
  if (body.isActive !== undefined) worker.isActive = body.isActive;
  if (body.language !== undefined) worker.language = body.language;
  await worker.save();
  res.json({ item: serializeWorker(worker) });
});

/**
 * Deactivates a painter. Payroll history must stay intact, so painters with work logs
 * are never hard-deleted; a painter without any history is removed completely.
 */
workersRouter.delete('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const worker = await User.findOne({ _id: id, role: 'WORKER' });
  if (!worker) throw notFound('Schilder niet gevonden');
  const hasHistory = await WorkLog.exists({ workerId: worker._id });
  if (hasHistory) {
    worker.isActive = false;
    await worker.save();
    await WorkLog.deleteMany({ workerId: worker._id, status: 'PLANNED', date: { $gte: tomorrowISO() } });
    res.json({ deactivated: true, deleted: false });
    return;
  }
  await worker.deleteOne();
  res.json({ deactivated: false, deleted: true });
});
