import { api } from '../../shared/api.js';
import { isoDay } from '../../shared/format.js';

const DAY_MS = 86400000;

// One entry per day in the range (zero when no activity), summed across stations.
export async function dailyUsage(days, stationId) {
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * DAY_MS);
  const params = new URLSearchParams({ from: isoDay(from), to: isoDay(to) });
  if (stationId) params.set('stationId', stationId);
  const data = await api('/analytics/usage?' + params);
  const byDate = new Map(Array.from({ length: days }, (_, index) => {
    const date = isoDay(new Date(from.getTime() + index * DAY_MS));
    return [date, { date, sessions: 0, failed: 0, alerts: 0 }];
  }));
  for (const item of data.items) {
    const day = byDate.get(item.date);
    if (!day) continue;
    day.sessions += item.sessionCount;
    day.failed += item.failedSessionCount;
    day.alerts += item.alertCount;
  }
  return [...byDate.values()];
}
