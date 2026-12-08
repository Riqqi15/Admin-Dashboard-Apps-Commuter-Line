import { Router } from 'express';
import type { Env } from '../../../config/env';
import type { IngestUseCases } from '../application/ingest-use-cases';
import { ingestAuth, principalOf, type InstallationAuthenticator } from './ingest-auth';
import { eventSchema, sessionSchema } from './ingest.schema';

export function ingestRouter(useCases: IngestUseCases, config: Env, authenticateInstallation: InstallationAuthenticator) {
  const router = Router();
  router.use(...ingestAuth(config, authenticateInstallation));
  router.get('/stations', async (_request, response) => {
    response.json({ success: true, data: { items: await useCases.stations() } });
  });
  router.post('/sessions', async (request, response) => {
    const result = await useCases.session(principalOf(response), sessionSchema.parse(request.body));
    response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
  });
  router.post('/events', async (request, response) => {
    const result = await useCases.event(principalOf(response), eventSchema.parse(request.body));
    response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
  });
  return router;
}
