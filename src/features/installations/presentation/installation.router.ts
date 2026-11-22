import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { getAuth } from '../../../shared/presentation/get-auth';
import type { Guards } from '../../../shared/presentation/guards';
import { requirePasswordChanged, requireSuperAdmin } from '../../../shared/presentation/require-role';
import { idParams, listQuery } from '../../../shared/presentation/validation';
import type { InstallationUseCases } from '../application/installation-use-cases';
import { registerSchema } from './installation.schema';

export function installationRouter(useCases: InstallationUseCases, guards: Guards) {
  const router = Router();
  // Registration is open by design (a phone has no secret yet), so it is the tightest-limited route.
  const registrationLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: request => ipKeyGenerator(request.ip || request.socket.remoteAddress || '127.0.0.1'),
    validate: { xForwardedForHeader: false }, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many registrations; try again later' } } });
  router.post('/', registrationLimit, async (request, response) => {
    registerSchema.parse(request.body ?? {});
    response.status(201).json({ success: true, data: await useCases.register() });
  });

  const admin = [guards.session, requirePasswordChanged, guards.csrf, requireSuperAdmin];
  router.get('/', ...admin, async (request, response) => {
    const query = listQuery.omit({ stationId: true }).parse(request.query);
    const data = await useCases.list(query.page, query.pageSize);
    response.json({ success: true, data: { ...data, page: query.page, pageSize: query.pageSize } });
  });
  router.post('/:id/revoke', ...admin, async (request, response) => {
    const { id } = idParams.parse(request.params);
    response.json({ success: true, data: await useCases.revoke(getAuth(request), id) });
  });
  return router;
}
