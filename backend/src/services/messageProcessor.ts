import { randomUUID } from 'node:crypto';
import { ParseLog, type ParseLogDoc } from '../models/ParseLog.js';
import { User } from '../models/User.js';
import { getSettings } from './settingsService.js';
import { defaultAssignmentDate, isParserConfigured, parseManagerMessage, type ParserWorker } from './openaiParser.js';
import { applyAssignments, type ApplySummary } from './assignmentService.js';
import { notifyManager } from './notifier.js';
import type { IncomingGroupMessage } from './whatsapp/whatsappService.js';
import { logger } from '../utils/logger.js';
import { formatDateNl, weekdayNameNl } from '../utils/time.js';

async function loadActiveWorkers(): Promise<ParserWorker[]> {
  const workers = await User.find({ role: 'WORKER', isActive: true }).select('name aliases').sort({ name: 1 }).lean();
  return workers.map((w) => ({ id: w._id.toString(), name: w.name, aliases: w.aliases ?? [] }));
}

function confirmationText(summary: ApplySummary, unmatched: string[]): string {
  const lines = [`✅ *Planning ${weekdayNameNl(summary.date)} ${formatDateNl(summary.date)}* verwerkt`];
  for (const s of summary.sites) {
    const names = s.workers.map((w) => (w.action === 'locked' ? `${w.name} (al ingecheckt elders)` : w.name)).join(', ');
    lines.push(`📍 ${s.address}${s.city ? `, ${s.city}` : ''}${s.geocoded ? '' : ' ⚠️ locatie niet gevonden'}: ${names}`);
  }
  if (unmatched.length) lines.push(`❓ Onbekende namen: ${unmatched.join(', ')} — voeg ze toe als alias.`);
  if (summary.errors.length) lines.push(`⚠️ Fouten: ${summary.errors.join('; ')}`);
  return lines.join('\n');
}

// Messages are processed one at a time so two messages about the same painter cannot race.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

async function runParse(log: ParseLogDoc, options: { apply: boolean; confirm: boolean }): Promise<ParseLogDoc> {
  try {
    const workers = await loadActiveWorkers();
    const outcome = await parseManagerMessage({ text: log.text, postedAt: log.postedAt, workers });
    log.aiModel = outcome.model;
    log.durationMs = outcome.durationMs;
    log.promptTokens = outcome.promptTokens;
    log.completionTokens = outcome.completionTokens;
    log.result = outcome.result;
    log.unmatchedNames = outcome.result.unmatchedNames;

    if (!outcome.result.isAssignment) {
      log.status = options.apply ? 'IGNORED' : 'DRY_RUN';
      if (options.apply && options.confirm && outcome.result.unmatchedNames.length) {
        await notifyManager(
          `❓ Planning niet verwerkt: onbekende namen ${outcome.result.unmatchedNames.join(', ')}. Voeg ze toe als schilder of alias.`,
        );
      }
      await log.save();
      return log;
    }

    if (!options.apply) {
      log.status = 'DRY_RUN';
      await log.save();
      return log;
    }

    const summary = await applyAssignments({
      date: outcome.result.date,
      assignments: outcome.result.assignments,
      source: log.source === 'WHATSAPP' ? 'WHATSAPP' : 'MANUAL',
      parseLogId: log._id,
    });
    log.applied = summary;
    log.appliedCount = summary.appliedCount;
    log.status = summary.errors.length || outcome.result.unmatchedNames.length ? 'PARTIAL' : 'APPLIED';
    if (summary.errors.length) log.error = summary.errors.join('; ');
    await log.save();

    if (options.confirm) await notifyManager(confirmationText(summary, outcome.result.unmatchedNames));
    return log;
  } catch (err) {
    log.status = 'ERROR';
    log.error = err instanceof Error ? err.message : String(err);
    await log.save();
    logger.error({ err, parseLogId: log._id.toString() }, 'Parsing failed');
    return log;
  }
}

/** Entry point for WhatsApp group messages. */
export async function handleGroupMessage(msg: IncomingGroupMessage): Promise<void> {
  const settings = await getSettings();
  if (!settings.targetGroupJid || msg.groupJid !== settings.targetGroupJid) return;
  if (msg.text.length < 5) return;
  if (!isParserConfigured()) {
    logger.warn('Group message received but OPENAI_API_KEY is missing');
    return;
  }

  let log: ParseLogDoc;
  try {
    log = await ParseLog.create({
      messageId: `${msg.groupJid}:${msg.id}`,
      source: 'WHATSAPP',
      groupJid: msg.groupJid,
      sender: msg.sender,
      text: msg.text.slice(0, 8000),
      postedAt: msg.timestamp,
      defaultDate: defaultAssignmentDate(msg.timestamp),
    });
  } catch (err) {
    if ((err as { code?: unknown }).code === 11000) return; // already processed (WhatsApp re-delivery)
    throw err;
  }

  await enqueue(() => runParse(log, { apply: true, confirm: settings.sendParseConfirmations }));
}

/** Manual entry from the dashboard: same pipeline, optionally as a dry run. */
export async function processManualText(text: string, opts: { apply: boolean; postedAt?: Date }): Promise<ParseLogDoc> {
  if (!isParserConfigured()) throw new Error('OPENAI_API_KEY is niet ingesteld');
  const postedAt = opts.postedAt ?? new Date();
  const log = await ParseLog.create({
    messageId: `manual:${randomUUID()}`,
    source: 'MANUAL',
    groupJid: null,
    sender: null,
    text: text.slice(0, 8000),
    postedAt,
    defaultDate: defaultAssignmentDate(postedAt),
  });
  return enqueue(() => runParse(log, { apply: opts.apply, confirm: false }));
}
