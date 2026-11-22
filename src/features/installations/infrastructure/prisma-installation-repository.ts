import type { Tx } from '../../../shared/infrastructure/prisma-unit-of-work';
import type { InstallationRepository } from '../application/ports';

export const prismaInstallationRepository = (db: Tx): InstallationRepository => ({
  async create(input) {
    await db.ingestInstallation.create({ data: input });
  },
  async findActiveIdByTokenHash(tokenHash) {
    const row = await db.ingestInstallation.findFirst({ where: { tokenHash, revokedAt: null }, select: { id: true } });
    return row?.id ?? null;
  },
  find: id => db.ingestInstallation.findUnique({ where: { id }, select: { id: true } }),
  async revoke(id, at) {
    const result = await db.ingestInstallation.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: at } });
    return result.count > 0;
  },
  async list({ page, pageSize }) {
    const rows = await db.ingestInstallation.findMany({
      select: { id: true, createdAt: true, revokedAt: true, _count: { select: { sessions: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
    });
    const total = await db.ingestInstallation.count();
    return { items: rows.map(({ _count, ...row }) => ({ ...row, sessionCount: _count.sessions })), total };
  },
});
