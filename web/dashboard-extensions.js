// Adds the usage, station, staff and installation sections on top of admin.js.
// Contract: admin.js emits `admin:session` and `admin:signout`, and listens for `admin:stations-changed`.
import { mountInstallations } from './features/installations/installations-view.js';
import { mountOverview } from './features/overview/overview-view.js';
import { mountStaff } from './features/staff/staff-view.js';
import { mountStations } from './features/stations/stations-view.js';
import { mountUsage } from './features/usage/usage-view.js';
import './shared/pages.js';
import './shared/button-icons.js';
import './shared/nav-icons.js';

const features = [
  { id: 'usage', mount: mountUsage, adminOnly: false },
  { id: 'stations', mount: mountStations, adminOnly: true },
  { id: 'staff', mount: mountStaff, adminOnly: true },
  { id: 'installations', mount: mountInstallations, adminOnly: true },
];
let reloaders = [];
let generation = 0;
let unmountOverview;

function reset() {
  generation++;
  unmountOverview?.();
  unmountOverview = undefined;
  reloaders = [];
  document.querySelectorAll('dialog.alert-detail:not(#alert-detail)').forEach(dialog => dialog.close());
  for (const { id } of features) {
    const host = document.getElementById(id);
    host.replaceChildren();
    host.hidden = document.getElementById(id + '-link').hidden = true;
  }
}

document.addEventListener('admin:signout', reset);
document.addEventListener('admin:session', async ({ detail: user }) => {
  reset();
  const current = generation;
  unmountOverview = mountOverview(user);
  for (const { id, mount, adminOnly } of features) {
    if (adminOnly && user.role !== 'SUPER_ADMIN') continue;
    const host = document.getElementById(id);
    host.hidden = document.getElementById(id + '-link').hidden = false;
    mount(host, user).then(
      load => { if (current === generation) reloaders.push(load); },
      () => { if (current === generation) host.textContent = 'Bagian ini belum dapat dimuat. Muat ulang halaman.'; },
    );
  }
});
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('refresh').addEventListener('click', () => reloaders.forEach(load => void load()));
});
