/**
 * The idle timeout through the real Express app, with SESSION_IDLE_MINUTES=2:
 * an unattended page is signed out even though it keeps polling the server,
 * and using the page keeps the session alive.
 */
process.env.SESSION_IDLE_MINUTES = '2';
process.env.SESSION_MAX_MINUTES = '';

const request = require('supertest');
const { startTestEnv, stopTestEnv } = require('./helpers/testEnv');

const SECOND = 1000;
let app; let Session; let sessions;
let count = 0;

beforeAll(async () => {
  await startTestEnv();
  app = require('../../index');
  Session = require('../../models/Session');
  sessions = require('../../security/sessions');
  await Session.init();
}, 60000);

afterAll(stopTestEnv);

async function signIn() {
  const agent = request.agent(app);
  count += 1;
  const r1 = await agent.post('/api/auth/signup')
    .send({ name: 'Idle User', email: `idle${count}@example.com`, password: 'dhaka2026pass', role: 'buyer' });
  const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: r1.body.devCode });
  expect(r2.status).toBe(200);
  return { agent, userId: r2.body.user.id, timeout: r2.body.sessionTimeout };
}

const lastUsed = (userId, secondsAgo) =>
  Session.updateMany({ user: userId }, { $set: { lastSeenAt: new Date(Date.now() - secondsAgo * SECOND) } });
const poll = (agent) => agent.get('/api/notifications?limit=10').set('X-Background', '1');

test('the limit comes from SESSION_IDLE_MINUTES and is reported to the page', async () => {
  expect(sessions.IDLE_MS).toBe(120 * SECOND);
  expect(sessions.ABSOLUTE_MS).toBe(12 * 3600 * SECOND);
  const { timeout } = await signIn();
  expect(timeout.idleMs).toBe(120 * SECOND);
  expect(timeout.remainingMs).toBeGreaterThan(115 * SECOND);
});

test('background polling works but does not extend the session', async () => {
  const { agent, userId } = await signIn();
  await lastUsed(userId, 100);
  expect((await poll(agent)).status).toBe(200);
  const { body } = await agent.get('/api/auth/session').set('X-Background', '1');
  expect(body.sessionTimeout.remainingMs).toBeLessThanOrEqual(20 * SECOND);
});

test('using the page extends the session', async () => {
  const { agent, userId } = await signIn();
  await lastUsed(userId, 100);
  const { body } = await agent.get('/api/auth/session');
  expect(body.sessionTimeout.remainingMs).toBeGreaterThan(115 * SECOND);
});

test('after 2 idle minutes the session is revoked and the page is told why', async () => {
  const { agent, userId } = await signIn();
  await lastUsed(userId, 121);
  const r = await poll(agent);
  expect(r.status).toBe(401);
  expect(r.body).toEqual({
    code: 'SESSION_EXPIRED', reason: 'idle', message: 'You were signed out after 2 minutes of inactivity'
  });
  const session = await Session.findOne({ user: userId });
  expect(session.revokedAt).toBeTruthy();
  expect(session.revokedReason).toBe('idle-timeout');
});

test.each(['0', '-5', 'abc', '9999'])('SESSION_IDLE_MINUTES=%s falls back to 30 minutes', (value) => {
  jest.isolateModules(() => {
    process.env.SESSION_IDLE_MINUTES = value;
    expect(require('../../security/sessions').IDLE_MS).toBe(30 * 60 * SECOND);
  });
  process.env.SESSION_IDLE_MINUTES = '2';
});
