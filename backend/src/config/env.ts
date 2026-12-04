import 'dotenv/config';
import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? def : v === 'true' || v === '1'));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  // Railway MongoDB exposes MONGO_URL; MONGODB_URI is accepted as an alias.
  MONGO_URL: z.string().min(1).optional(),
  MONGODB_URI: z.string().min(1).optional(),
  MONGO_DB_NAME: z.string().min(1).default('arko'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // Browsers cap cookie lifetime at 400 days; the token is renewed on use, so active users never get logged out.
  JWT_EXPIRES_DAYS: z.coerce.number().int().positive().max(400).default(400),
  COOKIE_SECURE: z.enum(['true', 'false', '1', '0']).optional(),
  CORS_ORIGIN: z.string().optional(),

  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
  PARSER_TOMORROW_FROM_HOUR: z.coerce.number().int().min(0).max(23).default(12),

  GOOGLE_MAPS_API_KEY: z.string().optional(),
  NOMINATIM_USER_AGENT: z.string().default('ARKO-WEB/1.0 (painting workforce manager)'),
  NOMINATIM_EMAIL: z.string().optional(),

  TIMEZONE: z.string().default('Europe/Amsterdam'),
  GEOFENCE_RADIUS_M: z.coerce.number().positive().default(200),

  ADMIN_NAME: z.string().default('Manager'),
  ADMIN_PHONE: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  MANAGER_PHONE: z.string().optional(),

  WA_SESSION_ID: z.string().default('arko-main'),
  WA_ENABLED: bool(true),

  WEEKLY_REPORT_CRON: z.string().default('0 20 * * 0'),
  ABSENT_MARK_CRON: z.string().default('45 23 * * *'),
  PDF_FONT_PATH: z.string().optional(),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

const raw = parsed.data;
const mongoUrl = raw.MONGO_URL ?? raw.MONGODB_URI;
if (!mongoUrl) {
  console.error('Invalid environment configuration:\n  - MONGO_URL (or MONGODB_URI) is required');
  process.exit(1);
}

export const env = {
  ...raw,
  MONGO_URL: mongoUrl,
  isProd: raw.NODE_ENV === 'production',
  cookieSecure:
    raw.COOKIE_SECURE === undefined
      ? raw.NODE_ENV === 'production'
      : raw.COOKIE_SECURE === 'true' || raw.COOKIE_SECURE === '1',
  corsOrigins: (raw.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

export type Env = typeof env;
