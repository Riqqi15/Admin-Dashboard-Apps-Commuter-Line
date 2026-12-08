import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { adminFixture } from '../helpers/admin-api';
import { ingestEvent, ingestSession, mobileEvent, mobileSession, registerInstallation, sessionPayload } from '../helpers/camera-api';
import { expectError } from '../helpers/expect-error';

let f: Awaited<ReturnType<typeof adminFixture>>;
beforeAll(async () => { f = await adminFixture(); });
afterAll(async () => { if (f) await f.cleanup(); });

const mobilePayload = (overrides: Record<string, unknown> = {}) => sessionPayload(f, { source: 'MOBILE', ...overrides });

describe('Mobile installations', () => {
  it('registers an installation and stores only the token hash', async () => {
    const installation = await registerInstallation(f);
    expect(installation.token).toMatch(/^[0-9a-f]{64}$/);
    const row = await f.db.ingestInstallation.findUniqueOrThrow({ where: { id: installation.id } });
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).not.toBe(installation.token);
    expect(JSON.stringify(row)).not.toContain(installation.token);
    expectError(await request(f.app).post('/api/v1/installations').send({ stationId: f.stationA.id }), 400, 'VALIDATION_ERROR');
  });

  it('lets an installation open a session, fail the camera and raise an alert for its station', async () => {
    const installation = await registerInstallation(f);
    const input = mobilePayload();
    const created = await mobileSession(f, installation.token, input);
    expect(created.status).toBe(201);
    expect((await mobileSession(f, installation.token, input)).status).toBe(200);
    expect(await f.db.cameraSession.findUniqueOrThrow({ where: { id: created.body.data.id } })).toMatchObject({ source: 'MOBILE', installationId: installation.id });
    const failed = await mobileEvent(f, installation.token, input.externalSessionId);
    expect(failed.status).toBe(201);
    expect(failed.body.data.alertId).toEqual(expect.any(String));
    expect(await f.db.alert.findUniqueOrThrow({ where: { id: failed.body.data.alertId } })).toMatchObject({ stationId: f.stationA.id, status: 'NEW' });
  });

  it('gives an installation the active stations and nothing without a credential', async () => {
    const installation = await registerInstallation(f);
    const result = await request(f.app).get('/api/v1/ingest/stations').set('Authorization', 'Bearer ' + installation.token);
    expect(result.status).toBe(200);
    expect(result.body.data.items).toContainEqual({ id: f.stationA.id, code: f.stationA.code, name: f.stationA.name });
    expectError(await request(f.app).get('/api/v1/ingest/stations').set('Authorization', 'Bearer ' + 'c'.repeat(64)), 401, 'INVALID_INSTALLATION_TOKEN');
    expectError(await request(f.app).get('/api/v1/ingest/stations'), 401, 'INVALID_INGEST_KEY');
  });

  it('rejects missing, malformed, unknown and mismatched credentials', async () => {
    const installation = await registerInstallation(f);
    const input = mobilePayload();
    const post = (authorization: string) => request(f.app).post('/api/v1/ingest/sessions').set('Authorization', authorization).send(input);
    for (const header of ['Bearer', 'Bearer not-a-token', 'Basic abc', 'Bearer ' + 'a'.repeat(64), 'Bearer ' + installation.token.toUpperCase()]) {
      expectError(await post(header), 401, 'INVALID_INSTALLATION_TOKEN');
    }
    // A bearer header never falls back to the simulator key.
    const both = await request(f.app).post('/api/v1/ingest/sessions').set('X-Ingest-Key', f.config.SIMULATOR_INGEST_KEY!).set('Authorization', 'Bearer ' + 'b'.repeat(64)).send(input);
    expectError(both, 401, 'INVALID_INSTALLATION_TOKEN');
    expectError(await mobileSession(f, installation.token, { ...input, source: 'SIMULATOR' }), 403, 'INGEST_SOURCE_MISMATCH');
    expectError(await ingestSession(f, input), 403, 'INGEST_SOURCE_MISMATCH');
  });

  it('keeps one installation away from another installation or the simulator', async () => {
    const owner = await registerInstallation(f);
    const other = await registerInstallation(f);
    const input = mobilePayload();
    expect((await mobileSession(f, owner.token, input)).status).toBe(201);
    expectError(await mobileEvent(f, other.token, input.externalSessionId), 403, 'INGEST_SOURCE_MISMATCH');
    expectError(await mobileSession(f, other.token, input), 403, 'INGEST_SOURCE_MISMATCH');
    expectError(await ingestEvent(f, input.externalSessionId), 403, 'INGEST_SOURCE_MISMATCH');
    const simulated = sessionPayload(f);
    expect((await ingestSession(f, simulated)).status).toBe(201);
    expectError(await mobileEvent(f, owner.token, simulated.externalSessionId), 403, 'INGEST_SOURCE_MISMATCH');
  });

  it('works in production while the shared simulator key stays closed', async () => {
    const { SIMULATOR_INGEST_KEY: _key, ...config } = f.config;
    const production = createApp({ ...config, NODE_ENV: 'production', CORS_ORIGIN: 'https://admin.example.test' }, undefined, undefined, f.db);
    const installation = await registerInstallation(f, production);
    const input = mobilePayload();
    const created = await request(production).post('/api/v1/ingest/sessions').set('Authorization', 'Bearer ' + installation.token).send(input);
    expect(created.status).toBe(201);
    expectError(await request(production).post('/api/v1/ingest/sessions').set('X-Ingest-Key', 'anything').send(input), 501, 'INGEST_NOT_CONFIGURED');
  });

  it('lets only a Super Admin list and revoke installations, and revoked tokens stop working', async () => {
    const installation = await registerInstallation(f);
    const input = mobilePayload();
    expect((await mobileSession(f, installation.token, input)).status).toBe(201);
    const admin = await f.login();
    const staff = await f.login(f.securityA.username);
    const revoke = (login: { cookie: string; csrf: string }, id: string) => request(f.app).post('/api/v1/installations/' + id + '/revoke').set('Cookie', login.cookie).set('X-CSRF-Token', login.csrf).send({});

    expectError(await request(f.app).get('/api/v1/installations'), 401, 'UNAUTHENTICATED');
    expectError(await request(f.app).get('/api/v1/installations').set('Cookie', staff.cookie), 403, 'FORBIDDEN');
    expectError(await revoke(staff, installation.id), 403, 'FORBIDDEN');
    expectError(await request(f.app).post('/api/v1/installations/' + installation.id + '/revoke').set('Cookie', admin.cookie).send({}), 403, 'CSRF_INVALID');
    expectError(await revoke(admin, randomUUID()), 404, 'NOT_FOUND');

    const listed = await request(f.app).get('/api/v1/installations?pageSize=100').set('Cookie', admin.cookie);
    expect(listed.status).toBe(200);
    const mine = listed.body.data.items.find((item: { id: string }) => item.id === installation.id);
    expect(mine).toEqual({ id: installation.id, createdAt: expect.any(String), revokedAt: null, sessionCount: 1 });
    expect(JSON.stringify(listed.body)).not.toContain(installation.token);

    expect((await revoke(admin, installation.id)).status).toBe(200);
    expect((await revoke(admin, installation.id)).status).toBe(200);
    expectError(await mobileEvent(f, installation.token, input.externalSessionId), 401, 'INVALID_INSTALLATION_TOKEN');
    expectError(await mobileSession(f, installation.token, mobilePayload()), 401, 'INVALID_INSTALLATION_TOKEN');
    const audit = await f.db.auditLog.findMany({ where: { action: 'INSTALLATION_REVOKED', entityId: installation.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorAdminUserId: f.admin.id, entityType: 'ingest_installation', stationId: null, details: null });
    expect(JSON.stringify(audit)).not.toContain(installation.token);
  });

  it('rate-limits registration per IP and ingest per installation', async () => {
    const app = createApp(f.config, undefined, undefined, f.db);
    for (let i = 0; i < 20; i++) await registerInstallation(f, app);
    expectError(await request(app).post('/api/v1/installations'), 429, 'RATE_LIMITED');

    const installation = await registerInstallation(f);
    const limited = createApp(f.config, undefined, undefined, f.db);
    const post = (token: string) => request(limited).post('/api/v1/ingest/sessions').set('Authorization', 'Bearer ' + token).send({});
    for (let i = 0; i < 60; i++) expect((await post(installation.token)).status).toBe(400);
    expectError(await post(installation.token), 429, 'RATE_LIMITED');
    // Another installation has its own budget.
    const second = await registerInstallation(f);
    expect((await post(second.token)).status).toBe(400);
  });
});
