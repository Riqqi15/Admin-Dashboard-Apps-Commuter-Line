import type { AuditTrail } from '../../../shared/application/audit-trail';
import type { IdGenerator } from '../../../shared/application/id-generator';
import type { TokenService } from '../../../shared/application/token-service';
import type { UnitOfWork } from '../../../shared/application/unit-of-work';
import { notFound } from '../../../shared/domain/errors';
import type { AuthContext } from '../../../shared/domain/roles';
import type { InstallationRepository } from './ports';

export type InstallationRepositories = { installations: InstallationRepository; audit: AuditTrail };

export function installationUseCases(
  repository: InstallationRepository, uow: UnitOfWork<InstallationRepositories>, tokens: TokenService, ids: IdGenerator,
) {
  return {
    // The token is returned once; only its HMAC is stored.
    async register() {
      const installationId = ids.newId();
      const token = tokens.generate();
      await repository.create({ id: installationId, tokenHash: tokens.hash('installation', token) });
      return { installationId, token };
    },

    async authenticate(token: string) {
      const id = await repository.findActiveIdByTokenHash(tokens.hash('installation', token));
      return id === null ? null : { installationId: id };
    },

    list(page: number, pageSize: number) {
      return repository.list({ page, pageSize });
    },

    revoke(actor: AuthContext, id: string) {
      return uow.run(async ({ installations, audit }) => {
        if (!(await installations.find(id))) throw notFound();
        if (await installations.revoke(id, new Date())) {
          await audit.record({ actorId: actor.userId, action: 'INSTALLATION_REVOKED', entityType: 'ingest_installation', entityId: id, stationId: null });
        }
        return { id, revoked: true };
      });
    },
  };
}

export type InstallationUseCases = ReturnType<typeof installationUseCases>;
