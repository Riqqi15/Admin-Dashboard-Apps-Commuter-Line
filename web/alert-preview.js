const filters = document.querySelector('.alert-filters');
const account = document.querySelector('#preview-account');
const role = document.querySelector('#preview-role');
const stationFilter = document.querySelector('#alert-station');
const stationField = document.querySelector('#alert-station-filter');
const statusFilter = document.querySelector('#alert-status');
const alertRows = [...document.querySelectorAll('.alert-table tbody tr')];
const result = document.querySelector('#alert-result');
const scope = document.querySelector('#summary-scope');
const sessions = document.querySelector('#summary-sessions');
const activeSessions = document.querySelector('#summary-active');
const activeAlerts = document.querySelector('#summary-alerts');
const detail = document.querySelector('#alert-detail');
const context = document.querySelector('#alert-detail-context');
const detailStatus = document.querySelector('#alert-detail-status');
const handler = document.querySelector('#alert-detail-handler');
const note = document.querySelector('#alert-detail-note');
const claim = document.querySelector('#alert-claim');
const resolveForm = document.querySelector('#alert-resolve');
const notesInput = document.querySelector('#alert-notes');
const feedback = document.querySelector('#alert-detail-feedback');
const closeDetail = detail.querySelector('[autofocus]');

const accounts = {
  admin: { label: 'Super Admin', station: '', stationLabel: 'Semua stasiun', sessions: 24, active: 7 },
  manggarai: { label: 'Petugas Manggarai', station: 'manggarai', stationLabel: 'Manggarai', sessions: 12, active: 4 },
  'tanah-abang': { label: 'Petugas Tanah Abang', station: 'tanah-abang', stationLabel: 'Tanah Abang', sessions: 12, active: 3 },
};
const statusLabels = { new: 'Baru', acknowledged: 'Ditangani', resolved: 'Selesai' };
let selectedAlert;

function canRead(row) {
  const station = accounts[role.value].station;
  return !station || row.dataset.station === station;
}

function updateOverview() {
  const actor = accounts[role.value];
  scope.textContent = actor.stationLabel;
  sessions.textContent = actor.sessions;
  activeSessions.textContent = actor.active;
  activeAlerts.textContent = alertRows.filter(row => canRead(row) && row.dataset.alertStatus !== 'resolved').length;
}

function filterAlerts() {
  let visibleCount = 0;

  for (const row of alertRows) {
    const stationMatches = !stationFilter.value || row.dataset.station === stationFilter.value;
    const statusMatches = !statusFilter.value || row.dataset.alertStatus === statusFilter.value;
    row.hidden = !(canRead(row) && stationMatches && statusMatches);
    if (!row.hidden) visibleCount += 1;
  }

  result.textContent = visibleCount === 0
    ? 'Tidak ada alert yang cocok. Ubah filter untuk melihat hasil lain.'
    : `${visibleCount} alert.`;
}

function canClaim(row) {
  return canRead(row) && row.dataset.alertStatus === 'new';
}

function canResolve(row) {
  return canRead(row) && row.dataset.alertStatus === 'acknowledged'
    && (role.value === 'admin' || row.dataset.handler === role.value);
}

function updateStatusChip(chip, status) {
  chip.dataset.status = status;
  chip.textContent = statusLabels[status];
}

function updateDetail() {
  const { alertStatus, handler: handlerId, notes } = selectedAlert.dataset;
  updateStatusChip(detailStatus, alertStatus);
  const handlerName = handlerId ? (accounts[handlerId]?.label ?? 'Petugas lain') : 'Belum diambil';
  handler.textContent = `Penanggung jawab: ${handlerName}`;
  note.textContent = notes ? `Catatan: ${notes}` : '';
  claim.hidden = !canClaim(selectedAlert);
  resolveForm.hidden = !canResolve(selectedAlert);
  feedback.textContent = alertStatus === 'acknowledged' && resolveForm.hidden
    ? 'Alert ini sedang ditangani akun lain.'
    : '';
}

function changeStatus(status) {
  selectedAlert.dataset.alertStatus = status;
  updateStatusChip(selectedAlert.querySelector('.commuter-chip'), status);
  updateOverview();
  filterAlerts();
  updateDetail();
}

for (const row of alertRows) {
  const [station, issue, , time] = row.cells;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'alert-detail-link';
  button.textContent = issue.textContent;
  const summary = `${issue.textContent} · ${station.textContent} · ${time.textContent} UTC`;
  button.setAttribute('aria-label', summary);
  button.addEventListener('click', () => {
    if (!canRead(row)) return;
    selectedAlert = row;
    context.textContent = summary;
    resolveForm.reset();
    notesInput.setCustomValidity('');
    updateDetail();
    detail.showModal();
  });
  issue.replaceChildren(button);
}

claim.addEventListener('click', () => {
  if (!canClaim(selectedAlert)) return;
  selectedAlert.dataset.handler = role.value;
  changeStatus('acknowledged');
  feedback.textContent = 'Alert sudah diambil.';
  notesInput.focus();
});

notesInput.addEventListener('input', () => notesInput.setCustomValidity(''));
resolveForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!canResolve(selectedAlert)) return;
  const notes = notesInput.value.trim();
  if (!notes) {
    notesInput.setCustomValidity('Isi catatan penanganan.');
    notesInput.reportValidity();
    return;
  }
  selectedAlert.dataset.notes = notes;
  changeStatus('resolved');
  feedback.textContent = 'Alert sudah diselesaikan.';
  closeDetail.focus();
});

detail.addEventListener('close', () => {
  if (selectedAlert.hidden) statusFilter.focus();
});

function updateAccount() {
  stationField.hidden = Boolean(accounts[role.value].station);
  stationFilter.value = '';
  updateOverview();
  filterAlerts();
}

filters.addEventListener('change', filterAlerts);
role.addEventListener('change', updateAccount);
updateAccount();
account.hidden = false;
filters.hidden = false;
