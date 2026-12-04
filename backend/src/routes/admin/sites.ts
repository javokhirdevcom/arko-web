import { Router } from 'express';
import { z } from 'zod';
import { Site } from '../../models/Site.js';
import { WorkLog } from '../../models/WorkLog.js';
import { findOrCreateSite } from '../../services/assignmentService.js';
import { geocodeAddress } from '../../services/geocoder.js';
import { cleanText, escapeRegex, normalizeAddressKey } from '../../utils/helpers.js';
import { badRequest, conflict, notFound, parseInput, unprocessable } from '../../utils/http.js';
import { idParams } from '../schemas.js';
import { serializeSite } from '../serializers.js';

export const sitesRouter = Router();

sitesRouter.get('/', async (req, res) => {
  const q = parseInput(
    z.object({ status: z.enum(['ACTIVE', 'COMPLETED', 'ALL']).default('ALL'), search: z.string().max(100).optional() }),
    req.query,
  );
  const filter: Record<string, unknown> = {};
  if (q.status !== 'ALL') filter.status = q.status;
  if (q.search) filter.address = { $regex: escapeRegex(q.search), $options: 'i' };
  const sites = await Site.find(filter).sort({ status: 1, updatedAt: -1 }).limit(500).lean();

  const stats = await WorkLog.aggregate<{ _id: unknown; days: number; cost: number; lastDate: string }>([
    { $match: { siteId: { $in: sites.map((s) => s._id) }, status: 'CHECKED_IN' } },
    { $group: { _id: '$siteId', days: { $sum: 1 }, cost: { $sum: '$totalEarned' }, lastDate: { $max: '$date' } } },
  ]);
  const statById = new Map(stats.map((s) => [String(s._id), s]));
  res.json({
    items: sites.map((s) => {
      const st = statById.get(s._id.toString());
      return { ...serializeSite(s), manDays: st?.days ?? 0, laborCost: st?.cost ?? 0, lastWorked: st?.lastDate ?? null };
    }),
  });
});

sitesRouter.post('/', async (req, res) => {
  const body = parseInput(z.object({ address: z.string().trim().min(3).max(200), city: z.string().trim().max(100).default('') }), req.body);
  const site = await findOrCreateSite(body.address, body.city);
  res.status(201).json({ item: serializeSite(site) });
});

sitesRouter.patch('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const body = parseInput(
    z
      .object({
        address: z.string().trim().min(3).max(200),
        city: z.string().trim().max(100),
        status: z.enum(['ACTIVE', 'COMPLETED']),
        lat: z.number().min(50.5).max(53.7),
        lng: z.number().min(3.2).max(7.3),
      })
      .partial()
      .refine((b) => (b.lat === undefined) === (b.lng === undefined), 'lat en lng horen samen'),
    req.body,
  );
  const site = await Site.findById(id);
  if (!site) throw notFound('Adres niet gevonden');

  if (body.address !== undefined || body.city !== undefined) {
    const address = cleanText(body.address ?? site.address);
    const city = cleanText(body.city ?? site.city);
    const key = normalizeAddressKey(address, city);
    if (key !== site.addressKey && (await Site.exists({ addressKey: key }))) throw conflict('Dit adres bestaat al');
    site.address = address;
    site.city = city;
    site.addressKey = key;
    if (body.lat === undefined) {
      const geo = await geocodeAddress(address, city);
      site.lat = geo?.lat ?? null;
      site.lng = geo?.lng ?? null;
      site.geocodeStatus = geo ? 'OK' : 'FAILED';
      site.geocodeDisplayName = geo?.displayName;
    }
  }
  if (body.lat !== undefined && body.lng !== undefined) {
    site.lat = body.lat;
    site.lng = body.lng;
    site.geocodeStatus = 'MANUAL';
  }
  if (body.status !== undefined) site.status = body.status;
  await site.save();
  res.json({ item: serializeSite(site) });
});

sitesRouter.post('/:id/geocode', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const site = await Site.findById(id);
  if (!site) throw notFound('Adres niet gevonden');
  const geo = await geocodeAddress(site.address, site.city, { force: true });
  if (!geo) throw unprocessable('Adres niet gevonden op de kaart. Controleer straat/huisnummer of vul coördinaten handmatig in.');
  site.lat = geo.lat;
  site.lng = geo.lng;
  site.geocodeStatus = 'OK';
  site.geocodeDisplayName = geo.displayName;
  await site.save();
  res.json({ item: serializeSite(site) });
});

sitesRouter.delete('/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const site = await Site.findById(id);
  if (!site) throw notFound('Adres niet gevonden');
  if (await WorkLog.exists({ siteId: site._id })) {
    throw badRequest('Dit adres heeft werkhistorie. Zet de status op "Afgerond" in plaats van verwijderen.');
  }
  await site.deleteOne();
  res.json({ deleted: true });
});
