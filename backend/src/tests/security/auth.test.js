/**
 * End-to-end security tests through the real Express app: sign-up and login with
 * two-step verification, sessions (cookie, CSRF, idle timeout, hijack signal),
 * TOTP, RBAC, step-up, the audit hash chain, socket tickets and key rotation.
 */
const request = require('supertest');
const { startTestEnv, stopTestEnv, rawDoc } = require('../helpers/testEnv');

let app;
let kms;
let User;
let Session;
let AuditLog;
let totp;
let base32Decode;
let hashPassword;

const PASSWORD = 'dhaka2026pass';

beforeAll(async () => {
  ({ kms } = await startTestEnv());
  app = require('../../../index');
  User = require('../../../models/User');
  Session = require('../../../models/Session');
  AuditLog = require('../../../models/AuditLog');
  totp = require('../../../security/totp');
  ({ encoding: { base32Decode } } = require('../../../crypto'));
  ({ hashPassword } = require('../../../security/passwords'));
  require('../../../security/audit').listenForIntegrityViolations();
  await Promise.all([User.init(), Session.init(), AuditLog.init()]);
}, 60000);

afterAll(stopTestEnv);

const cookieOf = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith('kk_sid='));

async function signup(agent, { name = 'Afia Tasnim', email, password = PASSWORD, role = 'buyer', phone } = {}) {
  const r1 = await agent.post('/api/auth/signup').send({ name, email, password, role, phone });
  expect(r1.status).toBe(201);
  const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: r1.body.devCode });
  expect(r2.status).toBe(200);
  return { user: r2.body.user, csrf: r2.body.csrfToken, res: r2 };
}

async function login(agent, email, password = PASSWORD, code) {
  const r1 = await agent.post('/api/auth/login').send({ email, password });
  expect(r1.status).toBe(200);
  const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: code || r1.body.devCode });
  return { start: r1, res: r2, csrf: r2.body.csrfToken };
}

async function makeAdmin(email) {
  return User.create({ name: 'Abdullah Al Rifat', email, password: hashPassword(PASSWORD), role: 'admin', isVerified: true });
}

const totpCode = (secret, offset = 0) => totp.hotp(base32Decode(secret), totp.timeStep() + offset);

describe('Sign-up and two-step login', () => {
  test('sign-up stores encrypted identity and a PBKDF2 hash, and no session exists before the code', async () => {
    const agent = request.agent(app);
    const r1 = await agent.post('/api/auth/signup').send({ name: 'Afia Tasnim', email: 'Afia@Example.com', password: PASSWORD, role: 'seller', phone: '+8801712345678' });
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ mfaRequired: true, method: 'email', destination: 'a***@example.com' });
    expect(cookieOf(r1)).toBeUndefined();

    const raw = await User.collection.findOne({ emailIndex: { $exists: true } });
    expect(raw.name).toMatch(/^kk1\.ecg\./);
    expect(raw.email).toMatch(/^kk1\.ecg\./);
    expect(raw.profile.phone).toMatch(/^kk1\.ecg\./);
    expect(raw.password).toMatch(/^pbkdf2_sha256\$2000\$/);
    expect(JSON.stringify(raw)).not.toMatch(/Afia|example\.com|8801712345678/);

    const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: r1.body.devCode });
    expect(r2.status).toBe(200);
    expect(r2.body.user).toMatchObject({ name: 'Afia Tasnim', email: 'afia@example.com', role: 'seller', isVerified: true });
    expect(r2.body.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const cookie = cookieOf(r2);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\//);

    const token = cookie.split(';')[0].split('=')[1];
    const session = await Session.collection.findOne({});
    expect(session.tokenHash).not.toBe(token); // only the HMAC of the token is stored
    expect(session.ip).toMatch(/^kk1\.ecg\./);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('afia@example.com');
    expect(me.body.csrfToken).toBe(r2.body.csrfToken);
  });

  test('weak passwords, bad emails and duplicate accounts are rejected', async () => {
    const weak = await request(app).post('/api/auth/signup').send({ name: 'X Y', email: 'weak@example.com', password: 'password', role: 'buyer' });
    expect(weak.status).toBe(400);
    expect(weak.body.errors.password).toMatch(/letters and numbers/);
    const bad = await request(app).post('/api/auth/signup').send({ name: 'X Y', email: 'not-an-email', password: PASSWORD, role: 'buyer' });
    expect(bad.body.errors.email).toBeTruthy();
    const dup = await request(app).post('/api/auth/signup').send({ name: 'Other', email: 'AFIA@example.com ', password: PASSWORD, role: 'buyer' });
    expect(dup.status).toBe(409);
  });

  test('wrong password and unknown email get the same answer', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ email: 'afia@example.com', password: 'wrong-pass-1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrong-pass-1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  test('NoSQL operator injection in the login body is neutralised', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect(r.status).toBe(400);
  });

  test('five wrong passwords lock real and unknown accounts alike', async () => {
    const agent = request.agent(app);
    await signup(agent, { email: 'lockme@example.com' });
    for (let i = 0; i < 4; i++) {
      expect((await request(app).post('/api/auth/login').send({ email: 'lockme@example.com', password: 'bad-pass-1' })).status).toBe(401);
      expect((await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'bad-pass-1' })).status).toBe(401);
    }
    const real = await request(app).post('/api/auth/login').send({ email: 'lockme@example.com', password: 'bad-pass-1' });
    const ghost = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'bad-pass-1' });
    expect(real.status).toBe(423);
    expect(ghost.status).toBe(423);
    // Even the right password is refused while locked.
    expect((await request(app).post('/api/auth/login').send({ email: 'lockme@example.com', password: PASSWORD })).status).toBe(423);
  });

  test('codes: 5 attempts, single use', async () => {
    const agent = request.agent(app);
    await signup(agent, { email: 'codes@example.com' });
    const start = await request(app).post('/api/auth/login').send({ email: 'codes@example.com', password: PASSWORD });
    const wrongCode = start.body.devCode === '000000' ? '111111' : '000000';
    const first = await request(app).post('/api/auth/2fa/verify').send({ challengeId: start.body.challengeId, code: wrongCode });
    expect(first.status).toBe(400);
    expect(first.body).toMatchObject({ code: 'INVALID_CODE', attemptsLeft: 4 });
    const ok = await request(app).post('/api/auth/2fa/verify').send({ challengeId: start.body.challengeId, code: start.body.devCode });
    expect(ok.status).toBe(200);
    const replay = await request(app).post('/api/auth/2fa/verify').send({ challengeId: start.body.challengeId, code: start.body.devCode });
    expect(replay.status).toBe(410);

    const again = await request(app).post('/api/auth/login').send({ email: 'codes@example.com', password: PASSWORD });
    for (let i = 0; i < 4; i++) await request(app).post('/api/auth/2fa/verify').send({ challengeId: again.body.challengeId, code: wrongCode });
    const fifth = await request(app).post('/api/auth/2fa/verify').send({ challengeId: again.body.challengeId, code: wrongCode });
    expect(fifth.status).toBe(410);
    const tooLate = await request(app).post('/api/auth/2fa/verify').send({ challengeId: again.body.challengeId, code: again.body.devCode });
    expect(tooLate.status).toBe(410);
  });

  test('a suspended account is refused after the password check', async () => {
    const agent = request.agent(app);
    const { user } = await signup(agent, { email: 'suspended@example.com' });
    await User.updateOne({ _id: user.id }, { $set: { isSuspended: true } });
    const r = await request(app).post('/api/auth/login').send({ email: 'suspended@example.com', password: PASSWORD });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('ACCOUNT_SUSPENDED');
    // The existing session stops working too.
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});

describe('Sessions', () => {
  test('state-changing requests need the CSRF token', async () => {
    const agent = request.agent(app);
    const { csrf } = await signup(agent, { email: 'csrf@example.com' });
    expect((await agent.post('/api/auth/2fa/step-up/start')).body.code).toBe('CSRF_INVALID');
    expect((await agent.post('/api/auth/2fa/step-up/start').set('X-CSRF-Token', 'x'.repeat(43))).status).toBe(403);
    expect((await agent.post('/api/auth/2fa/step-up/start').set('X-CSRF-Token', csrf)).status).toBe(200);
  });

  test('logout revokes the session on the server', async () => {
    const agent = request.agent(app);
    const { res, csrf } = await signup(agent, { email: 'logout@example.com' });
    const stolenCookie = cookieOf(res).split(';')[0];
    expect((await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf)).status).toBe(200);
    // Replaying the old cookie (e.g. copied by an attacker) no longer works.
    expect((await request(app).get('/api/auth/me').set('Cookie', stolenCookie)).status).toBe(401);
  });

  test('a stolen cookie used from a different browser is rejected and the session revoked', async () => {
    const agent = request.agent(app);
    const { res } = await signup(agent, { email: 'hijack@example.com' });
    const cookie = cookieOf(res).split(';')[0];
    const stolen = await request(app).get('/api/auth/me').set('Cookie', cookie).set('User-Agent', 'EvilBrowser/1.0');
    expect(stolen.status).toBe(401);
    expect((await agent.get('/api/auth/me')).status).toBe(401); // the victim's session was ended too
    const s = await Session.findOne({ user: res.body.user.id }).select('revokedReason');
    expect(s.revokedReason).toBe('user-agent-changed');
  });

  test('30 minutes idle ends the session', async () => {
    const agent = request.agent(app);
    const { user } = await signup(agent, { email: 'idle@example.com' });
    await Session.updateMany({ user: user.id }, { $set: { lastSeenAt: new Date(Date.now() - 31 * 60 * 1000) } });
    const r = await agent.get('/api/auth/me');
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('SESSION_EXPIRED');
  });

  test('sessions list, revoke another device, change password signs out other devices', async () => {
    const laptop = request.agent(app);
    const phone = request.agent(app);
    const { csrf } = await signup(laptop, { email: 'devices@example.com' });
    await login(phone, 'devices@example.com');
    const list = await laptop.get('/api/auth/sessions');
    expect(list.body.sessions).toHaveLength(2);
    expect(list.body.sessions.filter((s) => s.current)).toHaveLength(1);

    const changed = await laptop.post('/api/auth/change-password').set('X-CSRF-Token', csrf)
      .send({ currentPassword: PASSWORD, newPassword: 'newpass2027' });
    expect(changed.status).toBe(200);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
    expect((await laptop.get('/api/auth/me')).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: 'devices@example.com', password: PASSWORD })).status).toBe(401);
  });

  test('socket tickets are single use', async () => {
    const sessions = require('../../../security/sessions');
    const agent = request.agent(app);
    await signup(agent, { email: 'socket@example.com' });
    const { body } = await agent.get('/api/auth/socket-ticket');
    expect(body.expiresIn).toBe(60);
    expect(await sessions.redeemSocketTicket(body.ticket)).toMatchObject({ userId: expect.any(String) });
    expect(await sessions.redeemSocketTicket(body.ticket)).toBeNull();
  });
});

describe('Authenticator app (TOTP)', () => {
  test('enrol, sign in with TOTP, no replay, backup code works once', async () => {
    const agent = request.agent(app);
    const { csrf } = await signup(agent, { email: 'totp@example.com' });
    const setup = await agent.post('/api/auth/2fa/totp/setup').set('X-CSRF-Token', csrf).send({ password: PASSWORD });
    expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\/KAAJ%20KAAM/);
    const raw = await User.collection.findOne({ _id: new (require('mongoose').Types.ObjectId)((await agent.get('/api/auth/me')).body.user.id) });
    expect(raw.twoFactor.pendingTotpSecret).toMatch(/^kk1\.ecg\./); // the shared secret is encrypted at rest

    const enabled = await agent.post('/api/auth/2fa/totp/enable').set('X-CSRF-Token', csrf).send({ code: totpCode(setup.body.secret) });
    expect(enabled.status).toBe(200);
    expect(enabled.body.backupCodes).toHaveLength(10);

    const other = request.agent(app);
    const start = await other.post('/api/auth/login').send({ email: 'totp@example.com', password: PASSWORD });
    expect(start.body.method).toBe('totp');
    expect(start.body.devCode).toBeUndefined();
    // The code already used to enable TOTP can't be replayed.
    const replay = await other.post('/api/auth/2fa/verify').send({ challengeId: start.body.challengeId, code: totpCode(setup.body.secret) });
    expect(replay.status).toBe(400);
    const ok = await other.post('/api/auth/2fa/verify').send({ challengeId: start.body.challengeId, code: totpCode(setup.body.secret, 1) });
    expect(ok.status).toBe(200);

    const backup = enabled.body.backupCodes[0];
    const s2 = await request(app).post('/api/auth/login').send({ email: 'totp@example.com', password: PASSWORD });
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: s2.body.challengeId, code: backup })).status).toBe(200);
    const s3 = await request(app).post('/api/auth/login').send({ email: 'totp@example.com', password: PASSWORD });
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: s3.body.challengeId, code: backup })).status).toBe(400);
  });
});

describe('RBAC, step-up and the admin console', () => {
  let admin;
  let adminCsrf;
  let targetId;

  beforeAll(async () => {
    await makeAdmin('admin@example.com');
    admin = request.agent(app);
    ({ csrf: adminCsrf } = await login(admin, 'admin@example.com'));
    const buyer = request.agent(app);
    ({ user: { id: targetId } } = await signup(buyer, { email: 'target@example.com', name: 'Mobushir Ahmed' }));
  });

  test('a buyer is refused, an admin is allowed', async () => {
    const buyer = request.agent(app);
    await signup(buyer, { email: 'buyer-rbac@example.com' });
    const denied = await buyer.get('/api/admin/stats');
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('FORBIDDEN');
    const ok = await admin.get('/api/admin/stats');
    expect(ok.status).toBe(200);
    expect(ok.body.users.admins).toBe(1);
    expect(ok.body.keys.active).toBe(5);
  });

  test('admin user search works on encrypted names (blind index) and exact email', async () => {
    const byName = await admin.get('/api/admin/users').query({ q: 'mobushir' });
    expect(byName.body.users.map((u) => u.email)).toContain('target@example.com');
    const byEmail = await admin.get('/api/admin/users').query({ q: 'TARGET@example.com' });
    expect(byEmail.body.users).toHaveLength(1);
  });

  test('suspending a user ends their sessions and stores the reason encrypted', async () => {
    const r = await admin.post(`/api/admin/users/${targetId}/suspend`).set('X-CSRF-Token', adminCsrf).send({ reason: 'Spam reports' });
    expect(r.status).toBe(200);
    const raw = await rawDoc('users', new (require('mongoose').Types.ObjectId)(targetId));
    expect(raw.suspensionReason).toMatch(/^kk1\.rsa\./);
    expect(await Session.countDocuments({ user: targetId, revokedAt: null })).toBe(0);
  });

  test('the inspector needs a fresh second factor, then shows ciphertext next to plain text', async () => {
    const denied = await admin.get(`/api/admin/inspector/users/${targetId}`);
    expect(denied.body.code).toBe('STEP_UP_REQUIRED');
    const start = await admin.post('/api/auth/2fa/step-up/start').set('X-CSRF-Token', adminCsrf);
    expect(start.body.method).toBe('email');
    const up = await admin.post('/api/auth/2fa/step-up').set('X-CSRF-Token', adminCsrf).send({ code: start.body.devCode });
    expect(up.status).toBe(200);
    const r = await admin.get(`/api/admin/inspector/users/${targetId}`);
    expect(r.status).toBe(200);
    const name = r.body.fields.find((f) => f.path === 'name');
    expect(name).toMatchObject({ alg: 'ecg', kid: 'ecc-pii-1', integrity: 'ok', plaintext: 'Mobushir Ahmed' });
    expect(name.stored).toMatch(/^kk1\.ecg\.ecc-pii-1\./);
    expect(r.body.indexes.emailIndex).toBeTruthy();
  });

  test('key rotation requires an authenticator app', async () => {
    const r = await admin.post('/api/admin/keys/rotate').set('X-CSRF-Token', adminCsrf).send({ purpose: 'pii' });
    expect(r.body.code).toBe('TOTP_REQUIRED');
  });

  test('the audit log is a valid hash chain, and editing an entry breaks it', async () => {
    const ok = await admin.get('/api/admin/audit');
    expect(ok.body.chain.valid).toBe(true);
    expect(ok.body.chain.checked).toBeGreaterThan(10);
    const actions = ok.body.entries.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['admin.inspect', 'admin.user_suspend', 'auth.step_up']));

    const victim = await AuditLog.collection.findOne({ action: 'admin.user_suspend' });
    await AuditLog.collection.updateOne({ _id: victim._id }, { $set: { outcome: 'failure' } });
    const { verifyChain } = require('../../../security/audit');
    const broken = await verifyChain();
    expect(broken).toMatchObject({ valid: false, brokenAt: victim.seq, reason: 'entry was modified' });
    await AuditLog.collection.updateOne({ _id: victim._id }, { $set: { outcome: 'success' } });
    expect((await verifyChain()).valid).toBe(true);
  });

  test('tampered ciphertext raises an integrity alert', async () => {
    const victim = await User.collection.findOne({ _id: new (require('mongoose').Types.ObjectId)(targetId) });
    const parts = victim.name.split('.');
    parts[3] = parts[3].slice(0, 10) + (parts[3][10] === 'A' ? 'B' : 'A') + parts[3].slice(11);
    await User.collection.updateOne({ _id: victim._id }, { $set: { name: parts.join('.') } });
    const loaded = await User.findById(targetId);
    expect(loaded.name).toMatch(/failed its integrity check/);
    await new Promise((r) => setTimeout(r, 200));
    const alerts = await admin.get('/api/admin/integrity-alerts');
    expect(alerts.body.alerts[0]).toMatchObject({ collection: 'users', docId: targetId, path: 'name' });
    await User.collection.updateOne({ _id: victim._id }, { $set: { name: victim.name } });
  });

  test('key rotation with TOTP + step-up re-encrypts everything and destroys the old key', async () => {
    const setup = await admin.post('/api/auth/2fa/totp/setup').set('X-CSRF-Token', adminCsrf).send({ password: PASSWORD });
    await admin.post('/api/auth/2fa/totp/enable').set('X-CSRF-Token', adminCsrf).send({ code: totpCode(setup.body.secret) });
    const up = await admin.post('/api/auth/2fa/step-up').set('X-CSRF-Token', adminCsrf).send({ code: totpCode(setup.body.secret, 1) });
    expect(up.status).toBe(200);

    const r = await admin.post('/api/admin/keys/rotate').set('X-CSRF-Token', adminCsrf).send({ purpose: 'pii' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ created: { kid: 'ecc-pii-2' }, retired: 'ecc-pii-1' });
    await require('../../../kms/rotation').wait();
    const status = (await admin.get('/api/admin/keys/rotation-status')).body;
    expect(status).toMatchObject({ running: false, errorCount: 0, remaining: 0, destroyed: 'ecc-pii-1' });

    const raw = await User.collection.findOne({ _id: new (require('mongoose').Types.ObjectId)(targetId) });
    expect(raw.name).toMatch(/^kk1\.ecg\.ecc-pii-2\./);
    expect(raw.twoFactor?.totpSecret === undefined || /ecc-pii-2/.test(raw.twoFactor.totpSecret)).toBe(true);
    const adminRaw = await User.collection.findOne({ role: 'admin' });
    expect(adminRaw.twoFactor.totpSecret).toMatch(/^kk1\.ecg\.ecc-pii-2\./);
    expect(kms.listKeys().find((k) => k.kid === 'ecc-pii-1').status).toBe('destroyed');

    // Everyone can still sign in (emails decrypt under the new key).
    const again = request.agent(app);
    const { res } = await login(again, 'afia@example.com');
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Afia Tasnim');
  });
});

describe('Public key directory', () => {
  test('lists public keys and fingerprints, never secrets', async () => {
    const r = await request(app).get('/api/keys/public');
    expect(r.status).toBe(200);
    expect(r.body.keys.find((k) => k.purpose === 'content').publicKey).toMatch(/^rsa:/);
    expect(JSON.stringify(r.body)).not.toMatch(/wrappedSecret|"secret"/);
  });

  test('security headers are set', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
});
