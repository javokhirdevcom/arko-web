import { Types } from 'mongoose';
import { z } from 'zod';
import { addDays, daysBetweenInclusive, isValidISODate, todayISO } from '../utils/time.js';

export const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), 'Ongeldig ID');
export const isoDate = z.string().refine(isValidISODate, 'Datum moet YYYY-MM-DD zijn');
export const idParams = z.object({ id: objectId });

export const pinSchema = z.string().regex(/^\d{4,6}$/, 'PIN moet 4 tot 6 cijfers zijn');
export const extraAmount = z.union([z.literal(0.5), z.literal(1)]);

/** Report range: from/to (inclusive) with sensible defaults and a 400-day cap. */
export const rangeQuery = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .transform((q) => {
    const to = q.to ?? todayISO();
    const from = q.from ?? addDays(to, -6);
    return { from, to };
  })
  .refine((r) => r.from <= r.to, 'from moet voor to liggen')
  .refine((r) => daysBetweenInclusive(r.from, r.to) <= 400, 'Periode mag maximaal 400 dagen zijn');
