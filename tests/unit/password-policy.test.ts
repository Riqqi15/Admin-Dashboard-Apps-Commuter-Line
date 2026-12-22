import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain browser module without type declarations
import { evaluatePassword, formatCooldown, isStrongPassword } from '../../web/shared/password-policy.js';

describe('password policy helpers', () => {
  it('accepts strong passphrases and rejects passwords missing any requirement', () => {
    expect(isStrongPassword('StasiunGaruda26!')).toBe(true);
    expect(isStrongPassword('Kereta Pagi 2026#')).toBe(true);
    expect(isStrongPassword('Short1!aaaa')).toBe(false);
    expect(isStrongPassword('alllowercase123!')).toBe(false);
    expect(isStrongPassword('ALLUPPERCASE123!')).toBe(false);
    expect(isStrongPassword('NoDigitsHere!!aa')).toBe(false);
    expect(isStrongPassword('NoSymbolsHere123')).toBe(false);
    expect(isStrongPassword('Space Only 12345')).toBe(false);
    expect(isStrongPassword('A1!a' + 'x'.repeat(125))).toBe(false);
  });

  it('reports individual rule statuses', () => {
    const result = Object.fromEntries(evaluatePassword('kereta123').map((rule: { key: string; ok: boolean }) => [rule.key, rule.ok]));
    expect(result).toEqual({ length: false, upper: false, lower: true, digit: true, symbol: false });
  });

  it('formats rate limit cooldown durations in Indonesian', () => {
    expect(formatCooldown(45)).toBe('45 detik');
    expect(formatCooldown(60)).toBe('1 menit 00 detik');
    expect(formatCooldown(125)).toBe('2 menit 05 detik');
    expect(formatCooldown(0)).toBe('1 detik');
  });
});
