import { Router } from 'express';
import { z } from 'zod';
import { ParseLog } from '../../models/ParseLog.js';
import { User } from '../../models/User.js';
import { whatsapp } from '../../services/whatsapp/whatsappService.js';
import { getSettings, updateSettings } from '../../services/settingsService.js';
import { isParserConfigured } from '../../services/openaiParser.js';
import { processManualText } from '../../services/messageProcessor.js';
import { geocoderProvider } from '../../services/geocoder.js';
import { env } from '../../config/env.js';
import { isValidPhone, normalizePhone } from '../../utils/helpers.js';
import { HttpError, parseInput, unprocessable } from '../../utils/http.js';

export const systemRouter = Router();

// ---------------------------------------------------------------- WhatsApp
systemRouter.get('/whatsapp/status', (_req, res) => {
  res.json(whatsapp.snapshot());
});

systemRouter.get('/whatsapp/groups', async (req, res) => {
  if (!whatsapp.isConnected()) throw new HttpError(503, 'WhatsApp is niet verbonden', 'WA_DISCONNECTED');
  const q = parseInput(z.object({ refresh: z.enum(['true', 'false']).optional() }), req.query);
  res.json({ items: await whatsapp.listGroups(q.refresh === 'true') });
});

systemRouter.post('/whatsapp/restart', async (_req, res) => {
  await whatsapp.restart();
  res.json(whatsapp.snapshot());
});

/** Unlinks the device and shows a new QR code (use when switching WhatsApp accounts). */
systemRouter.post('/whatsapp/logout', async (_req, res) => {
  await whatsapp.resetSession();
  res.json(whatsapp.snapshot());
});

systemRouter.post('/whatsapp/test', async (_req, res) => {
  const settings = await getSettings();
  if (!settings.managerPhone) throw unprocessable('Manager-nummer is niet ingesteld');
  if (!whatsapp.isConnected()) throw new HttpError(503, 'WhatsApp is niet verbonden', 'WA_DISCONNECTED');
  await whatsapp.sendText(settings.managerPhone, '✅ ARKO-WEB testbericht: meldingen werken.');
  res.json({ sent: true });
});

// ---------------------------------------------------------------- Settings
systemRouter.get('/settings', async (_req, res) => {
  const s = await getSettings();
  res.json({
    settings: {
      targetGroupJid: s.targetGroupJid,
      targetGroupName: s.targetGroupName,
      managerPhone: s.managerPhone,
      weeklyReportEnabled: s.weeklyReportEnabled,
      extraAlertsEnabled: s.extraAlertsEnabled,
      sendParseConfirmations: s.sendParseConfirmations,
      lastWeeklyReportAt: s.lastWeeklyReportAt,
    },
    system: {
      openaiConfigured: isParserConfigured(),
      openaiModel: env.OPENAI_MODEL,
      geocoder: geocoderProvider(),
      timezone: env.TIMEZONE,
      geofenceRadiusM: env.GEOFENCE_RADIUS_M,
      weeklyReportCron: env.WEEKLY_REPORT_CRON,
    },
  });
});

systemRouter.put('/settings', async (req, res) => {
  const body = parseInput(
    z.object({
      targetGroupJid: z
        .string()
        .regex(/@g\.us$/, 'Ongeldige groep')
        .nullable()
        .optional(),
      targetGroupName: z.string().max(200).nullable().optional(),
      managerPhone: z
        .string()
        .max(30)
        .nullable()
        .optional()
        .transform((v) => (v ? normalizePhone(v) : v))
        .refine((v) => !v || isValidPhone(v), 'Ongeldig telefoonnummer'),
      weeklyReportEnabled: z.boolean().optional(),
      extraAlertsEnabled: z.boolean().optional(),
      sendParseConfirmations: z.boolean().optional(),
    }),
    req.body,
  );
  const s = await updateSettings(body);
  res.json({
    settings: {
      targetGroupJid: s.targetGroupJid,
      targetGroupName: s.targetGroupName,
      managerPhone: s.managerPhone,
      weeklyReportEnabled: s.weeklyReportEnabled,
      extraAlertsEnabled: s.extraAlertsEnabled,
      sendParseConfirmations: s.sendParseConfirmations,
      lastWeeklyReportAt: s.lastWeeklyReportAt,
    },
  });
});

// ---------------------------------------------------------------- AI parser
/** Test (dryRun) or apply a manager message without WhatsApp. */
systemRouter.post('/parser/run', async (req, res) => {
  const body = parseInput(
    z.object({ text: z.string().trim().min(3).max(6000), apply: z.boolean().default(false), postedAt: z.string().datetime().optional() }),
    req.body,
  );
  if (!isParserConfigured()) throw unprocessable('OPENAI_API_KEY is niet ingesteld op de server');
  const log = await processManualText(body.text, { apply: body.apply, postedAt: body.postedAt ? new Date(body.postedAt) : undefined });
  const ids = (log.result as { assignments?: Array<{ workerIds: string[] }> } | null)?.assignments?.flatMap((a) => a.workerIds) ?? [];
  const names = await User.find({ _id: { $in: ids } }).select('name').lean();
  res.json({
    log: log.toJSON(),
    workerNames: Object.fromEntries(names.map((n) => [n._id.toString(), n.name])),
  });
});

systemRouter.get('/parser/logs', async (req, res) => {
  const q = parseInput(z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }), req.query);
  const logs = await ParseLog.find().sort({ createdAt: -1 }).limit(q.limit).lean();
  res.json({ items: logs });
});
