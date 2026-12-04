export type Role = 'ADMIN' | 'WORKER';
export type Language = 'nl' | 'tr' | 'uz';
export type WorkLogStatus = 'PLANNED' | 'CHECKED_IN' | 'ABSENT';
export type ExtraStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'MODIFIED' | 'REJECTED';

export interface SessionUser {
  id: string;
  name: string;
  role: Role;
  language: Language;
  phone?: string;
}

export interface Worker {
  id: string;
  name: string;
  aliases: string[];
  phone: string;
  dailyRate: number;
  hasCar: boolean;
  carBonusAmount: number;
  isActive: boolean;
  language: Language;
}

export interface Site {
  id: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  status: 'ACTIVE' | 'COMPLETED';
  geocodeStatus: 'OK' | 'FAILED' | 'MANUAL';
  geocodeDisplayName: string | null;
}

export interface SiteWithStats extends Site {
  manDays: number;
  laborCost: number;
  lastWorked: string | null;
}

export interface WorkLog {
  id: string;
  date: string;
  workerId: string;
  siteId: string;
  status: WorkLogStatus;
  source: 'WHATSAPP' | 'MANUAL';
  checkInTime: string | null;
  checkInDistanceM: number | null;
  gpsVerified: boolean;
  manualCheckIn: boolean;
  snapshotDailyRate: number;
  hasCarToday: boolean;
  snapshotCarBonus: number;
  extraRequested: 0 | 0.5 | 1;
  extraApproved: 0 | 0.5 | 1;
  extraStatus: ExtraStatus;
  extraRequestedAt: string | null;
  totalEarned: number;
  projectedTotal: number;
  notes: string | null;
}

export interface WorkLogWithNames extends WorkLog {
  workerName: string;
  address: string;
  city: string;
}

export interface MapSite {
  site: Site;
  workers: Array<WorkLog & { workerName: string }>;
  actualCost: number;
  projectedCost: number;
  checkedIn: number;
  cars: number;
}

export interface Kpis {
  date: string;
  activePaintersToday: number;
  plannedToday: number;
  notCheckedIn: number;
  carsUsedToday: number;
  pendingExtras: number;
  totalWageCostToday: number;
  projectedWageCostToday: number;
  activeWorkers: number;
  plannedTomorrow: number;
}

export interface Totals {
  days: number;
  baseTotal: number;
  carDays: number;
  carTotal: number;
  extraDays: number;
  extraTotal: number;
  grandTotal: number;
}

export interface WorkerReport {
  worker: { id: string; name: string; phone: string; dailyRate: number; hasCar: boolean };
  range: { from: string; to: string };
  rows: Array<{
    logId: string;
    date: string;
    siteId: string;
    address: string;
    city: string;
    baseRate: number;
    carBonus: number;
    extra: number;
    extraAmount: number;
    extraStatus: ExtraStatus;
    gpsVerified: boolean;
    total: number;
  }>;
  totals: Totals;
  pendingExtras: number;
}

export interface SiteReport {
  site: { id: string; address: string; city: string; status: string };
  range: { from: string; to: string };
  rows: Array<{
    logId: string;
    date: string;
    workerId: string;
    workerName: string;
    baseRate: number;
    carBonus: number;
    extra: number;
    extraAmount: number;
    extraStatus: ExtraStatus;
    total: number;
  }>;
  totals: Totals;
  uniqueWorkers: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface DailySummary {
  range: { from: string; to: string };
  grandTotal: number;
  days: Array<{
    date: string;
    workerCount: number;
    carCount: number;
    total: number;
    workers: Array<{ workerId: string; name: string; address: string; hasCar: boolean; extra: number; total: number }>;
  }>;
}

export interface Roster {
  date: string;
  scheduled: Array<{ worker: Worker; logId: string; status: WorkLogStatus; hasCarToday: boolean; site: Site | null }>;
  unassigned: Array<Worker & { absent: boolean }>;
}

export type WaStatus = 'DISABLED' | 'DISCONNECTED' | 'CONNECTING' | 'QR' | 'CONNECTED' | 'LOGGED_OUT';

export interface WaSnapshot {
  status: WaStatus;
  qrDataUrl: string | null;
  me: { jid: string; name: string | null } | null;
  lastError: string | null;
  lastConnectedAt: string | null;
}

export interface SettingsResponse {
  settings: {
    targetGroupJid: string | null;
    targetGroupName: string | null;
    managerPhone: string | null;
    weeklyReportEnabled: boolean;
    extraAlertsEnabled: boolean;
    sendParseConfirmations: boolean;
    lastWeeklyReportAt: string | null;
  };
  system: {
    openaiConfigured: boolean;
    openaiModel: string;
    geocoder: string;
    timezone: string;
    geofenceRadiusM: number;
    weeklyReportCron: string;
  };
}

export interface ParseLogItem {
  _id: string;
  source: 'WHATSAPP' | 'MANUAL';
  text: string;
  postedAt: string;
  defaultDate: string;
  status: 'PROCESSING' | 'IGNORED' | 'APPLIED' | 'PARTIAL' | 'ERROR' | 'DRY_RUN';
  result: {
    isAssignment: boolean;
    date: string;
    assignments: Array<{ address: string; city: string; workerIds: string[] }>;
    unmatchedNames: string[];
  } | null;
  appliedCount: number;
  unmatchedNames: string[];
  error: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface WorkerToday {
  worker: { id: string; name: string; language: Language; hasCar: boolean; carBonusAmount: number; dailyRate: number };
  geofenceRadiusM: number;
  today: { date: string; log: WorkLog | null; site: Site | null; teammates: string[] };
  tomorrow: { date: string; site: Site | null; teammates: string[] };
}
