// Gives every labelled button an outline icon and a colour variant, including buttons
// rendered later. Matched by label so the original dashboard files stay untouched.
const plus = 'M12 5v14M5 12h14';
const check = 'M20 6L9 17l-5-5';
const buttons = {
  Masuk: ['M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3'],
  Keluar: ['M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9', 'danger'],
  'Muat ulang data': ['M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5'],
  'Tambah petugas': [plus, 'primary'],
  'Tambah stasiun': [plus, 'primary'],
  Ubah: ['M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z'],
  'Reset sandi': ['M7 11V7a5 5 0 0110 0v4M5 11h14a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2zM12 16v2', 'warning'],
  'Ganti kata sandi': ['M7 11V7a5 5 0 0110 0v4M5 11h14a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2zM12 16v2'],
  Cabut: ['M12 22a10 10 0 100-20 10 10 0 000 20zM4.9 4.9l14.2 14.2', 'danger'],
  Sebelumnya: ['M15 18l-6-6 6-6', 'neutral'],
  Berikutnya: ['M9 18l6-6-6-6', 'neutral'],
  Tutup: ['M18 6L6 18M6 6l12 12', 'neutral'],
  'Terapkan filter log': ['M22 3H2l8 9.5V19l4 2v-8.5z'],
  Simpan: [check],
  'Simpan kata sandi': [check],
  'Simpan petugas': [check],
  'Simpan stasiun': [check],
  'Simpan perubahan': [check],
  'Atur ulang sandi': ['M7 11V7a5 5 0 0110 0v4M5 11h14a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2zM12 16v2', 'warning'],
  'Cabut token': ['M12 22a10 10 0 100-20 10 10 0 000 20zM4.9 4.9l14.2 14.2', 'danger'],
  'Ambil alert': ['M18 8a6 6 0 00-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 004 0'],
  'Selesaikan alert': [check],
};
const ns = 'http://www.w3.org/2000/svg';

function decorate() {
  for (const node of document.querySelectorAll('button')) {
    const match = buttons[node.textContent.trim()];
    if (!match || node.querySelector('.button-icon')) continue;
    const [d, variant] = match;
    const icon = document.createElementNS(ns, 'svg');
    const attributes = { viewBox: '0 0 24 24', class: 'button-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    for (const [name, value] of Object.entries(attributes)) icon.setAttribute(name, value);
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    icon.append(path);
    node.prepend(icon);
    if (variant) node.dataset.variant = variant;
  }
}

decorate();
new MutationObserver(decorate).observe(document.body, { childList: true, subtree: true });
