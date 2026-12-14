// One menu entry = one page. Uses a class, not `hidden`, which admin.js owns for role access.
const pages = {
  overview: { title: 'Ringkasan Camera Assist', show: ['overview', 'trend', 'open-alerts', 'station-failures'] },
  alerts: { title: 'Daftar alert', show: ['alerts'] },
  audit: { title: 'Log aktivitas', show: ['audit'] },
  usage: { title: 'Pemakaian', show: ['usage'] },
  stations: { title: 'Stasiun', show: ['stations'] },
  staff: { title: 'Petugas', show: ['staff'] },
  installations: { title: 'Instalasi mobile', show: ['installations'] },
};

function showPage() {
  const requested = location.hash.slice(1);
  const allowed = Object.hasOwn(pages, requested) && !document.querySelector(`.dashboard-nav a[href="#${requested}"]`).hidden;
  const name = allowed ? requested : 'overview';
  const { title, show } = pages[name];
  const metrics = document.querySelector('[aria-labelledby="overview-title"]');
  metrics.classList.toggle('page-off', !show.includes('overview'));
  for (const id of ['trend', 'open-alerts', 'station-failures', 'alerts', 'audit', 'usage', 'stations', 'staff', 'installations']) {
    document.getElementById(id)?.classList.toggle('page-off', !show.includes(id));
  }
  document.querySelector('#overview h1').textContent = title;
  for (const link of document.querySelectorAll('.dashboard-nav a')) {
    if (link.hash === '#' + name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => {
  // Back/forward must not leave a modal from the previous page on top of the next one.
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  showPage();
});
// Deferred so admin.js has finished showing the links this role may open.
document.addEventListener('admin:session', () => setTimeout(showPage));
