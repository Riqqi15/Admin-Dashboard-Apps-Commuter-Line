import { fetchAll } from '../../shared/api.js';
import { downloadCsv } from '../../shared/csv.js';
import { isoDay } from '../../shared/format.js';
import { PASSWORD_HINT, createPasswordChecklist, formatCooldown, isStrongPassword } from '../../shared/password-policy.js';

const byId = id => document.getElementById(id);
const csrfKey = 'commuter-admin-csrf';
const statusLabels = { NEW: 'Baru', ACKNOWLEDGED: 'Ditangani', RESOLVED: 'Selesai' };
const failureLabels = { CAMERA_INIT_FAILED: 'Kamera gagal dibuka', ANALYSIS_FAILED: 'Analisis gagal berulang' };
const auditLabels = {
  AUTH_LOGIN: 'Masuk', AUTH_LOGIN_FAILED: 'Login gagal', AUTH_LOGOUT: 'Keluar', AUTH_PASSWORD_CHANGED: 'Ganti kata sandi',
  STATION_CREATED: 'Stasiun dibuat', STATION_UPDATED: 'Stasiun diubah',
  STAFF_CREATED: 'Petugas ditambahkan', STAFF_UPDATED: 'Petugas diubah', STAFF_PASSWORD_RESET: 'Sandi petugas diatur ulang',
  ALERT_CREATED: 'Alert dibuat', ALERT_ACKNOWLEDGED: 'Alert diambil', ALERT_RESOLVED: 'Alert diselesaikan',
  ALERT_ACCESS_DENIED: 'Akses alert ditolak', RETENTION_RUN: 'Retensi data dijalankan',
  INSTALLATION_REVOKED: 'Instalasi mobile dicabut',
};
const errorLabels = {
  400: 'Periksa kembali isian dan filter.',
  401: 'Sesi berakhir. Masuk kembali untuk melanjutkan.',
  403: 'Akses ditolak. Masuk kembali jika sesi sudah berganti.',
  404: 'Alert sudah tidak tersedia untuk akun ini.',
  409: 'Alert sudah diambil. Periksa status terbarunya.',
  422: 'Status alert sudah berubah. Periksa status terbarunya.',
  429: 'Terlalu banyak permintaan. Coba lagi nanti.',
};
const svgNs = 'http://www.w3.org/2000/svg';
const feedbackIcons = {
  error: ['M12 8v4m0 4h.01', 'M22 12a10 10 0 11-20 0 10 10 0 0120 0z'],
  warning: ['M12 9v4m0 4h.01', 'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z'],
  info: ['M12 16v-4m0-4h.01', 'M22 12a10 10 0 11-20 0 10 10 0 0120 0z'],
  success: ['M9 12l2 2 4-4', 'M22 12a10 10 0 11-20 0 10 10 0 0120 0z'],
};
const eyeIcons = {
  show: ['M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z', 'M12 9a3 3 0 100 6 3 3 0 000-6z'],
  hide: ['M17.94 17.94A10.94 10.94 0 0112 19c-7 0-11-7-11-7a21.77 21.77 0 015.06-5.94', 'M9.9 4.24A9.12 9.12 0 0112 5c7 0 11 7 11 7a21.8 21.8 0 01-3.17 4.35', 'M1 1l22 22'],
};
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' });
const stations = new Map();
const dialog = byId('alert-detail');
const passwordDialog = byId('password-dialog');
const sessionChanges = new BroadcastChannel('commuter-admin-session');
const authCooldowns = [];
let csrf = sessionStorage.getItem(csrfKey);
let user;
let stream;
let detailId;
let detailRequest;
let activeAlert;
let contactTimer;
let busyAlert = false;
let detailNeedsRefresh = false;
let detailLoadFeedback = false;
let auditFilters = {};
let summaryRequest = 0;

const isAdmin = () => user?.role === 'SUPER_ADMIN';
const stationName = id => stations.get(id) ?? (id ? 'Stasiun tidak tersedia' : '—');

function saveCsrf(token) {
  csrf = token;
  if (token) sessionStorage.setItem(csrfKey, token);
  else sessionStorage.removeItem(csrfKey);
}

async function request(path, { method = 'GET', data, signal } = {}) {
  const currentUser = user;
  const headers = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch('/api/v1' + path, {
    method, headers, credentials: 'same-origin', cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(12000),
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok || !body.success) {
    const code = body.error?.code;
    const retryHeader = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
    const retryAfter = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined;
    if (currentUser && currentUser === user && ((response.status === 401 && code !== 'INVALID_CREDENTIALS') || code === 'CSRF_INVALID')) {
      showLogin('Sesi berakhir. Masuk kembali untuk melanjutkan.', 'warning');
    }
    throw Object.assign(new Error('API request failed'), { status: response.status, code, retryAfter });
  }
  return body.data;
}

function errorMessage(error) {
  if (error.code === 'PASSWORD_REUSE') return 'Kata sandi baru harus berbeda dari kata sandi saat ini.';
  if (error.status === 429 && error.retryAfter) return `Terlalu banyak percobaan. Coba lagi dalam ${formatCooldown(error.retryAfter)}.`;
  if (!error.status) return 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.';
  return errorLabels[error.status] ?? 'Data belum dapat dimuat. Coba lagi.';
}

function makeSvg(paths, className = '') {
  const icon = document.createElementNS(svgNs, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.8');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  if (className) icon.setAttribute('class', className);
  for (const d of paths) {
    const path = document.createElementNS(svgNs, 'path');
    path.setAttribute('d', d);
    icon.append(path);
  }
  return icon;
}

function setFeedback(node, message = '', tone = 'info') {
  if (!message) {
    node.replaceChildren();
    delete node.dataset.tone;
    node.setAttribute('role', 'status');
    return;
  }
  node.dataset.tone = tone;
  node.setAttribute('role', tone === 'error' || tone === 'warning' ? 'alert' : 'status');
  const text = document.createElement('span');
  text.textContent = message;
  node.replaceChildren(makeSvg(feedbackIcons[tone] ?? feedbackIcons.info, 'auth-feedback-icon'), text);
}

function setInvalid(inputs, invalid) {
  for (const field of inputs) {
    if (!field) continue;
    if (invalid) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
}

function setButtonLabel(button, label) {
  const existing = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
  if (existing) existing.textContent = label;
  else button.append(document.createTextNode(label));
}

function syncPasswordToggle(button, input) {
  const visible = input.type === 'text';
  button.setAttribute('aria-pressed', String(visible));
  const base = button.dataset.labelBase ?? button.getAttribute('aria-label') ?? 'kata sandi';
  button.dataset.labelBase = base;
  button.setAttribute('aria-label', visible ? base.replace(/^Tampilkan/, 'Sembunyikan') : base);
  button.replaceChildren(makeSvg(visible ? eyeIcons.hide : eyeIcons.show));
}

function resetPasswordToggles(root = document) {
  for (const button of root.querySelectorAll('[data-password-toggle]')) {
    const input = byId(button.dataset.passwordToggle);
    if (!input) continue;
    input.type = 'password';
    syncPasswordToggle(button, input);
  }
}

function createCooldown(button, feedback) {
  let timer;
  let active = false;
  const clear = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
    if (active) {
      active = false;
      button.disabled = false;
    }
  };
  const start = seconds => {
    clear();
    let remaining = Math.max(1, Math.ceil(seconds || 60));
    active = true;
    button.disabled = true;
    const render = () => {
      setFeedback(feedback, `Terlalu banyak percobaan gagal. Coba lagi dalam ${formatCooldown(remaining)}.`, 'warning');
    };
    render();
    timer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clear();
        setFeedback(feedback, 'Batas waktu tunggu selesai. Silakan coba masuk kembali.', 'info');
      } else {
        render();
      }
    }, 1000);
  };
  const handle = { start, clear, isActive: () => active };
  authCooldowns.push(handle);
  return handle;
}

function query(params) {
  return new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '')).toString();
}

function makeCell(row, value, tag = 'td') {
  const cell = document.createElement(tag);
  if (tag === 'th') cell.scope = 'row';
  if (value instanceof Node) cell.append(value);
  else cell.textContent = value;
  row.append(cell);
}

function setChip(chip, status) {
  chip.dataset.status = status.toLowerCase();
  chip.textContent = statusLabels[status] ?? status;
}

function alertRow(alert) {
  const row = document.createElement('tr');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'alert-detail-link';
  button.dataset.alertId = alert.id;
  button.textContent = failureLabels[alert.failureType] ?? alert.failureType;
  const station = stationName(alert.stationId);
  const time = dateTime.format(new Date(alert.createdAt));
  button.setAttribute('aria-label', `${button.textContent} · ${station} · ${time} WIB`);
  button.addEventListener('click', () => openAlert(alert.id));
  const chip = document.createElement('span');
  chip.className = 'commuter-chip';
  setChip(chip, alert.status);
  makeCell(row, station, 'th');
  makeCell(row, button);
  makeCell(row, chip);
  makeCell(row, time);
  return row;
}

function auditRow(entry) {
  const row = document.createElement('tr');
  makeCell(row, auditLabels[entry.action] ?? entry.action, 'th');
  makeCell(row, stationName(entry.stationId));
  makeCell(row, dateTime.format(new Date(entry.createdAt)));
  return row;
}

function alertButton(id) {
  return byId('alert-rows').querySelector(`button[data-alert-id="${CSS.escape(id)}"]`);
}

function pagedList(key, path, getFilters, makeRow, emptyText, filter) {
  const rows = byId(key + '-rows');
  const result = byId(key + '-result');
  const previous = byId(key + '-prev');
  const next = byId(key + '-next');
  let page = 1;
  let requestedPage = 1;
  let controller;
  let renderedQuery;
  let renderedFilters;

  function replaceRows(newRows) {
    const focusedId = rows.contains(document.activeElement) ? document.activeElement.dataset.alertId : undefined;
    rows.replaceChildren(...newRows);
    if (focusedId) (alertButton(focusedId) ?? filter).focus({ preventScroll: true });
  }

  function setPagination(canGoBack, canGoForward) {
    const focused = document.activeElement;
    previous.disabled = !canGoBack;
    next.disabled = !canGoForward;
    if ((focused === previous || focused === next) && focused.disabled) {
      (canGoBack ? previous : canGoForward ? next : filter).focus({ preventScroll: true });
    }
  }

  async function load(target = requestedPage) {
    const filters = getFilters();
    const filterQuery = query(filters);
    if (filterQuery !== renderedFilters) {
      target = 1;
      setPagination(false, false);
    }
    requestedPage = target;
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const params = query({ ...filters, page: target });
    if (params !== renderedQuery) replaceRows([]);
    result.textContent = 'Memuat…';
    try {
      const data = await request(`${path}?${params}`, { signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]) });
      if (current.signal.aborted) return;
      const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
      if (target > lastPage) return load(lastPage);
      page = target;
      renderedQuery = params;
      renderedFilters = filterQuery;
      replaceRows(data.items.map(makeRow));
      result.textContent = data.total ? `Halaman ${page} dari ${lastPage} · ${data.total} hasil` : emptyText;
      setPagination(page > 1, page < lastPage);
    } catch (error) {
      if (current.signal.aborted) return;
      replaceRows([]);
      setPagination(false, false);
      result.textContent = errorMessage(error);
    }
  }

  previous.addEventListener('click', () => load(page - 1));
  next.addEventListener('click', () => load(page + 1));
  return {
    load,
    clear() {
      controller?.abort();
      page = 1;
      requestedPage = 1;
      renderedQuery = undefined;
      renderedFilters = undefined;
      rows.replaceChildren();
      result.textContent = '';
      previous.disabled = next.disabled = true;
    },
  };
}

const alerts = pagedList('alert', '/alerts', () => ({
  status: byId('alert-status').value,
  stationId: isAdmin() ? byId('alert-station').value : '',
}), alertRow, 'Tidak ada alert yang cocok.', byId('alert-status'));
const audit = pagedList('audit', '/audit-logs', () => auditFilters, auditRow, 'Tidak ada aktivitas yang cocok.', byId('audit-action'));

function clearDashboard() {
  stream?.close();
  stream = undefined;
  summaryRequest++;
  if (dialog.open) dialog.close();
  if (passwordDialog.open) passwordDialog.close();
  clearDetail();
  alerts.clear();
  audit.clear();
  stations.clear();
  auditFilters = {};
  byId('alert-filters').reset();
  byId('audit-filters').reset();
  for (const id of ['alert-station', 'audit-station']) byId(id).options.length = 1;
  for (const id of ['summary-sessions', 'summary-active', 'summary-alerts']) byId(id).textContent = '–';
  for (const id of ['dashboard-feedback', 'summary-scope', 'account-name', 'account-role']) byId(id).textContent = '';
}

function showLogin(message = '', tone = 'info') {
  user = undefined;
  saveCsrf(null);
  for (const cooldown of authCooldowns) cooldown.clear();
  clearDashboard();
  document.dispatchEvent(new CustomEvent('admin:signout'));
  byId('dashboard-view').hidden = true;
  byId('auth-view').hidden = false;
  byId('password-form').reset();
  byId('login-form').reset();
  setInvalid([byId('username'), byId('password'), byId('current-password'), byId('new-password'), byId('confirm-new-password')], false);
  resetPasswordToggles(byId('auth-view'));
  byId('password-form').hidden = true;
  byId('login-form').hidden = false;
  byId('auth-title').textContent = 'Commuter Access Admin';
  byId('auth-description').textContent = 'Masuk untuk memantau Camera Assist dan alert stasiun.';
  setFeedback(byId('auth-feedback'), message, tone);
}

sessionChanges.addEventListener('message', () => {
  if (user) showLogin('Sesi berubah di tab lain. Masuk kembali untuk melanjutkan.', 'info');
});

async function checkSession() {
  const account = user;
  if (!account) return false;
  try {
    const profile = await request('/auth/me');
    if (account !== user) return false;
    if (profile.id !== account.id || profile.role !== account.role
      || profile.stationId !== account.stationId || profile.mustChangePassword !== account.mustChangePassword) {
      showLogin('Sesi berubah. Masuk kembali untuk melanjutkan.', 'warning');
      return false;
    }
    return true;
  } catch {
    if (account === user) clearAlertContact();
    return false;
  }
}

function showPasswordForm() {
  byId('login-form').hidden = true;
  byId('password-form').reset();
  resetPasswordToggles(byId('password-form'));
  setInvalid([byId('current-password'), byId('new-password'), byId('confirm-new-password')], false);
  forcedPasswordChecklist.update();
  byId('password-form').hidden = false;
  byId('auth-title').textContent = 'Ganti kata sandi';
  byId('auth-description').textContent = PASSWORD_HINT;
  setFeedback(byId('auth-feedback'));
  byId('current-password').focus();
}

async function loadStations() {
  const account = user;
  let page = 1;
  let data;
  do {
    data = await request(`/stations?page=${page}&pageSize=100`);
    if (account !== user) return;
    for (const station of data.items) stations.set(station.id, station.name);
  } while (page++ * data.pageSize < data.total);

  for (const id of ['alert-station', 'audit-station']) {
    const select = byId(id);
    const selected = select.value;
    select.options.length = 1;
    for (const [stationId, name] of stations) select.add(new Option(name, stationId));
    select.value = stations.has(selected) ? selected : '';
  }
}

async function loadSummary() {
  const current = ++summaryRequest;
  const stationId = isAdmin() ? byId('alert-station').value : user.stationId;
  const params = query({ stationId: isAdmin() ? stationId : '' });
  try {
    const data = await request('/dashboard/summary?' + params);
    if (current !== summaryRequest) return;
    const name = stationId ? stationName(stationId) : 'Semua stasiun';
    byId('summary-scope').textContent = `${name} · ${dateOnly.format(new Date(data.date))} (WIB)`;
    byId('summary-sessions').textContent = data.totals.sessionCount;
    byId('summary-active').textContent = data.totals.activeSessions;
    byId('summary-alerts').textContent = data.totals.openAlerts;
  } catch (error) {
    if (current !== summaryRequest) return;
    for (const id of ['summary-sessions', 'summary-active', 'summary-alerts']) byId(id).textContent = '–';
    byId('summary-scope').textContent = errorMessage(error);
  }
}

async function refreshDashboard(refreshStations = false) {
  const account = user;
  if (!account) return;
  if (refreshStations) {
    try {
      await loadStations();
      if (account === user) byId('dashboard-feedback').textContent = '';
    } catch (error) {
      if (account === user) byId('dashboard-feedback').textContent = errorMessage(error);
    }
  }
  if (account !== user) return;
  await Promise.all([loadSummary(), alerts.load(), isAdmin() ? audit.load() : undefined]);
}

function showDashboard() {
  byId('auth-view').hidden = true;
  byId('dashboard-view').hidden = false;
  byId('account-name').textContent = user.username;
  byId('account-role').textContent = isAdmin() ? 'Super Admin' : 'Petugas Stasiun';
  byId('alert-station-field').hidden = byId('audit').hidden = byId('audit-link').hidden = !isAdmin();
  void refreshDashboard(true);
  document.dispatchEvent(new CustomEvent('admin:session', { detail: user }));
  const connection = new EventSource('/api/v1/alerts/stream');
  stream = connection;
  connection.addEventListener('open', async () => {
    if (stream !== connection || !await checkSession() || stream !== connection) return;
    void refreshDashboard();
    refreshLiveDetail();
  });
  for (const event of ['alert.created', 'alert.updated']) {
    connection.addEventListener(event, update => {
      if (stream !== connection) return;
      void refreshDashboard();
      let alertId;
      try { alertId = JSON.parse(update.data)?.alertId; } catch { return; }
      if (alertId && alertId === detailId) refreshLiveDetail();
    });
  }
  connection.addEventListener('error', () => {
    if (stream === connection) void checkSession();
  });
}

function enterSession(account) {
  user = account;
  if (user.mustChangePassword) showPasswordForm();
  else showDashboard();
}

function bindAuthForm(id, path, credentials, validate) {
  const form = byId(id);
  const submit = form.querySelector('[type=submit]');
  const feedback = byId('auth-feedback');
  const cooldown = createCooldown(submit, feedback);
  const defaultLabel = submit.textContent.trim();
  const loadingLabel = path === '/auth/login' ? 'Memeriksa…' : 'Menyimpan…';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || cooldown.isActive()) return;
    const problem = validate?.();
    if (problem) {
      setFeedback(feedback, problem, 'error');
      return;
    }
    setInvalid([...form.querySelectorAll('input')], false);
    submit.disabled = true;
    setButtonLabel(submit, loadingLabel);
    byId('auth-logout').disabled = true;
    setFeedback(feedback);
    try {
      const { user: account, csrfToken } = await request(path, { method: 'POST', data: credentials() });
      cooldown.clear();
      form.reset();
      resetPasswordToggles(form);
      forcedPasswordChecklist.update();
      saveCsrf(csrfToken);
      sessionChanges.postMessage('changed');
      enterSession(account);
    } catch (error) {
      if (error.status === 429) {
        cooldown.start(error.retryAfter ?? 60);
      } else if (path === '/auth/login' && error.code === 'INVALID_CREDENTIALS') {
        setInvalid([byId('username'), byId('password')], true);
        setFeedback(feedback, 'Nama pengguna atau kata sandi salah. Periksa kembali lalu coba lagi.', 'error');
        byId('password').focus();
        byId('password').select();
      } else if (path === '/auth/login' && error.code === 'VALIDATION_ERROR') {
        setInvalid([byId('username')], true);
        setFeedback(feedback, 'Format nama pengguna tidak valid. Gunakan 3–50 karakter huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).', 'error');
        byId('username').focus();
      } else if (path === '/auth/change-password' && error.code === 'INVALID_CREDENTIALS') {
        setInvalid([byId('current-password')], true);
        setFeedback(feedback, 'Kata sandi saat ini tidak sesuai.', 'error');
        byId('current-password').focus();
      } else {
        setFeedback(feedback, errorMessage(error), 'error');
      }
    } finally {
      setButtonLabel(submit, defaultLabel);
      if (!cooldown.isActive()) submit.disabled = false;
      byId('auth-logout').disabled = false;
    }
  });
}

function clearDetail() {
  detailRequest?.abort();
  detailRequest = undefined;
  detailId = undefined;
  detailNeedsRefresh = false;
  detailLoadFeedback = false;
  activeAlert = undefined;
  clearAlertContact();
  for (const id of ['alert-detail-context', 'alert-detail-status', 'alert-detail-handler', 'alert-detail-note', 'alert-detail-id', 'alert-detail-feedback']) byId(id).textContent = '';
  byId('alert-resolve').reset();
  byId('alert-notes').setCustomValidity('');
  byId('alert-claim').hidden = byId('alert-resolve').hidden = true;
}

function clearAlertContact() {
  clearTimeout(contactTimer);
  byId('alert-detail-contact').textContent = '';
}

function renderDetail(alert, elapsedMs = 0) {
  const { user: contact, userVisibleForMs, ...state } = alert;
  activeAlert = state;
  const failure = failureLabels[alert.failureType] ?? alert.failureType;
  byId('alert-detail-context').textContent = `${failure} · ${stationName(alert.stationId)} · ${dateTime.format(new Date(alert.createdAt))} WIB`;
  setChip(byId('alert-detail-status'), alert.status);
  clearAlertContact();
  const remaining = userVisibleForMs - elapsedMs;
  if (!document.hidden && contact && Number.isFinite(remaining) && remaining > 0) {
    byId('alert-detail-contact').textContent = [contact.displayName, contact.phone].filter(Boolean).join(' · ');
    contactTimer = setTimeout(clearAlertContact, remaining);
  }
  const mine = alert.assignedToId === user.id;
  byId('alert-detail-handler').textContent = alert.assignedToId
    ? (mine ? 'Ditangani oleh Anda' : 'Ditangani oleh akun lain')
    : 'Belum diambil';
  byId('alert-detail-note').textContent = alert.resolutionNote ? 'Catatan: ' + alert.resolutionNote : '';
  byId('alert-detail-id').textContent = 'ID alert: ' + alert.id;
  const focused = document.activeElement;
  const claim = byId('alert-claim');
  const resolve = byId('alert-resolve');
  claim.hidden = alert.status !== 'NEW';
  resolve.hidden = alert.status !== 'ACKNOWLEDGED' || (!isAdmin() && !mine);
  if ((claim.hidden && focused === claim) || (resolve.hidden && resolve.contains(focused))) {
    dialog.querySelector('[autofocus]').focus();
  }
}

function openAlert(id) {
  if (dialog.open) return;
  clearDetail();
  detailId = id;
  dialog.showModal();
  void refreshAlertDetail();
}

async function refreshAlertDetail({ quiet = false } = {}) {
  const id = detailId;
  const account = user;
  if (!id || !account || !dialog.open) return false;
  detailRequest?.abort();
  const load = new AbortController();
  detailRequest = load;
  const feedback = byId('alert-detail-feedback');
  if (!quiet) {
    feedback.textContent = 'Memuat detail…';
    detailLoadFeedback = true;
  }
  try {
    const started = performance.now();
    const alert = await request('/alerts/' + id, { signal: AbortSignal.any([load.signal, AbortSignal.timeout(12000)]) });
    if (load.signal.aborted || !dialog.open || account !== user || id !== detailId) return false;
    renderDetail(alert, performance.now() - started);
    if (detailLoadFeedback) feedback.textContent = '';
    detailLoadFeedback = false;
    return true;
  } catch (error) {
    if (!load.signal.aborted && dialog.open && account === user && id === detailId) {
      clearAlertContact();
      byId('alert-claim').hidden = byId('alert-resolve').hidden = true;
      feedback.textContent = errorMessage(error);
      detailLoadFeedback = true;
    }
    return false;
  }
}

function refreshLiveDetail() {
  if (!detailId) return;
  if (busyAlert) detailNeedsRefresh = true;
  else void refreshAlertDetail({ quiet: true });
}

async function changeAlert(action, data) {
  if (busyAlert || !activeAlert) return;
  const { id } = activeAlert;
  const account = user;
  const feedback = byId('alert-detail-feedback');
  const buttons = [...dialog.querySelectorAll('button')];
  busyAlert = true;
  detailLoadFeedback = false;
  detailRequest?.abort();
  clearAlertContact();
  for (const button of buttons) button.disabled = true;
  feedback.textContent = 'Menyimpan…';
  const path = '/alerts/' + id;
  try {
    const updated = await request(`${path}/${action}`, { method: 'PATCH', data });
    if (account !== user) return;
    renderDetail(updated);
    byId('alert-resolve').reset();
    const refreshed = await refreshAlertDetail({ quiet: true });
    if (account !== user) return;
    const message = action === 'acknowledge' ? 'Alert sudah diambil.' : 'Alert sudah diselesaikan.';
    feedback.textContent = refreshed ? message : message + ' Tutup dan buka kembali detail untuk memuat data terbaru.';
    detailLoadFeedback = false;
  } catch (error) {
    if (account !== user) return;
    await refreshAlertDetail({ quiet: true });
    if (account === user) {
      feedback.textContent = errorMessage(error);
      detailLoadFeedback = false;
    }
  } finally {
    busyAlert = false;
    for (const button of buttons) button.disabled = false;
    if (account === user) {
      if (dialog.open) (byId('alert-resolve').hidden ? buttons[0] : byId('alert-notes')).focus();
      if (detailNeedsRefresh) {
        detailNeedsRefresh = false;
        refreshLiveDetail();
      }
      void refreshDashboard();
    }
  }
}

async function logout(button) {
  const passwordSubmit = byId('password-form').querySelector('[type=submit]');
  button.disabled = true;
  passwordSubmit.disabled = true;
  try {
    await request('/auth/logout', { method: 'POST', data: {} });
    sessionChanges.postMessage('changed');
    showLogin('Anda sudah keluar.', 'success');
  } catch (error) {
    if (user) {
      if (user.mustChangePassword) setFeedback(byId('auth-feedback'), errorMessage(error), 'error');
      else byId('dashboard-feedback').textContent = errorMessage(error);
    }
  } finally {
    button.disabled = false;
    passwordSubmit.disabled = false;
  }
}

const forcedPasswordChecklist = createPasswordChecklist(byId('new-password'));
byId('new-password-rules').append(forcedPasswordChecklist.node);
const selfPasswordChecklist = createPasswordChecklist(byId('self-new-password'));
byId('self-password-rules').append(selfPasswordChecklist.node);

for (const button of document.querySelectorAll('[data-password-toggle]')) {
  const input = byId(button.dataset.passwordToggle);
  if (!input) continue;
  syncPasswordToggle(button, input);
  button.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    syncPasswordToggle(button, input);
    input.focus();
  });
}
for (const input of document.querySelectorAll('#login-form input, #password-form input, #self-password-form input')) {
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
}

function validateLoginInputs() {
  const userField = byId('username');
  const passField = byId('password');
  const rawUser = userField.value.trim();
  const rawPass = passField.value;
  if (!rawUser && !rawPass) {
    setInvalid([userField, passField], true);
    userField.focus();
    return 'Isi nama pengguna dan kata sandi terlebih dahulu.';
  }
  if (!rawUser) {
    setInvalid([userField], true);
    userField.focus();
    return 'Isi nama pengguna terlebih dahulu.';
  }
  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(rawUser)) {
    setInvalid([userField], true);
    userField.focus();
    return 'Format nama pengguna tidak valid. Gunakan 3–50 karakter huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).';
  }
  if (!rawPass) {
    setInvalid([passField], true);
    passField.focus();
    return 'Isi kata sandi terlebih dahulu.';
  }
  return '';
}

function validatePasswordPair(newInput, confirmInput) {
  if (!isStrongPassword(newInput.value)) {
    setInvalid([newInput], true);
    newInput.focus();
    return PASSWORD_HINT;
  }
  if (newInput.value !== confirmInput.value) {
    setInvalid([confirmInput], true);
    confirmInput.focus();
    return 'Konfirmasi kata sandi baru tidak sama.';
  }
  return '';
}

const selfPasswordForm = byId('self-password-form');
const selfPasswordSubmit = selfPasswordForm.querySelector('[type=submit]');
const selfPasswordFeedback = byId('password-dialog-feedback');
const selfPasswordCooldown = createCooldown(selfPasswordSubmit, selfPasswordFeedback);

byId('change-password').addEventListener('click', () => {
  selfPasswordForm.reset();
  resetPasswordToggles(selfPasswordForm);
  setInvalid([...selfPasswordForm.querySelectorAll('input')], false);
  selfPasswordChecklist.update();
  if (!selfPasswordCooldown.isActive()) setFeedback(selfPasswordFeedback);
  passwordDialog.showModal();
  byId('self-current-password').focus();
});

passwordDialog.addEventListener('close', () => {
  selfPasswordForm.reset();
  resetPasswordToggles(selfPasswordForm);
  setInvalid([...selfPasswordForm.querySelectorAll('input')], false);
  selfPasswordChecklist.update();
  if (!selfPasswordCooldown.isActive()) setFeedback(selfPasswordFeedback);
});

selfPasswordForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (selfPasswordSubmit.disabled || selfPasswordCooldown.isActive()) return;
  const problem = validatePasswordPair(byId('self-new-password'), byId('self-confirm-password'));
  if (problem) {
    setFeedback(selfPasswordFeedback, problem, 'error');
    return;
  }
  setInvalid([...selfPasswordForm.querySelectorAll('input')], false);
  selfPasswordSubmit.disabled = true;
  setButtonLabel(selfPasswordSubmit, 'Menyimpan…');
  setFeedback(selfPasswordFeedback);
  try {
    const { user: account, csrfToken } = await request('/auth/change-password', {
      method: 'POST',
      data: {
        currentPassword: byId('self-current-password').value,
        newPassword: byId('self-new-password').value,
      },
    });
    selfPasswordCooldown.clear();
    user = account;
    saveCsrf(csrfToken);
    sessionChanges.postMessage('changed');
    passwordDialog.close();
    byId('dashboard-feedback').textContent = 'Kata sandi berhasil diperbarui.';
  } catch (error) {
    if (error.status === 429) selfPasswordCooldown.start(error.retryAfter ?? 60);
    else if (error.code === 'INVALID_CREDENTIALS') {
      setInvalid([byId('self-current-password')], true);
      setFeedback(selfPasswordFeedback, 'Kata sandi saat ini tidak sesuai.', 'error');
      byId('self-current-password').focus();
    } else setFeedback(selfPasswordFeedback, errorMessage(error), 'error');
  } finally {
    setButtonLabel(selfPasswordSubmit, 'Simpan kata sandi');
    if (!selfPasswordCooldown.isActive()) selfPasswordSubmit.disabled = false;
  }
});

for (const [value, label] of Object.entries(auditLabels)) byId('audit-action').add(new Option(label, value));
bindAuthForm('login-form', '/auth/login', () => ({ username: byId('username').value, password: byId('password').value }), validateLoginInputs);
bindAuthForm('password-form', '/auth/change-password', () => ({
  currentPassword: byId('current-password').value, newPassword: byId('new-password').value,
}), () => validatePasswordPair(byId('new-password'), byId('confirm-new-password')));
for (const id of ['logout', 'auth-logout']) byId(id).addEventListener('click', event => void logout(event.currentTarget));
byId('refresh').addEventListener('click', () => void refreshDashboard(true));
byId('alert-filters').addEventListener('submit', event => event.preventDefault());
byId('alert-status').addEventListener('change', () => void alerts.load(1));
byId('alert-station').addEventListener('change', () => {
  void alerts.load(1);
  void loadSummary();
});
byId('audit-filters').addEventListener('submit', event => {
  event.preventDefault();
  auditFilters = Object.fromEntries(new FormData(event.currentTarget));
  void audit.load(1);
});
// Exports every page that matches the applied filters, not only the page on screen.
byId('audit-export').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const filters = query(auditFilters);
    const entries = await fetchAll('/audit-logs' + (filters ? '?' + filters : ''));
    downloadCsv(`log-aktivitas-${isoDay(new Date())}.csv`, [
      ['Waktu (WIB)', 'Aksi', 'Stasiun', 'Jenis entitas', 'ID entitas'],
      ...entries.map(entry => [dateTime.format(new Date(entry.createdAt)), auditLabels[entry.action] ?? entry.action, stationName(entry.stationId), entry.entityType, entry.entityId]),
    ]);
  } catch (error) {
    byId('audit-result').textContent = errorMessage(error);
  } finally {
    button.disabled = false;
  }
});
byId('alert-claim').addEventListener('click', () => void changeAlert('acknowledge', {}));
byId('alert-notes').addEventListener('input', event => event.target.setCustomValidity(''));
byId('alert-resolve').addEventListener('submit', event => {
  event.preventDefault();
  const field = byId('alert-notes');
  const notes = field.value.trim();
  if (!notes) {
    field.setCustomValidity('Isi catatan penanganan.');
    field.reportValidity();
    return;
  }
  void changeAlert('resolve', { notes });
});
dialog.addEventListener('cancel', event => { if (busyAlert) event.preventDefault(); });
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  const closedAlert = detailId;
  clearDetail();
  if (user && closedAlert && document.activeElement === document.body) {
    (alertButton(closedAlert) ?? byId('alert-status')).focus();
  }
});
document.addEventListener('visibilitychange', async () => {
  clearAlertContact();
  if (document.hidden || !await checkSession()) return;
  refreshLiveDetail();
});

document.addEventListener('admin:stations-changed', () => void refreshDashboard(true));
byId('startup-help').hidden = true;
if (csrf) {
  request('/auth/me').then(enterSession, error => showLogin(error.status === 401 ? 'Sesi berakhir. Masuk kembali.' : errorMessage(error), error.status === 401 ? 'warning' : 'error'));
} else {
  showLogin();
}
