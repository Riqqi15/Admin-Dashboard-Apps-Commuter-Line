// Spreadsheet apps run a cell starting with these as a formula; a leading quote keeps it as text.
const formulaStart = /^[=+\-@\t\r]/;

function cell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (formulaStart.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

// The sep line makes Excel split on commas even where its list separator is a semicolon (Indonesian locale).
export const toCsv = rows => 'sep=,\r\n' + rows.map(values => values.map(cell).join(',') + '\r\n').join('');

export function downloadCsv(filename, rows) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
