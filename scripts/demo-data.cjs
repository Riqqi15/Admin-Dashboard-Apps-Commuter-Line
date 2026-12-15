// Fills an empty demo database with 14 days of activity. Passengers are fictional.
// Follows the retention policy: camera sessions only for the last 7 days, older days keep statistics and closed alerts.
const { randomBytes, randomUUID } = require('node:crypto');
const { createPrisma } = require('../dist/shared/infrastructure/prisma');
const { seedDemo } = require('../dist/shared/infrastructure/seed');
const { encryptPii } = require('../dist/shared/infrastructure/aes-pii-cipher');
const { hashPassword } = require('../dist/shared/infrastructure/argon2-password-hasher');
const { hmacTokenService } = require('../dist/shared/infrastructure/hmac-token-service');

const DAY = 86400000;
const MINUTE = 60000;
const HISTORY_DAYS = 14;
const SESSION_DAYS = 7;

// [code, name, username suffix, typical sessions per day]. Manggarai and Tanah Abang come from seedDemo.
const stations = [
  ['MRI', 'Manggarai', null, 9], ['THB', 'Tanah Abang', null, 8], ['SUD', 'Sudirman', 'sudirman', 7],
  ['JAKK', 'Jakarta Kota', 'jakartakota', 6], ['BOO', 'Bogor', 'bogor', 6], ['DP', 'Depok', 'depok', 4],
  ['BKS', 'Bekasi', 'bekasi', 5], ['TNG', 'Tangerang', 'tangerang', 3], ['DU', 'Duri', 'duri', 3], ['JNG', 'Jatinegara', 'jatinegara', 3],
];
const passengers = [
  'Adi Nugroho', 'Bella Safitri', 'Cahyo Pratama', 'Dewi Lestari', 'Eko Saputra', 'Fitri Handayani', 'Galih Ramadhan', 'Hana Permata',
  'Indra Wijaya', 'Joko Susilo', 'Kartika Sari', 'Lukman Hakim', 'Maya Anggraini', 'Nanda Putri', 'Oki Setiawan', 'Putu Ayu',
  'Rizky Maulana', 'Sinta Maharani', 'Teguh Prasetyo', 'Umi Kalsum', 'Vino Bastian', 'Wulan Dari', 'Yoga Pangestu', 'Zahra Amelia',
];
const notes = [
  'Penumpang dibantu menuju peron, kamera ponsel kembali normal.',
  'Petugas mendampingi penumpang sampai naik kereta.',
  'Izin kamera belum aktif. Sudah dijelaskan cara mengaktifkannya.',
  'Penumpang sudah berangkat sebelum petugas tiba.',
  'Aplikasi ditutup lalu dibuka ulang, Camera Assist berjalan lagi.',
];

// Fixed seed: every run produces the same distribution.
let state = 20261208;
const random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = list => list[int(0, list.length - 1)];
// Statistics days follow WIB (UTC+7), as on the server.
const WIB = 7 * 60 * MINUTE;
const dayStart = date => new Date(Math.floor((date.getTime() + WIB) / DAY) * DAY);

async function fill(db, env, now) {
  const seeded = await seedDemo(db, env);
  const admin = seeded.superAdmin;
  const audits = [];
  const audit = (action, entityType, entityId, stationId, actorAdminUserId, createdAt) => audits.push({
    action, entityType, entityId, stationId, actorAdminUserId, createdAt, expiresAt: new Date(createdAt.getTime() + 30 * DAY),
  });
  const opened = new Date(now.getTime() - HISTORY_DAYS * DAY);

  const sites = [];
  for (const [code, name, suffix, volume] of stations) {
    const station = await db.station.upsert({ where: { code }, update: { name }, create: { code, name } });
    let staffId = code === 'MRI' ? seeded.securityA.id : code === 'THB' ? seeded.securityB.id : undefined;
    if (!staffId) {
      // The password is random and discarded; set one from the Petugas screen when the account is needed.
      const account = await db.adminUser.create({ data: { username: 'security.' + suffix, role: 'STATION_SECURITY', stationId: station.id, passwordHash: await hashPassword(randomBytes(24).toString('hex')), mustChangePassword: false } });
      staffId = account.id;
    }
    audit('STATION_CREATED', 'station', station.id, station.id, admin.id, opened);
    audit('STAFF_CREATED', 'admin_user', staffId, station.id, admin.id, new Date(opened.getTime() + 5 * MINUTE));
    sites.push({ id: station.id, code, staffId, volume });
  }

  const tokens = hmacTokenService(env.SESSION_PEPPER);
  const installations = [];
  for (const revokedAt of [null, null, new Date(now.getTime() - 2 * DAY)]) {
    const row = await db.ingestInstallation.create({ data: { tokenHash: tokens.hash('installation', tokens.generate()), createdAt: new Date(now.getTime() - int(8, 12) * DAY), revokedAt } });
    installations.push(row);
    if (revokedAt) audit('INSTALLATION_REVOKED', 'ingest_installation', row.id, null, admin.id, revokedAt);
  }
  const active = installations.filter(item => !item.revokedAt);

  const users = [];
  for (const [index, name] of passengers.entries()) {
    const id = randomUUID();
    const phone = '0800000' + String(1000 + index);
    await db.trackedUser.create({ data: {
      id, externalUserId: 'demo-passenger-' + (index + 1),
      displayNameCiphertext: encryptPii(name, env.PII_ENCRYPTION_KEY, `user:${id}:name`),
      phoneCiphertext: encryptPii(phone, env.PII_ENCRYPTION_KEY, `user:${id}:phone`),
      firstSeenAt: opened, lastSeenAt: now, expiresAt: new Date(now.getTime() + 7 * DAY),
    } });
    users.push({ id, name, phone });
  }

  const today = dayStart(now);
  const stats = new Map();
  const stat = (stationId, date) => {
    const statDate = dayStart(date);
    const key = stationId + statDate.toISOString();
    if (!stats.has(key)) stats.set(key, { stationId, statDate, sessionCount: 0, users: new Set(), failedSessionCount: 0, alertCount: 0, resolvedAlertCount: 0, responses: [] });
    return stats.get(key);
  };

  for (let age = HISTORY_DAYS - 1; age >= 0; age--) {
    const calendarDay = new Date(today.getTime() - age * DAY);
    const start = new Date(calendarDay.getTime() - WIB);
    // Today only up to the current time.
    const span = age === 0 ? Math.max(now.getTime() - start.getTime() - MINUTE, MINUTE) : DAY - 60 * MINUTE;
    for (const site of sites) {
      const weekend = [0, 6].includes(calendarDay.getUTCDay());
      const count = Math.max(1, Math.round(site.volume * (weekend ? 0.6 : 1)) + int(-2, 2));
      for (let index = 0; index < count; index++) {
        const startedAt = new Date(start.getTime() + Math.floor(random() * span));
        const user = pick(users);
        // The busiest stations always have an unclaimed alert today, so the demo can start from it.
        const waiting = age === 0 && index === 0 && ['MRI', 'THB', 'SUD'].includes(site.code);
        const failed = random() < 0.14 || waiting;
        const failureType = random() < 0.4 ? 'CAMERA_INIT_FAILED' : 'ANALYSIS_FAILED';
        const errorCode = failureType === 'CAMERA_INIT_FAILED' ? 'CAMERA_PERMISSION_DENIED' : 'ANALYSIS_TIMEOUT';
        const day = stat(site.id, startedAt);
        day.sessionCount++;
        day.users.add(user.id);

        let sessionId = null;
        if (age < SESSION_DAYS) {
          const stillOpen = !failed && age === 0 && now - startedAt < 10 * MINUTE;
          const endedAt = stillOpen || failed ? null : new Date(Math.min(startedAt.getTime() + int(2, 12) * MINUTE, now.getTime()));
          const expiresAt = new Date(startedAt.getTime() + 7 * DAY);
          const mobile = random() < 0.7 && active.length > 0;
          const session = await db.cameraSession.create({ data: {
            externalSessionId: randomUUID(), payloadFingerprint: randomBytes(32).toString('hex'), trackedUserId: user.id, stationId: site.id,
            source: mobile ? 'MOBILE' : 'SIMULATOR', installationId: mobile ? pick(active).id : null,
            status: failed ? 'FAILED' : stillOpen ? 'ACTIVE' : 'COMPLETED',
            consecutiveFailures: failed && failureType === 'ANALYSIS_FAILED' ? 3 : 0, startedAt, endedAt, createdAt: startedAt, expiresAt,
          } });
          sessionId = session.id;
          const events = [['SESSION_STARTED', 0]];
          if (failed) events.push(...(failureType === 'CAMERA_INIT_FAILED' ? [[failureType, 1]] : [[failureType, 1], [failureType, 2], [failureType, 3]]));
          else if (endedAt) events.push(['SESSION_ENDED', 3]);
          await db.cameraEvent.createMany({ data: events.map(([type, offset]) => {
            const occurredAt = new Date(Math.min(startedAt.getTime() + offset * 20000, now.getTime()));
            return { eventId: randomUUID(), payloadFingerprint: randomBytes(32).toString('hex'), cameraSessionId: session.id, type, errorCode: type === failureType ? errorCode : null, occurredAt, receivedAt: occurredAt, expiresAt };
          }) });
        }
        if (!failed) continue;

        day.failedSessionCount++;
        day.alertCount++;
        const alertId = randomUUID();
        const createdAt = new Date(Math.min(startedAt.getTime() + MINUTE, now.getTime()));
        const roll = random();
        const status = waiting ? 'NEW' : age >= 2 ? 'RESOLVED' : age === 1 ? (roll < 0.8 ? 'RESOLVED' : 'ACKNOWLEDGED') : (roll < 0.45 ? 'NEW' : roll < 0.7 ? 'ACKNOWLEDGED' : 'RESOLVED');
        const acknowledgedAt = status === 'NEW' ? null : new Date(Math.min(createdAt.getTime() + int(1, 9) * MINUTE, now.getTime()));
        const resolvedAt = status === 'RESOLVED' ? new Date(Math.min(acknowledgedAt.getTime() + int(3, 25) * MINUTE, now.getTime())) : null;
        const keepPii = age < SESSION_DAYS;
        await db.alert.create({ data: {
          id: alertId, cameraSessionId: sessionId, sourceSessionId: sessionId ?? randomUUID(), stationId: site.id,
          trackedUserId: keepPii ? user.id : null,
          userNameCiphertext: keepPii ? encryptPii(user.name, env.PII_ENCRYPTION_KEY, `alert:${alertId}:name`) : null,
          userPhoneCiphertext: keepPii ? encryptPii(user.phone, env.PII_ENCRYPTION_KEY, `alert:${alertId}:phone`) : null,
          failureType, errorCode, status, assignedToId: acknowledgedAt ? site.staffId : null,
          resolutionNote: resolvedAt ? pick(notes) : null, createdAt, acknowledgedAt, resolvedAt,
          piiPurgedAt: keepPii ? null : new Date(createdAt.getTime() + 7 * DAY),
          expiresAt: new Date(createdAt.getTime() + 30 * DAY),
        } });
        audit('ALERT_CREATED', 'alert', alertId, site.id, null, createdAt);
        if (acknowledgedAt) {
          audit('ALERT_ACKNOWLEDGED', 'alert', alertId, site.id, site.staffId, acknowledgedAt);
          stat(site.id, acknowledgedAt).responses.push((acknowledgedAt - createdAt) / 1000);
        }
        if (resolvedAt) {
          audit('ALERT_RESOLVED', 'alert', alertId, site.id, site.staffId, resolvedAt);
          stat(site.id, resolvedAt).resolvedAlertCount++;
        }
      }
    }
  }

  await db.dailyUsageStat.createMany({ data: [...stats.values()].map(({ users: seen, responses, ...row }) => ({
    ...row, uniqueUserCount: seen.size,
    averageResponseSeconds: responses.length ? Math.round(responses.reduce((sum, value) => sum + value, 0) / responses.length) : null,
  })) });
  await db.auditLog.createMany({ data: audits });
}

exports.fillDemo = async (env, now = new Date()) => {
  const db = createPrisma(env.DATABASE_URL, 30000);
  try {
    await fill(db, env, now);
  } finally {
    await db.$disconnect();
  }
};
