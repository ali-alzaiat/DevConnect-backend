import { NestExpressApplication } from '@nestjs/platform-express';
import * as compression from 'compression';
import helmet from 'helmet';

/**
 * Express-level hardening shared by the real bootstrap (main.ts) and the e2e
 * tests, so both send the same headers.
 *
 * - helmet: security headers (CSP, HSTS, no-sniff, frame-ancestors, ...).
 *   Its default CSP already allows what the Swagger UI at /api needs.
 * - compression: gzip/deflate for responses over 1 KB.
 * - trust proxy: when the API runs behind a reverse proxy (TRUST_PROXY set),
 *   the client IP comes from X-Forwarded-For, which rate limiting relies on.
 */
export function applyHttpHardening(
  app: NestExpressApplication,
  trustProxy?: string,
): void {
  if (trustProxy) app.set('trust proxy', parseTrustProxy(trustProxy));
  app.use(helmet());
  app.use(compression());
}

/** "1" or "2" mean "trust that many hops"; anything else is passed as is. */
export function parseTrustProxy(value: string): number | boolean | string {
  if (value === 'true') return true;
  if (value === 'false') return false;
  const hops = Number(value);
  return Number.isInteger(hops) ? hops : value;
}
