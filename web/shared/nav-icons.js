// Outline icons for the menu, drawn inline because the CSP allows no external assets.
const paths = {
  overview: 'M3 11l9-8 9 8M5 10v10h14V10',
  alerts: 'M18 8a6 6 0 00-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 004 0',
  audit: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  usage: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  stations: 'M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
  staff: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M16 4a4 4 0 010 7M18 14a7 7 0 014 7',
  installations: 'M7 2h10a1 1 0 011 1v18a1 1 0 01-1 1H7a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2',
};
const ns = 'http://www.w3.org/2000/svg';

for (const link of document.querySelectorAll('.dashboard-nav a')) {
  const icon = document.createElementNS(ns, 'svg');
  const attributes = { viewBox: '0 0 24 24', class: 'nav-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [name, value] of Object.entries(attributes)) icon.setAttribute(name, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[link.hash.slice(1)]);
  icon.append(path);
  link.prepend(icon);
}
