import { env } from '../config/env.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface ZonedParts {
  date: string;
  hour: number;
  minute: number;
}

/** Wall-clock date/time in the company time zone (Europe/Amsterdam by default). */
export function zonedParts(at: Date = new Date()): ZonedParts {
  const map: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(at)) map[p.type] = p.value;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}

export function todayISO(at: Date = new Date()): string {
  return zonedParts(at).date;
}

export function isValidISODate(value: string): boolean {
  if (!ISO_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function tomorrowISO(at: Date = new Date()): string {
  return addDays(todayISO(at), 1);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function startOfWeekMonday(iso: string): string {
  const wd = weekdayOf(iso);
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

export function daysBetweenInclusive(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000) + 1;
}

const WEEKDAYS_NL = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
export function weekdayNameNl(iso: string): string {
  return WEEKDAYS_NL[weekdayOf(iso)];
}

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function weekdayNameEn(iso: string): string {
  return WEEKDAYS_EN[weekdayOf(iso)];
}

/** DD-MM-YYYY for Dutch-facing documents. */
export function formatDateNl(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export function formatTimeNl(at: Date): string {
  return new Intl.DateTimeFormat('nl-NL', {
    timeZone: env.TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}
