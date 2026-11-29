const filters = document.querySelector('.alert-filters');
const stationFilter = document.querySelector('#alert-station');
const statusFilter = document.querySelector('#alert-status');
const alertRows = document.querySelectorAll('.alert-table tbody tr');
const result = document.querySelector('#alert-result');

function filterAlerts() {
  let visibleCount = 0;

  for (const row of alertRows) {
    const stationMatches = !stationFilter.value || row.dataset.station === stationFilter.value;
    const statusMatches = !statusFilter.value || row.dataset.alertStatus === statusFilter.value;
    row.hidden = !(stationMatches && statusMatches);
    if (!row.hidden) visibleCount += 1;
  }

  result.textContent = visibleCount === 0
    ? 'Tidak ada alert yang cocok. Ubah filter untuk melihat hasil lain.'
    : `${visibleCount} alert.`;
}

filters.addEventListener('change', filterAlerts);
filterAlerts();
filters.hidden = false;
