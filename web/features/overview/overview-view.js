// Ringkasan: usage trend, unresolved alerts and (Super Admin) stations with the most failures.
import { api, fetchAll } from '../../shared/api.js';
import { el, panel, row, table } from '../../shared/dom.js';
import { formatDateTime, isoDay } from '../../shared/format.js';
import { dailyUsage } from '../usage/usage-data.js';
import { usageChart, usageLegend } from '../usage/usage-view.js';

const failures = { CAMERA_INIT_FAILED: 'Kamera gagal dibuka', ANALYSIS_FAILED: 'Analisis gagal berulang' };
const statuses = { NEW: 'Baru', ACKNOWLEDGED: 'Ditangani' };
const DAYS = 7;
const SHOWN = 6;

function section(id) {
  const host = el('section', { className: 'commuter-card alert-panel', id });
  document.getElementById('alerts').before(host);
  return host;
}

async function openAlerts(names) {
  const pages = await Promise.all(Object.keys(statuses).map(status => api(`/alerts?status=${status}&pageSize=${SHOWN}`)));
  const items = pages.flatMap(page => page.items).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, SHOWN);
  const total = pages.reduce((sum, page) => sum + page.total, 0);
  const rows = items.map(alert => {
    const chip = el('span', { className: 'commuter-chip', textContent: statuses[alert.status] });
    chip.dataset.status = alert.status.toLowerCase();
    return row(names.get(alert.stationId) ?? '–', failures[alert.failureType] ?? alert.failureType, chip, formatDateTime(alert.createdAt));
  });
  return {
    nodes: total ? [table(['Stasiun', 'Kendala', 'Status', 'Waktu (UTC)'], rows, 'Alert belum selesai')] : [],
    message: total ? `Menampilkan ${items.length} dari ${total} alert belum selesai.` : 'Semua alert sudah selesai ditangani.',
  };
}

async function stationFailures() {
  const to = new Date();
  const from = new Date(to.getTime() - (DAYS - 1) * 86400000);
  const { items } = await api('/analytics/usage?' + new URLSearchParams({ from: isoDay(from), to: isoDay(to) }));
  const totals = new Map();
  for (const item of items) {
    const sum = totals.get(item.stationName) ?? { sessions: 0, failed: 0 };
    sum.sessions += item.sessionCount;
    sum.failed += item.failedSessionCount;
    totals.set(item.stationName, sum);
  }
  const worst = [...totals].filter(([, sum]) => sum.failed).sort((a, b) => b[1].failed - a[1].failed).slice(0, 5);
  const rows = worst.map(([name, sum]) => row(name, sum.failed, sum.sessions, Math.round(sum.failed / Math.max(1, sum.sessions) * 100) + '%'));
  return {
    nodes: worst.length ? [table(['Stasiun', 'Sesi gagal', 'Total sesi', 'Rasio gagal'], rows, 'Stasiun dengan sesi gagal terbanyak')] : [],
    message: worst.length ? `Lima teratas dalam ${DAYS} hari terakhir.` : `Tidak ada sesi gagal dalam ${DAYS} hari terakhir.`,
  };
}

// Context under each summary number. Yesterday is a full day, so it is shown as a figure, not a percentage.
async function summaryNotes(notes) {
  const [yesterday, today] = await dailyUsage(2);
  notes[0].textContent = `Kemarin ${yesterday.sessions} sesi`;
  const { totals } = await api('/dashboard/summary');
  document.getElementById('summary-users').textContent = totals.uniqueUserCount;
  notes[1].textContent = `Dari ${today.sessions} sesi hari ini`;
  notes[2].textContent = `${today.alerts} alert baru hari ini`;
}

// Returns a cleanup function; reloads whenever admin.js rewrites the summary numbers (live alerts included).
export function mountOverview(user) {
  const admin = user.role === 'SUPER_ADMIN';
  const hosts = [section('trend'), section('open-alerts'), ...(admin ? [section('station-failures')] : [])];
  const more = el('a', { href: '#alerts', textContent: 'Lihat semua alert' });
  let names;
  const users = el('div', { className: 'commuter-card metric' }, el('dt', { textContent: 'Pengguna hari ini' }),
    el('dd', { id: 'summary-users', textContent: '–' }), el('dd', { className: 'metric-note', textContent: 'Pengguna unik per stasiun' }));
  document.querySelector('.metrics').prepend(users);
  const notes = ['summary-sessions', 'summary-active', 'summary-alerts'].map(id => {
    const note = el('dd', { className: 'metric-note' });
    document.getElementById(id).after(note);
    return note;
  });
  const loads = [
    panel(hosts[0], `Pemakaian ${DAYS} hari`, [], async () => {
      const days = await dailyUsage(DAYS);
      return { nodes: [usageLegend(), usageChart(days)], message: `${days.reduce((sum, day) => sum + day.sessions, 0)} sesi dalam ${DAYS} hari terakhir.` };
    }),
    panel(hosts[1], 'Perlu ditangani', [more], async () => {
      names ??= new Map((await fetchAll('/stations')).map(station => [station.id, station.name]));
      return openAlerts(names);
    }),
    ...(admin ? [panel(hosts[2], 'Stasiun paling bermasalah', [], stationFailures)] : []),
  ];
  const reload = () => {
    loads.forEach(load => void load());
    summaryNotes(notes).catch(() => notes.forEach(note => { note.textContent = ''; }));
  };
  const observer = new MutationObserver(reload);
  observer.observe(document.getElementById('summary-alerts'), { childList: true });
  reload();
  return () => {
    observer.disconnect();
    users.remove();
    notes.forEach(note => note.remove());
    hosts.forEach(host => host.remove());
  };
}
