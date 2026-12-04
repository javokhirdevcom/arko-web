import { env } from '../config/env.js';
import { GeocodeCache } from '../models/GeocodeCache.js';
import { logger } from '../utils/logger.js';
import { cleanText, sleep } from '../utils/helpers.js';

export interface GeoResult {
  lat: number;
  lng: number;
  displayName: string;
  city: string | null;
  provider: 'google' | 'nominatim';
}

/** Negative results are retried after this period (the address may have been mistyped and fixed). */
const NEGATIVE_TTL_MS = 6 * 60 * 60 * 1000;
const MEMORY_MAX = 2000;
const memoryCache = new Map<string, GeoResult | null>();

function cacheKey(address: string, city: string): string {
  return cleanText(`${address}, ${city}`).toLowerCase();
}

function remember(key: string, value: GeoResult | null): void {
  if (memoryCache.size >= MEMORY_MAX) {
    const first = memoryCache.keys().next().value;
    if (first !== undefined) memoryCache.delete(first);
  }
  memoryCache.set(key, value);
}

// Nominatim usage policy: max 1 request per second, identifying User-Agent.
let nominatimQueue: Promise<unknown> = Promise.resolve();
let lastNominatimCall = 0;
function throttleNominatim<T>(fn: () => Promise<T>): Promise<T> {
  const run = nominatimQueue.then(async () => {
    const wait = Math.max(0, lastNominatimCall + 1100 - Date.now());
    if (wait > 0) await sleep(wait);
    try {
      return await fn();
    } finally {
      lastNominatimCall = Date.now();
    }
  });
  nominatimQueue = run.catch(() => undefined);
  return run;
}

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
  address?: { city?: string; town?: string; village?: string; municipality?: string };
}

async function nominatimSearch(query: string): Promise<GeoResult | null> {
  return throttleNominatim(async () => {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('countrycodes', 'nl');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('limit', '1');
    if (env.NOMINATIM_EMAIL) url.searchParams.set('email', env.NOMINATIM_EMAIL);

    const res = await fetch(url, {
      headers: { 'User-Agent': env.NOMINATIM_USER_AGENT, 'Accept-Language': 'nl' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const items = (await res.json()) as NominatimItem[];
    const hit = items[0];
    if (!hit) return null;
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const a = hit.address ?? {};
    return {
      lat,
      lng,
      displayName: hit.display_name,
      city: a.city ?? a.town ?? a.village ?? a.municipality ?? null,
      provider: 'nominatim',
    };
  });
}

interface GoogleResponse {
  status: string;
  results: Array<{
    formatted_address: string;
    geometry: { location: { lat: number; lng: number } };
    address_components: Array<{ long_name: string; types: string[] }>;
  }>;
}

async function googleSearch(query: string): Promise<GeoResult | null> {
  if (!env.GOOGLE_MAPS_API_KEY) return null;
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', query);
  url.searchParams.set('region', 'nl');
  url.searchParams.set('components', 'country:NL');
  url.searchParams.set('language', 'nl');
  url.searchParams.set('key', env.GOOGLE_MAPS_API_KEY);
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Google Geocoding HTTP ${res.status}`);
  const body = (await res.json()) as GoogleResponse;
  if (body.status === 'ZERO_RESULTS') return null;
  if (body.status !== 'OK') throw new Error(`Google Geocoding status ${body.status}`);
  const hit = body.results[0];
  if (!hit) return null;
  const locality = hit.address_components.find((c) => c.types.includes('locality'));
  return {
    lat: hit.geometry.location.lat,
    lng: hit.geometry.location.lng,
    displayName: hit.formatted_address,
    city: locality?.long_name ?? null,
    provider: 'google',
  };
}

async function lookup(address: string, city: string): Promise<GeoResult | null> {
  const full = city ? `${address}, ${city}, Nederland` : `${address}, Nederland`;
  if (env.GOOGLE_MAPS_API_KEY) {
    try {
      const g = await googleSearch(full);
      if (g) return g;
    } catch (err) {
      logger.warn({ err, full }, 'Google geocoding failed, falling back to Nominatim');
    }
  }
  const primary = await nominatimSearch(full);
  if (primary) return primary;
  // Retry without city: managers sometimes write a neighbourhood instead of the municipality.
  if (city) return nominatimSearch(`${address}, Nederland`);
  return null;
}

/**
 * Geocodes a Dutch address with a two-level cache (memory + MongoDB).
 * Returns null when the address cannot be found; throws only on programming errors.
 */
export async function geocodeAddress(address: string, city = '', opts: { force?: boolean } = {}): Promise<GeoResult | null> {
  const key = cacheKey(address, city);
  if (!key) return null;

  if (!opts.force) {
    if (memoryCache.has(key)) {
      const cached = memoryCache.get(key) ?? null;
      if (cached) return cached;
    }
    const doc = await GeocodeCache.findOne({ query: key }).lean();
    if (doc) {
      const fresh = doc.found || Date.now() - doc.updatedAt.getTime() < NEGATIVE_TTL_MS;
      if (fresh) {
        const value: GeoResult | null =
          doc.found && doc.lat !== null && doc.lng !== null && doc.provider
            ? { lat: doc.lat, lng: doc.lng, displayName: doc.displayName ?? key, city: doc.city, provider: doc.provider }
            : null;
        remember(key, value);
        return value;
      }
    }
  }

  let result: GeoResult | null = null;
  try {
    result = await lookup(address, city);
  } catch (err) {
    // Network/provider failure: do not cache, so the next attempt retries.
    logger.error({ err, address, city }, 'Geocoding failed');
    return null;
  }

  remember(key, result);
  await GeocodeCache.updateOne(
    { query: key },
    {
      $set: {
        found: Boolean(result),
        lat: result?.lat ?? null,
        lng: result?.lng ?? null,
        displayName: result?.displayName ?? null,
        city: result?.city ?? null,
        provider: result?.provider ?? null,
      },
    },
    { upsert: true },
  );
  return result;
}

export function geocoderProvider(): string {
  return env.GOOGLE_MAPS_API_KEY ? 'google (fallback: nominatim)' : 'nominatim';
}
