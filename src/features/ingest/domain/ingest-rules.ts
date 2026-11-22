import type { CameraEventType, IngestSource } from '../../../shared/domain/camera';
import { AppError } from '../../../shared/domain/errors';

export type SessionInput = Readonly<{
  externalSessionId: string; externalUserId: string; displayName: string; phone?: string | undefined;
  stationId: string; stationConfirmed: true; startedAt: Date; source: IngestSource;
}>;

export type EventInput = Readonly<{
  eventId: string; externalSessionId: string; type: CameraEventType; errorCode?: string | undefined; occurredAt: Date;
}>;

const FRESHNESS_WINDOW_MS = 5 * 60_000;

// Replay protection: client timestamps must be close to server time, in both directions.
export function assertFresh(value: Date, now: Date) {
  if (Math.abs(value.getTime() - now.getTime()) > FRESHNESS_WINDOW_MS) throw new AppError(400, 'TIMESTAMP_OUT_OF_RANGE', 'Timestamp must be within five minutes of server time');
}

// Who is calling ingest: the shared development key, or one registered app installation.
export type IngestPrincipal = Readonly<{ source: 'SIMULATOR' }> | Readonly<{ source: 'MOBILE'; installationId: string }>;

const sourceMismatch = () => new AppError(403, 'INGEST_SOURCE_MISMATCH', 'These credentials cannot access this session');

// A principal may only touch sessions it created: same source and, for mobile, the same installation.
export function assertOwnsSession(principal: IngestPrincipal, session: Readonly<{ source: IngestSource; installationId: string | null }>) {
  if (session.source !== principal.source) throw sourceMismatch();
  if (principal.source === 'MOBILE' && session.installationId !== principal.installationId) throw sourceMismatch();
}

// The source claimed in a payload must match the credentials that sent it.
export function assertClaimedSource(principal: IngestPrincipal, claimed: IngestSource) {
  if (claimed !== principal.source) throw sourceMismatch();
}

export const idempotencyConflict = () => new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Identifier was already used with a different payload');
