import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_ORIGIN: z.url().transform((v) => new URL(v).origin),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3001),
  /** Anzahl vertrauenswürdiger Proxys vor dem Server, bestimmt die Client-IP. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  COOKIE_SECURE: bool.default(true),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(24 * 7),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(8).default(12),
  ARGON2_MEMORY_KIB: z.coerce.number().int().min(8192).default(65536),
  ARGON2_TIME_COST: z.coerce.number().int().min(1).default(3),
  LOGIN_MAX_PER_IP: z.coerce.number().int().default(30),
  /** Lädt beim ersten Start die QElectroTech-Symbole aus dem offiziellen Repo. */
  QET_AUTO_IMPORT: bool.default(false),
  QET_URL: z.url().default('https://codeload.github.com/qelectrotech/qelectrotech-elements/tar.gz/661f5e9ce5caa76277cafd3ebf0e0320fc4af229'),
  LOG_LEVEL: z.string().default('info'),
});
export type Config = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Ungültige Konfiguration:\n${z.prettifyError(result.error)}`);
  return result.data;
}
