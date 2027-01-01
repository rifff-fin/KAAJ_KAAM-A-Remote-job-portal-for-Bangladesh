/**
 * Money flows (deposit, withdrawal) through the real Express app: one-time codes are
 * stored only as HMACs, payout details are encrypted at rest, wrong codes are limited
 * to 5, a code works once, and the wallet can't be drained by parallel requests.
 */
const request = require('supertest');
const { startTestEnv, stopTestEnv, rawDoc } = require('../helpers/testEnv');

let app;
let User;

const PASSWORD = 'dhaka2026pass';

beforeAll(async () => {
  await startTestEnv();
  app = require('../../../index');
  User = require('../../../models/User');
  await User.init();
}, 60000);

afterAll(stopTestEnv);

let counter = 0;
async function signedInUser() {
  const agent = request.agent(app);
  const email = `money${++counter}@example.com`;
  const r1 = await agent.post('/api/auth/signup').send({ name: 'Mobushir Ahmed', email, password: PASSWORD, role: 'seller' });
  expect(r1.status).toBe(201);
  const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: r1.body.devCode });
  expect(r2.status).toBe(200);
  const csrf = r2.body.csrfToken;
  const post = (url, body) => agent.post(url).set('X-CSRF-Token', csrf).send(body);
  return { agent, post, userId: r2.body.user.id || r2.body.user._id };
}

const wrongCode = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

describe('Deposits', () => {
  test('the code is stored as an HMAC, details are encrypted, and the wallet is credited once', async () => {
    const { agent, post, userId } = await signedInUser();
    const r1 = await post('/api/deposits/request', {
      amount: 500, method: 'bkash', details: { phoneNumber: '01712345678', transactionId: 'TX998877', $where: 'x' }
    });
    expect(r1.status).toBe(200);
    expect(r1.body.devCode).toMatch(/^\d{6}$/);

    const mongoose = require('mongoose');
    const raw = await rawDoc('deposits', new mongoose.Types.ObjectId(r1.body.depositId));
    expect(raw.otp).not.toContain(r1.body.devCode);
    expect(raw.otp).toMatch(/^[^$]+\$[A-Za-z0-9_-]{43}$/);
    expect(raw.details.phoneNumber).toMatch(/^kk1\.ecg\./);
    expect(raw.details.transactionId).toMatch(/^kk1\.ecg\./);
    expect(JSON.stringify(raw)).not.toMatch(/01712345678|TX998877|\$where/);

    const ok = await post('/api/deposits/verify', { depositId: r1.body.depositId, otp: r1.body.devCode });
    expect(ok.status).toBe(200);
    const again = await post('/api/deposits/verify', { depositId: r1.body.depositId, otp: r1.body.devCode });
    expect(again.status).not.toBe(200);

    const user = await User.findById(userId).select('wallet');
    expect(user.wallet.balance).toBe(500);

    const history = await agent.get('/api/deposits/history');
    expect(history.status).toBe(200);
    expect(history.body.deposits[0].otp).toBeUndefined();
    expect(history.body.deposits[0].details.phoneNumber).toBe('01712345678');
  });

  test('five wrong codes lock the request, even the right code afterwards', async () => {
    const { post, userId } = await signedInUser();
    const r1 = await post('/api/deposits/request', { amount: 200, method: 'nagad', details: {} });
    const bad = wrongCode(r1.body.devCode);
    const lefts = [];
    for (let i = 0; i < 5; i++) {
      const r = await post('/api/deposits/verify', { depositId: r1.body.depositId, otp: bad });
      expect(r.status).toBe(400);
      lefts.push(r.body.attemptsLeft);
    }
    expect(lefts).toEqual([4, 3, 2, 1, 0]);
    const right = await post('/api/deposits/verify', { depositId: r1.body.depositId, otp: r1.body.devCode });
    expect(right.status).not.toBe(200);
    const user = await User.findById(userId).select('wallet');
    expect(user.wallet.balance).toBe(0);
  });

  test('parallel verifies with the right code credit the wallet only once', async () => {
    const { post, userId } = await signedInUser();
    const r1 = await post('/api/deposits/request', { amount: 300, method: 'bkash', details: {} });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post('/api/deposits/verify', { depositId: r1.body.depositId, otp: r1.body.devCode }))
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const user = await User.findById(userId).select('wallet');
    expect(user.wallet.balance).toBe(300);
  });
});

describe('Withdrawals', () => {
  async function fundedUser(amount) {
    const u = await signedInUser();
    await User.updateOne({ _id: u.userId }, { $set: { 'wallet.balance': amount } });
    return u;
  }

  test('payout details are encrypted and the response never carries the code hash', async () => {
    const { post, userId } = await fundedUser(1000);
    const r1 = await post('/api/withdrawals/request', {
      amount: 400, method: 'bank',
      details: { bankName: 'Sonali Bank', accountNumber: '1234567890', accountHolderName: 'Mobushir Ahmed' }
    });
    expect(r1.status).toBe(200);

    const mongoose = require('mongoose');
    const raw = await rawDoc('withdrawals', new mongoose.Types.ObjectId(r1.body.withdrawalId));
    expect(raw.details.accountNumber).toMatch(/^kk1\.ecg\./);
    expect(JSON.stringify(raw)).not.toMatch(/1234567890|Sonali/);

    const ok = await post('/api/withdrawals/verify', { withdrawalId: r1.body.withdrawalId, otp: r1.body.devCode });
    expect(ok.status).toBe(200);
    expect(ok.body.newBalance).toBe(600);
    expect(ok.body.withdrawal.otp).toBeUndefined();
    expect(ok.body.withdrawal.details.accountNumber).toBe('1234567890');
    const user = await User.findById(userId).select('wallet');
    expect(user.wallet.balance).toBe(600);
  });

  test('another user cannot verify my withdrawal', async () => {
    const owner = await fundedUser(1000);
    const other = await signedInUser();
    const r1 = await owner.post('/api/withdrawals/request', { amount: 200, method: 'bkash', details: {} });
    const r = await other.post('/api/withdrawals/verify', { withdrawalId: r1.body.withdrawalId, otp: r1.body.devCode });
    expect(r.status).toBe(404);
  });

  test('two withdrawals approved at the same time cannot overdraw the wallet', async () => {
    const { post, userId } = await fundedUser(500);
    const a = await post('/api/withdrawals/request', { amount: 400, method: 'bkash', details: {} });
    const b = await post('/api/withdrawals/request', { amount: 400, method: 'bkash', details: {} });
    const [ra, rb] = await Promise.all([
      post('/api/withdrawals/verify', { withdrawalId: a.body.withdrawalId, otp: a.body.devCode }),
      post('/api/withdrawals/verify', { withdrawalId: b.body.withdrawalId, otp: b.body.devCode })
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 400]);
    const user = await User.findById(userId).select('wallet');
    expect(user.wallet.balance).toBe(100);
  });
});
