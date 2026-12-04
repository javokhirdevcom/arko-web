import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { Site, type SiteDoc } from '../models/Site.js';
import { User } from '../models/User.js';
import { WorkLog, type WorkLogDoc, type WorkLogSource, type ExtraValue } from '../models/WorkLog.js';
import { geocodeAddress } from './geocoder.js';
import { notifyExtraRequested } from './notifier.js';
import { cleanText, haversineMeters, normalizeAddressKey } from '../utils/helpers.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/http.js';
import { todayISO } from '../utils/time.js';
import { logger } from '../utils/logger.js';

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Finds a site by normalised address or creates + geocodes it. Re-tries geocoding for sites that failed before. */
export async function findOrCreateSite(rawAddress: string, rawCity: string): Promise<SiteDoc> {
  const address = cleanText(rawAddress);
  const city = cleanText(rawCity);
  if (!address) throw badRequest('Adres is verplicht');
  const addressKey = normalizeAddressKey(address, city);

  let site = await Site.findOne({ addressKey });
  if (!site) {
    try {
      site = await Site.create({ address, city, addressKey, status: 'ACTIVE' });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      site = await Site.findOne({ addressKey });
      if (!site) throw err;
    }
  }

  if (site.status === 'COMPLETED') site.status = 'ACTIVE';
  if (site.geocodeStatus === 'FAILED' || site.lat === null || site.lng === null) {
    const geo = await geocodeAddress(address, city);
    if (geo) {
      site.lat = geo.lat;
      site.lng = geo.lng;
      site.geocodeStatus = 'OK';
      site.geocodeDisplayName = geo.displayName;
      if (!site.city && geo.city) site.city = geo.city;
    } else {
      site.geocodeStatus = 'FAILED';
      logger.warn({ address, city }, 'Address could not be geocoded');
    }
  }
  await site.save();
  return site;
}

export type AssignAction = 'created' | 'moved' | 'unchanged' | 'locked';

/**
 * Plans a painter on a site for a date. One WorkLog per painter per day:
 * an existing PLANNED/ABSENT record is moved; a CHECKED_IN record is only moved by a manual override.
 */
export async function assignWorker(params: {
  workerId: string | Types.ObjectId;
  siteId: Types.ObjectId;
  date: string;
  source: WorkLogSource;
  parseLogId?: Types.ObjectId | null;
  hasCarToday?: boolean;
}): Promise<{ log: WorkLogDoc; action: AssignAction }> {
  const worker = await User.findOne({ _id: params.workerId, role: 'WORKER' });
  if (!worker) throw notFound('Schilder niet gevonden');
  if (!worker.isActive) throw unprocessable(`${worker.name} is niet actief`);

  const existing = await WorkLog.findOne({ workerId: worker._id, date: params.date });
  if (existing) {
    const sameSite = existing.siteId.equals(params.siteId);
    if (existing.status === 'CHECKED_IN' && !sameSite && params.source === 'WHATSAPP') {
      return { log: existing, action: 'locked' };
    }
    if (sameSite && existing.status !== 'ABSENT' && params.hasCarToday === undefined) {
      return { log: existing, action: 'unchanged' };
    }
    existing.siteId = params.siteId;
    if (existing.status === 'ABSENT') existing.status = 'PLANNED';
    if (params.hasCarToday !== undefined) existing.hasCarToday = params.hasCarToday;
    if (params.parseLogId) existing.parseLogId = params.parseLogId;
    existing.source = params.source;
    await existing.save();
    return { log: existing, action: sameSite ? 'unchanged' : 'moved' };
  }

  try {
    const log = await WorkLog.create({
      date: params.date,
      workerId: worker._id,
      siteId: params.siteId,
      status: 'PLANNED',
      source: params.source,
      parseLogId: params.parseLogId ?? null,
      snapshotDailyRate: worker.dailyRate,
      hasCarToday: params.hasCarToday ?? worker.hasCar,
      snapshotCarBonus: worker.carBonusAmount,
    });
    return { log, action: 'created' };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // Raced with a concurrent assignment: apply as a move on the record that won.
      return assignWorker(params);
    }
    throw err;
  }
}

export interface ApplySummary {
  date: string;
  sites: Array<{
    siteId: string;
    address: string;
    city: string;
    geocoded: boolean;
    workers: Array<{ workerId: string; name: string; action: AssignAction }>;
  }>;
  appliedCount: number;
  errors: string[];
}

export async function applyAssignments(params: {
  date: string;
  assignments: Array<{ address: string; city: string; workerIds: string[] }>;
  source: WorkLogSource;
  parseLogId?: Types.ObjectId | null;
}): Promise<ApplySummary> {
  const summary: ApplySummary = { date: params.date, sites: [], appliedCount: 0, errors: [] };
  const workerIds = params.assignments.flatMap((a) => a.workerIds).filter((id) => Types.ObjectId.isValid(id));
  const workers = await User.find({ _id: { $in: workerIds }, role: 'WORKER' }).select('name').lean();
  const nameById = new Map(workers.map((w) => [w._id.toString(), w.name]));

  for (const a of params.assignments) {
    try {
      const site = await findOrCreateSite(a.address, a.city);
      const entry: ApplySummary['sites'][number] = {
        siteId: site._id.toString(),
        address: site.address,
        city: site.city,
        geocoded: site.lat !== null && site.lng !== null,
        workers: [],
      };
      for (const workerId of a.workerIds) {
        try {
          const { action } = await assignWorker({
            workerId,
            siteId: site._id,
            date: params.date,
            source: params.source,
            parseLogId: params.parseLogId ?? null,
          });
          entry.workers.push({ workerId, name: nameById.get(workerId) ?? workerId, action });
          if (action !== 'locked') summary.appliedCount += 1;
        } catch (err) {
          summary.errors.push(`${nameById.get(workerId) ?? workerId}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      summary.sites.push(entry);
    } catch (err) {
      summary.errors.push(`${a.address}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;
}

// ---------------------------------------------------------------------------
// Worker-facing actions
// ---------------------------------------------------------------------------

export async function getTodayLog(workerId: string): Promise<WorkLogDoc | null> {
  return WorkLog.findOne({ workerId, date: todayISO() });
}

export async function setCarToday(workerId: string, hasCarToday: boolean): Promise<WorkLogDoc> {
  const log = await getTodayLog(workerId);
  if (!log) throw notFound('Je bent vandaag niet ingepland');
  if (log.status === 'CHECKED_IN') throw conflict('Na het inchecken kan de auto alleen door de beheerder worden aangepast');
  log.hasCarToday = hasCarToday;
  await log.save();
  return log;
}

export async function gpsCheckIn(
  workerId: string,
  input: { lat: number; lng: number; accuracy?: number | null; hasCarToday?: boolean },
): Promise<{ log: WorkLogDoc; distanceM: number }> {
  const log = await getTodayLog(workerId);
  if (!log) throw notFound('Je bent vandaag niet ingepland. Neem contact op met de beheerder.');
  if (log.status === 'CHECKED_IN') throw conflict('Je bent vandaag al ingecheckt');

  const site = await Site.findById(log.siteId);
  if (!site) throw notFound('Werkadres niet gevonden');
  if (site.lat === null || site.lng === null) {
    throw unprocessable('Dit adres heeft nog geen GPS-locatie. Vraag de beheerder om je handmatig in te checken.', 'SITE_NOT_GEOCODED');
  }

  const distanceM = Math.round(haversineMeters({ lat: input.lat, lng: input.lng }, { lat: site.lat, lng: site.lng }));
  if (distanceM > env.GEOFENCE_RADIUS_M) {
    throw unprocessable(
      `Je bent ${distanceM} m van het werkadres. Inchecken kan binnen ${env.GEOFENCE_RADIUS_M} m.`,
      'OUTSIDE_GEOFENCE',
      { distanceM, radiusM: env.GEOFENCE_RADIUS_M },
    );
  }

  const worker = await User.findById(workerId);
  if (!worker) throw notFound('Schilder niet gevonden');

  // Lock today's rates at the moment work is confirmed.
  log.snapshotDailyRate = worker.dailyRate;
  log.snapshotCarBonus = worker.carBonusAmount;
  if (input.hasCarToday !== undefined) log.hasCarToday = input.hasCarToday;
  log.status = 'CHECKED_IN';
  log.checkInTime = new Date();
  log.checkInCoords = { lat: input.lat, lng: input.lng };
  log.checkInDistanceM = distanceM;
  log.checkInAccuracyM = input.accuracy ?? null;
  log.gpsVerified = true;
  log.manualCheckIn = false;
  await log.save();
  return { log, distanceM };
}

export async function requestExtra(workerId: string, amount: 0.5 | 1): Promise<WorkLogDoc> {
  const log = await getTodayLog(workerId);
  if (!log) throw notFound('Je bent vandaag niet ingepland');
  if (log.status !== 'CHECKED_IN') throw conflict('Check eerst in voordat je Extra aanvraagt');
  if (log.extraStatus !== 'NONE' && log.extraStatus !== 'PENDING') {
    throw conflict('Je Extra aanvraag voor vandaag is al behandeld');
  }
  const changed = log.extraStatus !== 'PENDING' || log.extraRequested !== amount;
  log.extraRequested = amount;
  log.extraApproved = 0;
  log.extraStatus = 'PENDING';
  log.extraRequestedAt = new Date();
  await log.save();

  if (changed) {
    const [worker, site] = await Promise.all([User.findById(workerId).lean(), Site.findById(log.siteId).lean()]);
    void notifyExtraRequested({
      workerName: worker?.name ?? 'Onbekend',
      address: site?.address ?? 'onbekend adres',
      city: site?.city ?? '',
      amount,
      date: log.date,
    });
  }
  return log;
}

// ---------------------------------------------------------------------------
// Manager actions
// ---------------------------------------------------------------------------

export type ExtraDecision = 'APPROVE' | 'MODIFY' | 'REJECT';

export async function decideExtra(
  logId: string,
  decision: ExtraDecision,
  amount: 0.5 | 1 | undefined,
  adminId: string,
): Promise<WorkLogDoc> {
  const log = await WorkLog.findById(logId);
  if (!log) throw notFound('Werkregistratie niet gevonden');

  if (decision === 'APPROVE') {
    if (log.extraRequested !== 0.5 && log.extraRequested !== 1) throw badRequest('Er is geen Extra aangevraagd');
    log.extraApproved = log.extraRequested;
    log.extraStatus = 'APPROVED';
  } else if (decision === 'MODIFY') {
    if (amount !== 0.5 && amount !== 1) throw badRequest('Kies 0.5 of 1.0');
    log.extraApproved = amount as ExtraValue;
    log.extraStatus = amount === log.extraRequested ? 'APPROVED' : 'MODIFIED';
  } else {
    if (log.extraStatus === 'NONE') throw badRequest('Er is geen Extra om af te wijzen');
    log.extraApproved = 0;
    log.extraStatus = 'REJECTED';
  }
  log.extraDecidedAt = new Date();
  log.extraDecidedBy = new Types.ObjectId(adminId);
  await log.save();
  return log;
}

export async function manualCheckIn(logId: string, note?: string): Promise<WorkLogDoc> {
  const log = await WorkLog.findById(logId);
  if (!log) throw notFound('Werkregistratie niet gevonden');
  if (log.status === 'CHECKED_IN') return log;
  const worker = await User.findById(log.workerId);
  if (worker) {
    log.snapshotDailyRate = worker.dailyRate;
    log.snapshotCarBonus = worker.carBonusAmount;
  }
  log.status = 'CHECKED_IN';
  log.checkInTime = new Date();
  log.gpsVerified = false;
  log.manualCheckIn = true;
  if (note) log.notes = note;
  await log.save();
  return log;
}
