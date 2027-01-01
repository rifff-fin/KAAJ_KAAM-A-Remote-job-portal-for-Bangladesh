/**
 * Editing your own post from the Feed page: it must be listed there (also when
 * you follow other people), only you can change it, and it stays encrypted.
 */
const request = require('supertest');
const mongoose = require('mongoose');
const { startTestEnv, stopTestEnv, rawDoc } = require('./helpers/testEnv');

let app;

beforeAll(async () => {
  await startTestEnv();
  app = require('../../index');
}, 60000);

afterAll(stopTestEnv);

async function member(email) {
  const agent = request.agent(app);
  const r1 = await agent.post('/api/auth/signup').send({ name: 'Feed Member', email, password: 'dhaka2026pass', role: 'seller' });
  const r2 = await agent.post('/api/auth/2fa/verify').send({ challengeId: r1.body.challengeId, code: r1.body.devCode });
  expect(r2.status).toBe(200);
  const send = (method, url, body) => agent[method](url).set('X-CSRF-Token', r2.body.csrfToken).send(body);
  return { agent, send, id: r2.body.user.id };
}

test('your own post is in your feed while following someone, and only you can edit it', async () => {
  const owner = await member('owner@example.com');
  const friend = await member('friend@example.com');
  const created = await owner.send('post', '/api/feed', { body: 'First version' });
  expect(created.status).toBe(201);
  const postId = created.body.post._id;
  expect((await friend.send('post', '/api/feed', { body: 'Friend post' })).status).toBe(201);
  expect((await owner.send('post', `/api/profile/follow/${friend.id}`)).status).toBe(200);

  const feed = await owner.agent.get('/api/feed');
  expect(feed.body.posts.map((p) => p.body).sort()).toEqual(['First version', 'Friend post']);

  expect((await friend.send('put', `/api/feed/${postId}`, { body: 'hacked' })).status).toBe(403);
  const edited = await owner.send('put', `/api/feed/${postId}`, { body: 'Second version' });
  expect(edited.status).toBe(200);
  expect(edited.body.post.body).toBe('Second version');
  expect(edited.body.post.createdBy._id).toBe(owner.id);

  const stored = await rawDoc('feeds', new mongoose.Types.ObjectId(postId));
  expect(stored.body).toMatch(/^kk1\.rsa\./);
  expect(JSON.stringify(stored)).not.toContain('version');
});
