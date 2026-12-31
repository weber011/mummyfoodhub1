import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  ALLOWED_ORIGINS: z.string().default('https://www.mummyfoodhub.online,https://mummyfoodhub.online'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  ADMIN_USERNAME: z.string().min(3).optional(),
  ADMIN_PASSWORD_HASH: z.string().optional(),
  ADMIN_INITIAL_PASSWORD: z.string().optional(),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),

  WEBSITE_BASE_URL: z.string().url().default('https://www.mummyfoodhub.online'),
  WEBSITE_ADMIN_USER: z.string().optional(),
  WEBSITE_ADMIN_PASS: z.string().optional(),

  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_READONLY_TOKEN: z.string().optional(),
  UPSTASH_REDIS_REST_READONLY_TOKEN: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  REDIS_POLL_INTERVAL_MS: z.coerce.number().int().min(1500).max(60000).default(3000),
  ENABLE_EMBEDDED_WORKER: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),

  KITCHEN_LAT: z.coerce.number().default(28.5357),
  KITCHEN_LNG: z.coerce.number().default(77.3926),
  KITCHEN_LABEL: z.string().default('Sector 106, Noida, UP'),

  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),

  DEFAULT_REPEAT_ALERT_INTERVAL_SEC: z.coerce.number().int().min(3).max(60).default(8),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${missing}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getRedisCredentials() {
  const env = getEnv();
  const url = env.UPSTASH_REDIS_REST_URL;
  const token =
    env.UPSTASH_REDIS_READONLY_TOKEN ||
    env.UPSTASH_REDIS_REST_READONLY_TOKEN ||
    env.UPSTASH_REDIS_REST_TOKEN;
  return {
    configured: Boolean(url && token),
    url: url || '',
    token: token || '',
    isReadOnlyToken: Boolean(
      env.UPSTASH_REDIS_READONLY_TOKEN || env.UPSTASH_REDIS_REST_READONLY_TOKEN
    ),
  };
}
