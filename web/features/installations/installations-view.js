import { api, fetchAll } from '../../shared/api.js';
import { button, openDialog, panel, row, table } from '../../shared/dom.js';
import { formatDateTime } from '../../shared/format.js';

export async function mountInstallations(host) {
  let load;
  const revoke = installation => openDialog({
    title: 'Cabut instalasi ' + installation.id.slice(0, 8),
    description: 'Perangkat ini tidak bisa lagi mengirim data kamera. Aksi ini tidak dapat dibatalkan.',
    submitLabel: 'Cabut token',
    onSubmit: async () => {
      await api(`/installations/${installation.id}/revoke`, { method: 'POST', data: {} });
      await load();
    },
  });

  load = panel(host, 'Instalasi mobile', [], async () => {
    const items = await fetchAll('/installations');
    const rows = items.map(item => row(
      item.id.slice(0, 8),
      formatDateTime(item.createdAt),
      item.sessionCount,
      item.revokedAt ? 'Dicabut ' + formatDateTime(item.revokedAt) : 'Aktif',
      item.revokedAt ? '—' : button('Cabut', () => revoke(item)),
    ));
    return {
      nodes: [table(['ID perangkat', 'Terdaftar (UTC)', 'Jumlah sesi', 'Status', 'Aksi'], rows, 'Tabel instalasi mobile')],
      message: items.length ? `${items.length} instalasi` : 'Belum ada perangkat mobile yang terdaftar.',
    };
  });
  await load();
  return load;
}
