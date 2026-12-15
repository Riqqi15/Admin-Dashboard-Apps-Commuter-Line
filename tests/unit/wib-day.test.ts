import { describe, expect, it } from 'vitest';
import { usageRange } from '../../src/features/analytics/domain/date-range';
import { auditUseCases } from '../../src/features/audit/application/audit-use-cases';
import type { AuditFilter } from '../../src/features/audit/application/audit-reader';
import { wibDay, wibDayStart } from '../../src/shared/domain/time';

const iso = (value: Date) => value.toISOString();

describe('WIB calendar day', () => {
  it('changes day at midnight WIB, not UTC', () => {
    expect(iso(wibDay(new Date('2026-12-14T16:59:59.999Z')))).toBe('2026-12-14T00:00:00.000Z');
    expect(iso(wibDay(new Date('2026-12-14T17:00:00.000Z')))).toBe('2026-12-15T00:00:00.000Z');
    expect(iso(wibDayStart(new Date('2026-12-15T00:00:00.000Z')))).toBe('2026-12-14T17:00:00.000Z');
  });

  it('defaults the usage range to the last seven WIB days', () => {
    const range = usageRange({}, new Date('2026-12-14T18:00:00.000Z'))!;
    expect(iso(range.from)).toBe('2026-12-09T00:00:00.000Z');
    expect(iso(range.to)).toBe('2026-12-16T00:00:00.000Z');
  });

  it('filters audit dates from midnight WIB', async () => {
    let filter: AuditFilter | undefined;
    const audit = auditUseCases({ list: async received => { filter = received; return { items: [], total: 0 }; } });
    await audit.list({ page: 1, pageSize: 20, from: '2026-12-15', to: '2026-12-15' });
    expect(filter?.from).toEqual(new Date('2026-12-14T17:00:00.000Z'));
    expect(filter?.toExclusive).toEqual(new Date('2026-12-15T17:00:00.000Z'));
  });
});
