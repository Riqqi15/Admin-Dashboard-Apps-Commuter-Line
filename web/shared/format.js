const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const formatDateTime = value => (value ? dateTime.format(new Date(value)) : 'Belum pernah');
export const formatDay = value => shortDay.format(new Date(value));
export const isoDay = date => date.toISOString().slice(0, 10);

const messages = {
  VALIDATION_ERROR: 'Periksa kembali isian. Pastikan format dan panjangnya sesuai.',
  CONFLICT: 'Nama atau kode itu sudah dipakai, atau data baru saja berubah. Muat ulang lalu coba lagi.',
  STATION_INACTIVE: 'Stasiun itu nonaktif. Pilih stasiun yang aktif.',
  NOT_FOUND: 'Data sudah tidak tersedia. Muat ulang halaman.',
  FORBIDDEN: 'Akun ini tidak berhak melakukan aksi tersebut.',
  RATE_LIMITED: 'Terlalu banyak permintaan. Coba lagi nanti.',
};

export const errorText = error => messages[error.code] ?? 'Permintaan belum berhasil. Coba lagi.';
