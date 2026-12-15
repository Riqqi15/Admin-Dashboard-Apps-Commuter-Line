import { errorText } from './format.js';

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function button(text, onClick, className = 'secondary-button') {
  const node = el('button', { type: 'button', textContent: text, className });
  node.addEventListener('click', onClick);
  return node;
}

export function row(...cells) {
  return el('tr', {}, ...cells.map((value, index) => {
    const cell = el(index === 0 ? 'th' : 'td', typeof value === 'number' ? { className: 'number' } : {});
    if (index === 0) cell.scope = 'row';
    cell.append(value instanceof Node ? value : String(value));
    return cell;
  }));
}

export function table(headers, rows, label) {
  // A numeric column's header follows its cells' alignment.
  const head = el('tr', {}, ...headers.map((text, index) => el('th', { scope: 'col', textContent: text, className: rows[0]?.children[index]?.className ?? '' })));
  const region = el('div', { className: 'table-scroll', tabIndex: 0 },
    el('table', { className: 'alert-table' }, el('thead', {}, head), el('tbody', {}, ...rows)));
  region.setAttribute('role', 'region');
  region.setAttribute('aria-label', label);
  return region;
}

export function field(label, control) {
  return el('label', {}, el('span', { textContent: label }), control);
}

export function input(props) {
  return el('input', { className: 'commuter-input', ...props });
}

// Hides table rows whose text (the last, actions column excluded) lacks the query.
// The pages using it load every row, so the search needs no request.
export function searchBox(label) {
  const node = input({ type: 'search', placeholder: label });
  node.setAttribute('aria-label', label);
  const filter = root => {
    const query = node.value.trim().toLowerCase();
    for (const tr of root.querySelectorAll('tbody tr')) {
      tr.hidden = ![...tr.cells].slice(0, -1).some(cell => cell.textContent.toLowerCase().includes(query));
    }
  };
  return { node, filter };
}

export function select(options, value = '') {
  const node = el('select', { className: 'commuter-input' },
    ...options.map(([optionValue, text]) => el('option', { value: optionValue, textContent: text })));
  node.value = value;
  return node;
}

// One modal for every form and confirmation. Closes only when onSubmit succeeds.
export function openDialog({ title, description, fields = [], submitLabel, onSubmit }) {
  const feedback = el('p', { className: 'feedback' });
  feedback.setAttribute('role', 'status');
  const submit = el('button', { type: 'submit', className: 'commuter-button', textContent: submitLabel });
  const form = el('form', {},
    el('p', { className: 'muted', textContent: description ?? '' }), ...fields, submit, feedback);
  const dialog = el('dialog', { className: 'commuter-card alert-detail' });
  const close = button('Tutup', () => dialog.close(), 'alert-detail-link');
  const heading = el('h2', { textContent: title });
  dialog.append(el('div', { className: 'alert-detail-header' }, heading, close), form);
  dialog.addEventListener('close', () => dialog.remove());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = 'Menyimpan…';
    try {
      await onSubmit();
      dialog.close();
    } catch (error) {
      feedback.textContent = errorText(error);
      submit.disabled = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

// Renders a titled panel into a host section and returns the body plus a loader.
export function panel(host, title, headerControls, render) {
  const body = el('div');
  const status = el('p', { className: 'muted panel-status' });
  status.setAttribute('role', 'status');
  host.replaceChildren(el('header', { className: 'alert-header panel-header' },
    el('h2', { textContent: title }), el('div', { className: 'panel-controls' }, ...headerControls)), body, status);
  let current = 0;
  async function load() {
    const id = ++current;
    status.textContent = 'Memuat…';
    try {
      const { nodes, message } = await render();
      if (id !== current) return;
      body.replaceChildren(...nodes);
      status.textContent = message;
    } catch (error) {
      if (id !== current) return;
      body.replaceChildren();
      status.textContent = errorText(error);
    }
  }
  return load;
}
