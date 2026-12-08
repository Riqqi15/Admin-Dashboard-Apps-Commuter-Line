// Wipes the local demo database and refills it. Without --yes it only reports what would be deleted.
const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const { loadEnvFile } = require('node:process');
const { assertDemoTarget } = require('./demo-reset-guard.cjs');

const root = resolve(__dirname, '..');
const models = ['station', 'adminUser', 'adminSession', 'trackedUser', 'ingestInstallation', 'cameraSession', 'cameraEvent', 'alert', 'auditLog', 'dailyUsageStat'];

async function counts() {
  const { createPrisma } = require('../dist/shared/infrastructure/prisma');
  const db = createPrisma(process.env.DATABASE_URL, 30000);
  try {
    const result = {};
    for (const model of models) result[model] = await db[model].count();
    return result;
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  loadEnvFile(resolve(root, '.env'));
  loadEnvFile(resolve(root, '.env.seed.local'));
  assertDemoTarget(process.env);

  console.log('Rows in timetable_admin:');
  console.table(await counts());
  if (!process.argv.includes('--yes')) {
    console.log('Dry run. All rows above would be deleted. Run `npm run demo:reset -- --yes` to apply.');
    return;
  }

  const reset = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'reset', '--force', '--config', 'prisma.config.ts'], { cwd: root, stdio: 'inherit' });
  if (reset.status !== 0) throw new Error('prisma migrate reset failed; nothing was refilled');
  await require('./demo-data.cjs').fillDemo(process.env);
  console.log('Demo data loaded:');
  console.table(await counts());
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
