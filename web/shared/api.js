// Same session as admin.js: HttpOnly cookie plus the CSRF token it keeps in sessionStorage.
const csrfKey = 'commuter-admin-csrf';

export async function api(path, { method = 'GET', data } = {}) {
  const headers = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const csrf = sessionStorage.getItem(csrfKey);
  if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch('/api/v1' + path, {
    method, headers, credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok || !body.success) {
    const code = body.error?.code;
    // An expired session or token is handled by admin.js: reload and let it show the login screen.
    if (response.status === 401 || code === 'CSRF_INVALID') {
      sessionStorage.removeItem(csrfKey);
      location.reload();
    }
    throw Object.assign(new Error('API request failed'), { status: response.status, code });
  }
  return body.data;
}

// ponytail: loads every page; add paging controls if a list grows past a few hundred rows.
export async function fetchAll(path) {
  const items = [];
  let page = 1;
  let data;
  do {
    data = await api(`${path}${path.includes('?') ? '&' : '?'}page=${page}&pageSize=100`);
    items.push(...data.items);
  } while (page++ * data.pageSize < data.total);
  return items;
}
