import { fetchAll } from '../../shared/api.js';
import { downloadCsv } from '../../shared/csv.js';
import { button, el, field, panel, row, select, table } from '../../shared/dom.js';
import { formatDay, isoDay } from '../../shared/format.js';
import { dailyUsage } from './usage-data.js';

const series = [['sessions', 'Sesi'], ['failed', 'Sesi gagal'], ['alerts', 'Alert']];
const svgNs = 'http://www.w3.org/2000/svg';
const svg = (tag, attributes, text) => {
  const node = document.createElementNS(svgNs, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
};

export function usageChart(days) {
  const width = 720;
  const height = 240;
  const left = 32;
  const bottom = 24;
  const plot = height - bottom - 8;
  const max = Math.max(1, ...days.flatMap(day => series.map(([key]) => day[key])));
  const slot = (width - left) / days.length;
  const bar = Math.max(2, (slot - 4) / series.length);
  const labelEvery = Math.ceil(days.length / 8);
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'usage-chart', role: 'img', 'aria-label': 'Grafik pemakaian harian; angka lengkap ada pada tabel di bawahnya' });
  for (const value of [0, Math.ceil(max / 2), max]) {
    const y = 8 + plot - (value / max) * plot;
    root.append(svg('line', { x1: left, x2: width, y1: y, y2: y, class: 'grid' }), svg('text', { x: left - 6, y: y + 4, 'text-anchor': 'end' }, value));
  }
  days.forEach((day, index) => {
    const x = left + index * slot + 2;
    series.forEach(([key, label], position) => {
      const size = (day[key] / max) * plot;
      const rect = svg('rect', { x: x + position * bar, y: 8 + plot - size, width: bar - 1, height: size, class: key });
      rect.append(svg('title', {}, `${formatDay(day.date)} · ${label}: ${day[key]}`));
      root.append(rect);
    });
    if (index % labelEvery === 0) root.append(svg('text', { x: x + (slot - 4) / 2, y: height - 8, 'text-anchor': 'middle' }, formatDay(day.date)));
  });
  return root;
}

export const usageLegend = () => el('ul', { className: 'usage-legend' },
  ...series.map(([key, label]) => el('li', {}, el('span', { className: 'swatch ' + key }), label)));

export async function mountUsage(host, user) {
  const range = select([['7', '7 hari'], ['14', '14 hari'], ['30', '30 hari']], '14');
  const controls = [field('Rentang', range)];
  let station;
  // Rebuilds the station options, keeping the current choice, so stations added or renamed elsewhere appear here.
  const fillStations = async () => {
    const selected = station.value;
    const stations = await fetchAll('/stations');
    station.replaceChildren(...select([['', 'Semua stasiun'], ...stations.map(item => [item.id, item.name])]).options);
    station.value = stations.some(item => item.id === selected) ? selected : '';
  };
  if (user.role === 'SUPER_ADMIN') {
    station = select([]);
    await fillStations();
    controls.push(field('Stasiun', station));
    const onStationsChanged = () => {
      if (!station.isConnected) return document.removeEventListener('admin:stations-changed', onStationsChanged);
      void fillStations().catch(() => {});
    };
    document.addEventListener('admin:stations-changed', onStationsChanged);
  }
  let shown = [];
  controls.push(button('Unduh CSV', () => downloadCsv(`pemakaian-${isoDay(new Date())}.csv`, [
    ['Tanggal (WIB)', 'Stasiun', 'Sesi', 'Sesi gagal', 'Alert'],
    ...shown.map(day => [day.date, station ? station.selectedOptions[0].text : 'Stasiun akun', day.sessions, day.failed, day.alerts]),
  ])));
  const load = panel(host, 'Pemakaian harian', controls, async () => {
    const days = await dailyUsage(Number(range.value), station?.value);
    shown = days;
    const totals = days.reduce((sum, day) => sum + day.sessions, 0);
    const rows = [...days].reverse().map(day => row(formatDay(day.date), day.sessions, day.failed, day.alerts));
    return {
      nodes: [usageLegend(), usageChart(days), table(['Tanggal (WIB)', 'Sesi', 'Sesi gagal', 'Alert'], rows, 'Tabel pemakaian harian')],
      message: totals ? `${totals} sesi dalam ${days.length} hari terakhir` : 'Belum ada sesi pada rentang ini. Pilih rentang lain.',
    };
  });
  range.addEventListener('change', load);
  station?.addEventListener('change', load);
  await load();
  // "Muat ulang data" also refreshes the station list, like the alert and audit filters do.
  return async () => {
    if (station) await fillStations().catch(() => {});
    await load();
  };
}
