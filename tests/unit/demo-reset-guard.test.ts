import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { assertDemoTarget } = createRequire(__filename)('../../scripts/demo-reset-guard.cjs') as {
  assertDemoTarget: (env: Record<string, string | undefined>) => void;
};
const env = (url?: string, mode = 'development') => ({ NODE_ENV: mode, DATABASE_URL: url });
const demo = 'postgresql://user:secret@127.0.0.1:5434/timetable_admin';

describe('demo:reset target guard', () => {
  it('accepts only the local demo database in development', () => {
    expect(() => assertDemoTarget(env(demo))).not.toThrow();
  });

  it.each([
    ['production', env(demo, 'production')],
    ['test mode', env(demo, 'test')],
    ['no URL', env(undefined)],
    ['remote host', env('postgresql://u:p@db.example.com:5434/timetable_admin')],
    ['localhost alias', env('postgresql://u:p@localhost:5434/timetable_admin')],
    ['other port', env('postgresql://u:p@127.0.0.1:5432/timetable_admin')],
    ['test database', env('postgresql://u:p@127.0.0.1:5434/timetable_admin_test')],
    ['other database', env('postgresql://u:p@127.0.0.1:5434/postgres')],
  ])('refuses %s', (_name, input) => {
    expect(() => assertDemoTarget(input)).toThrow(/demo:reset/);
  });
});
