import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Env } from '../../../config/env';
import { AppError } from '../../../shared/domain/errors';
import type { IngestPrincipal } from '../domain/ingest-rules';

export type InstallationAuthenticator = (token: string) => Promise<{ installationId: string } | null>;

export const principalOf = (response: Response) => response.locals.ingest as IngestPrincipal;

export function ingestAuth(config: Env, authenticateInstallation: InstallationAuthenticator): RequestHandler[] {
  const authenticate: RequestHandler = async (request, response, next) => {
    // A bearer token means a registered app installation; any Authorization header is treated as that attempt.
    const header = request.get('Authorization');
    if (header !== undefined) {
      const token = /^Bearer ([0-9a-f]{64})$/.exec(header)?.[1];
      const installation = token ? await authenticateInstallation(token) : null;
      if (!installation) throw new AppError(401, 'INVALID_INSTALLATION_TOKEN', 'Valid installation credentials required');
      response.locals.ingest = { source: 'MOBILE', installationId: installation.installationId } satisfies IngestPrincipal;
      return next();
    }
    if (config.NODE_ENV === 'production') throw new AppError(501, 'INGEST_NOT_CONFIGURED', 'Production ingest authentication is not configured');
    if (!config.SIMULATOR_INGEST_KEY) throw new AppError(503, 'INGEST_DISABLED', 'Simulator ingest is disabled');
    const key = request.get('X-Ingest-Key');
    const digest = (value: string) => createHash('sha256').update(value).digest();
    if (!key || key.length > 256 || !timingSafeEqual(digest(key), digest(config.SIMULATOR_INGEST_KEY))) throw new AppError(401, 'INVALID_INGEST_KEY', 'Valid simulator credentials required');
    response.locals.ingest = { source: 'SIMULATOR' } satisfies IngestPrincipal;
    next();
  };
  const limiter = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (request, response) => {
      const principal = principalOf(response);
      return principal.source === 'MOBILE' ? 'MOBILE:' + principal.installationId : 'SIMULATOR:' + ipKeyGenerator(request.ip || request.socket.remoteAddress || '127.0.0.1');
    },
    validate: { xForwardedForHeader: false }, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many ingest requests; try again later' } },
  });
  return [authenticate, limiter];
}
