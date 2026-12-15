import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain browser module without type declarations
import { toCsv } from '../../web/shared/csv.js';

describe('CSV export', () => {
  it('quotes every cell and keeps commas, quotes and line breaks inside it', () => {
    expect(toCsv([['Tanggal', 'Catatan'], ['2026-12-15', 'a, "b"\nc']])).toBe('sep=,\r\n"Tanggal","Catatan"\r\n"2026-12-15","a, ""b""\nc"\r\n');
  });

  it('stops spreadsheet apps from running a cell as a formula', () => {
    expect(toCsv([['=1+1', '+62', '-x', '@a', 'ok', 0, null]])).toBe(`sep=,\r\n"'=1+1","'+62","'-x","'@a","ok","0",""\r\n`);
  });
});
