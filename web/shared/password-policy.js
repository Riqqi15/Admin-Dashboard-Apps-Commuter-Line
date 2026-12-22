export const PASSWORD_HINT = 'Minimal 12 karakter, wajib huruf besar, huruf kecil, angka, dan simbol.';

export const PASSWORD_RULES = [
  { key: 'length', label: 'Minimal 12 karakter', test: value => value.length >= 12 && value.length <= 128 },
  { key: 'upper', label: 'Huruf besar (A–Z)', test: value => /[A-Z]/.test(value) },
  { key: 'lower', label: 'Huruf kecil (a–z)', test: value => /[a-z]/.test(value) },
  { key: 'digit', label: 'Angka (0–9)', test: value => /[0-9]/.test(value) },
  { key: 'symbol', label: 'Simbol (!@#$…)', test: value => /[^A-Za-z0-9\s]/.test(value) },
];

export function evaluatePassword(value) {
  const text = typeof value === 'string' ? value : '';
  return PASSWORD_RULES.map(rule => ({ key: rule.key, label: rule.label, ok: rule.test(text) }));
}

export function isStrongPassword(value) {
  return evaluatePassword(value).every(rule => rule.ok);
}

export function formatCooldown(seconds) {
  const total = Math.max(1, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins} menit ${String(secs).padStart(2, '0')} detik` : `${secs} detik`;
}

export function createPasswordChecklist(input) {
  const list = document.createElement('ul');
  list.className = 'password-rules';
  list.setAttribute('aria-live', 'polite');
  const items = new Map();
  for (const rule of PASSWORD_RULES) {
    const li = document.createElement('li');
    li.dataset.met = 'false';
    li.textContent = rule.label;
    list.append(li);
    items.set(rule.key, li);
  }
  const update = () => {
    input.setCustomValidity('');
    for (const result of evaluatePassword(input.value)) {
      const li = items.get(result.key);
      if (li) li.dataset.met = String(result.ok);
    }
  };
  input.addEventListener('input', update);
  update();
  return { node: list, update };
}
