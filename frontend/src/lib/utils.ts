import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const TIMEZONE = 'Europe/Amsterdam';

const euroFmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
export function euro(n: number | null | undefined): string {
  return euroFmt.format(Number(n) || 0);
}

/** Today in the company time zone as YYYY-MM-DD. */
export function todayISO(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function formatDate(iso: string, opts: { weekday?: boolean } = {}): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'UTC',
    weekday: opts.weekday ? 'short' : undefined,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('nl-NL', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

export function formatPhone(digits: string): string {
  return digits ? `+${digits}` : '';
}

export function extraLabel(n: number): string {
  return n === 1 ? '+1.0' : n === 0.5 ? '+0.5' : '—';
}

export function mapsUrl(site: { address: string; city: string; lat: number | null; lng: number | null }): string {
  if (site.lat !== null && site.lng !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${site.lat},${site.lng}&travelmode=driving`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.address}, ${site.city}, Nederland`)}`;
}
