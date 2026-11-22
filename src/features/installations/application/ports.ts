export type InstallationSummary = Readonly<{ id: string; createdAt: Date; revokedAt: Date | null; sessionCount: number }>;

export interface InstallationRepository {
  create(input: { id: string; tokenHash: string }): Promise<void>;
  findActiveIdByTokenHash(tokenHash: string): Promise<string | null>;
  find(id: string): Promise<{ id: string } | null>;
  // False when the installation was already revoked, so concurrent revokes audit once.
  revoke(id: string, at: Date): Promise<boolean>;
  list(page: { page: number; pageSize: number }): Promise<{ items: InstallationSummary[]; total: number }>;
}
