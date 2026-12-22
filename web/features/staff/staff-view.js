import { api, fetchAll } from '../../shared/api.js';
import { button, el, field, input, openDialog, panel, row, searchBox, select, table } from '../../shared/dom.js';
import { formatDateTime } from '../../shared/format.js';
import { PASSWORD_HINT, createPasswordChecklist, isStrongPassword } from '../../shared/password-policy.js';

const password = () => input({ type: 'password', required: true, minLength: 12, maxLength: 128, autocomplete: 'new-password' });
const passwordHint = PASSWORD_HINT;

export async function mountStaff(host) {
  let load;
  let stations = [];
  const stationOptions = current => stations
    .filter(item => item.isActive || item.id === current)
    .map(item => [item.id, item.name]);

  function create() {
    const username = input({ required: true, minLength: 3, maxLength: 50, pattern: '[A-Za-z0-9._\\-]{3,50}', autocomplete: 'off' });
    const secret = password();
    const checklist = createPasswordChecklist(secret);
    const station = select(stationOptions(), stationOptions()[0]?.[0]);
    openDialog({
      title: 'Tambah petugas', description: passwordHint,
      fields: [field('Nama pengguna', username), field('Kata sandi', secret), checklist.node, field('Stasiun', station)],
      submitLabel: 'Simpan petugas',
      onSubmit: async () => {
        if (!isStrongPassword(secret.value)) throw { code: 'PASSWORD_WEAK' };
        await api('/staff', { method: 'POST', data: { username: username.value, password: secret.value, stationId: station.value } });
        await load();
      },
    });
  }

  function edit(account) {
    const station = select(stationOptions(account.stationId), account.stationId);
    const status = select([['true', 'Aktif'], ['false', 'Nonaktif']], String(account.isActive));
    openDialog({
      title: 'Ubah ' + account.username, description: 'Perubahan akan mengakhiri sesi petugas ini.',
      fields: [field('Stasiun', station), field('Status', status)], submitLabel: 'Simpan perubahan',
      onSubmit: async () => {
        const data = { isActive: status.value === 'true' };
        if (station.value !== account.stationId) data.stationId = station.value;
        await api('/staff/' + account.id, { method: 'PATCH', data });
        await load();
      },
    });
  }

  function reset(account) {
    const secret = password();
    const checklist = createPasswordChecklist(secret);
    openDialog({
      title: 'Atur ulang sandi ' + account.username, description: passwordHint,
      fields: [field('Kata sandi', secret), checklist.node], submitLabel: 'Atur ulang sandi',
      onSubmit: async () => {
        if (!isStrongPassword(secret.value)) throw { code: 'PASSWORD_WEAK' };
        await api(`/staff/${account.id}/reset-password`, { method: 'POST', data: { newPassword: secret.value } });
        await load();
      },
    });
  }

  const search = searchBox('Cari nama pengguna atau stasiun');
  search.node.addEventListener('input', () => search.filter(host));
  load = panel(host, 'Petugas', [search.node, button('Tambah petugas', create)], async () => {
    const [accounts, list] = await Promise.all([fetchAll('/staff'), fetchAll('/stations')]);
    stations = list;
    const names = new Map(stations.map(item => [item.id, item.name]));
    const rows = accounts.map(account => row(
      account.username,
      names.get(account.stationId) ?? 'Stasiun tidak tersedia',
      account.isActive ? 'Aktif' : 'Nonaktif',
      formatDateTime(account.lastLoginAt),
      el('div', { className: 'row-actions' }, button('Ubah', () => edit(account)), button('Reset sandi', () => reset(account))),
    ));
    const grid = table(['Nama pengguna', 'Stasiun', 'Status', 'Masuk terakhir (WIB)', 'Aksi'], rows, 'Tabel petugas');
    search.filter(grid);
    return {
      nodes: [grid],
      message: accounts.length ? `${accounts.length} petugas` : 'Belum ada petugas. Tambahkan petugas pertama.',
    };
  });
  await load();
  return load;
}
