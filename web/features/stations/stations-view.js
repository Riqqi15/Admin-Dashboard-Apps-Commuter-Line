import { api, fetchAll } from '../../shared/api.js';
import { button, field, input, openDialog, panel, row, searchBox, select, table } from '../../shared/dom.js';

const statusOptions = [['true', 'Aktif'], ['false', 'Nonaktif']];

export async function mountStations(host) {
  let load;
  const saved = async () => {
    document.dispatchEvent(new CustomEvent('admin:stations-changed'));
    await load();
  };

  function create() {
    const code = input({ required: true, maxLength: 20, pattern: '[A-Za-z0-9._\\-]{1,20}' });
    const name = input({ required: true, maxLength: 120 });
    openDialog({
      title: 'Tambah stasiun', fields: [field('Kode', code), field('Nama stasiun', name)], submitLabel: 'Simpan stasiun',
      onSubmit: async () => {
        await api('/stations', { method: 'POST', data: { code: code.value, name: name.value } });
        await saved();
      },
    });
  }

  function edit(station) {
    const name = input({ required: true, maxLength: 120, value: station.name });
    const status = select(statusOptions, String(station.isActive));
    openDialog({
      title: 'Ubah stasiun ' + station.code,
      description: 'Menonaktifkan stasiun akan mengeluarkan semua petugasnya dari sesi.',
      fields: [field('Nama stasiun', name), field('Status', status)], submitLabel: 'Simpan perubahan',
      onSubmit: async () => {
        await api('/stations/' + station.id, { method: 'PATCH', data: { name: name.value, isActive: status.value === 'true' } });
        await saved();
      },
    });
  }

  const search = searchBox('Cari kode atau nama stasiun');
  search.node.addEventListener('input', () => search.filter(host));
  load = panel(host, 'Stasiun', [search.node, button('Tambah stasiun', create)], async () => {
    const stations = await fetchAll('/stations');
    const rows = stations.map(item => row(item.name, item.code, item.isActive ? 'Aktif' : 'Nonaktif', button('Ubah', () => edit(item))));
    const grid = table(['Nama', 'Kode', 'Status', 'Aksi'], rows, 'Tabel stasiun');
    search.filter(grid);
    return {
      nodes: [grid],
      message: stations.length ? `${stations.length} stasiun` : 'Belum ada stasiun. Tambahkan stasiun pertama.',
    };
  });
  await load();
  return load;
}
