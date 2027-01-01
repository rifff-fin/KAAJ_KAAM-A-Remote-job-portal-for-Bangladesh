/**
 * End-to-end tests of encryption at rest: what is stored in MongoDB vs what the
 * application sees, integrity (HMAC) checks, blind indexes and key management.
 */
const { startTestEnv, stopTestEnv, rawDoc } = require('../helpers/testEnv');

let kms;
let User;
let Feed;
let CryptoKey;
let blindIndex;
let integrityEvents;

beforeAll(async () => {
  ({ kms } = await startTestEnv());
  User = require('../../../models/User');
  Feed = require('../../../models/Feed');
  CryptoKey = require('../../../models/CryptoKey');
  blindIndex = require('../../../security/blindIndex');
  ({ integrityEvents } = require('../../../security/integrity'));
  await User.init();
});

afterAll(stopTestEnv);

const newUser = (overrides = {}) => User.create({
  name: 'Afia Tasnim',
  email: 'afia@example.com',
  password: 'pbkdf2_sha256$2000$c2FsdA$aGFzaA',
  role: 'seller',
  profile: { phone: '+8801712345678', location: 'Dhaka', bio: 'Full-stack developer. আমি ঢাকায় থাকি।' },
  ...overrides
});

describe('User information is encrypted at rest', () => {
  test('stored values are ciphertext, the application sees plain text', async () => {
    const user = await newUser();
    expect(user.name).toBe('Afia Tasnim'); // in memory after save
    const raw = await rawDoc('users', user._id);
    expect(raw.name).toMatch(/^kk1\.ecg\.ecc-pii-1\./);
    expect(raw.email).toMatch(/^kk1\.ecg\./);
    expect(raw.profile.phone).toMatch(/^kk1\.ecg\./);
    expect(raw.profile.bio).toMatch(/^kk1\.rsa\.rsa-content-1\./);
    expect(JSON.stringify(raw)).not.toMatch(/Afia|afia@example|01712345678|Dhaka|developer/);
    expect(raw.emailIndex).toBe(blindIndex.emailIndex('AFIA@example.com '));

    const loaded = await User.findById(user._id);
    expect(loaded.email).toBe('afia@example.com');
    expect(loaded.profile.bio).toBe('Full-stack developer. আমি ঢাকায় থাকি।');
  });

  test('login lookup by blind index; duplicate emails rejected in any case', async () => {
    const found = await User.findOne({ emailIndex: { $in: blindIndex.emailIndexCandidates('Afia@Example.com') } });
    expect(found.name).toBe('Afia Tasnim');
    await expect(newUser({ email: 'AFIA@EXAMPLE.COM' })).rejects.toThrow(/duplicate key/);
  });

  test('same plain text encrypts differently every time', async () => {
    const a = await newUser({ email: 'a1@example.com' });
    const b = await newUser({ email: 'a2@example.com' });
    const [ra, rb] = await Promise.all([rawDoc('users', a._id), rawDoc('users', b._id)]);
    expect(ra.name).not.toBe(rb.name); // both are "Afia Tasnim"
  });

  test('saving an unrelated field keeps the stored ciphertext unchanged', async () => {
    const user = await newUser({ email: 'stable@example.com' });
    const before = await rawDoc('users', user._id);
    const loaded = await User.findById(user._id);
    loaded.lastLogin = new Date();
    await loaded.save();
    const after = await rawDoc('users', user._id);
    expect(after.name).toBe(before.name);
    expect(after.profile.phone).toBe(before.profile.phone);
  });

  test('updating a field re-encrypts only that field', async () => {
    const user = await newUser({ email: 'update@example.com' });
    const before = await rawDoc('users', user._id);
    const loaded = await User.findById(user._id);
    loaded.profile.phone = '+8801999999999';
    await loaded.save();
    const after = await rawDoc('users', user._id);
    expect(after.profile.phone).not.toBe(before.profile.phone);
    expect(after.name).toBe(before.name);
    expect((await User.findById(user._id)).profile.phone).toBe('+8801999999999');
  });
});

describe('Posts and comments', () => {
  test('post body and comments are RSA-encrypted; push and edit work', async () => {
    const author = await newUser({ email: 'poster@example.com' });
    const post = await Feed.create({ createdBy: author._id, body: 'Hiring a React developer in Dhaka' });
    let raw = await rawDoc('feeds', post._id);
    expect(raw.body).toMatch(/^kk1\.rsa\./);

    const loaded = await Feed.findById(post._id);
    loaded.comment.push({ createdBy: author._id, body: 'Interested!' });
    await loaded.save();
    loaded.comment.push({ createdBy: author._id, body: 'Me too' });
    loaded.body = 'Hiring a React + Node developer';
    await loaded.save();

    raw = await rawDoc('feeds', post._id);
    expect(raw.comment).toHaveLength(2);
    for (const c of raw.comment) expect(c.body).toMatch(/^kk1\.rsa\./);
    expect(JSON.stringify(raw)).not.toMatch(/Interested|Me too|React/);

    const again = await Feed.findById(post._id).populate('createdBy', 'name');
    expect(again.body).toBe('Hiring a React + Node developer');
    expect(again.comment.map((c) => c.body)).toEqual(['Interested!', 'Me too']);
    expect(again.createdBy.name).toBe('Afia Tasnim');

    // Removing a comment rewrites the array: the remaining comment must stay encrypted.
    again.comment = again.comment.filter((c) => c.body !== 'Interested!');
    await again.save();
    raw = await rawDoc('feeds', post._id);
    expect(raw.comment).toHaveLength(1);
    expect(raw.comment[0].body).toMatch(/^kk1\.rsa\./);
    expect((await Feed.findById(post._id)).comment[0].body).toBe('Me too');
  });

  test('keyword search works over blind tokens', async () => {
    const author = await newUser({ email: 'search@example.com' });
    await Feed.create({ createdBy: author._id, body: 'Looking for a Laravel expert' });
    const hits = await Feed.find(blindIndex.searchFilter('laravel EXPERT'));
    expect(hits.map((p) => p.body)).toContain('Looking for a Laravel expert');
    expect(await Feed.countDocuments(blindIndex.searchFilter('python'))).toBe(0);
  });

  test('lean queries can be decrypted explicitly', async () => {
    const author = await newUser({ email: 'lean@example.com' });
    const post = await Feed.create({ createdBy: author._id, body: 'Lean post' });
    const lean = await Feed.findById(post._id).lean();
    expect(lean.body).toMatch(/^kk1\./);
    Feed.decryptLean(lean);
    expect(lean.body).toBe('Lean post');
  });
});

describe('Integrity (HMAC)', () => {
  const coll = () => require('mongoose').connection.db.collection('users');

  test('a modified ciphertext is detected and never decrypted', async () => {
    const user = await newUser({ email: 'tamper@example.com' });
    const raw = await rawDoc('users', user._id);
    const parts = raw.profile.phone.split('.');
    const flipped = parts[3][5] === 'A' ? 'B' : 'A';
    parts[3] = parts[3].slice(0, 5) + flipped + parts[3].slice(6);
    await coll().updateOne({ _id: user._id }, { $set: { 'profile.phone': parts.join('.') } });

    const events = [];
    integrityEvents.on('violation', (e) => events.push(e));
    const loaded = await User.findById(user._id);
    expect(loaded.profile.phone).toMatch(/failed its integrity check/);
    expect(loaded.name).toBe('Afia Tasnim'); // other fields unaffected
    expect(loaded.$locals.integrityErrors[0].path).toBe('profile.phone');
    expect(events.some((e) => e.path === 'profile.phone')).toBe(true);
  });

  test('cut-and-paste of a valid ciphertext into another record is detected', async () => {
    const a = await newUser({ email: 'victim@example.com', profile: { phone: '+8801111111111' } });
    const b = await newUser({ email: 'attacker@example.com', profile: { phone: '+8802222222222' } });
    const rawA = await rawDoc('users', a._id);
    await coll().updateOne({ _id: b._id }, { $set: { 'profile.phone': rawA.profile.phone } });
    expect((await User.findById(b._id)).profile.phone).toMatch(/failed its integrity check/);
  });

  test('moving a value between fields of the same record is detected', async () => {
    const a = await newUser({ email: 'swap@example.com' });
    const rawA = await rawDoc('users', a._id);
    await coll().updateOne({ _id: a._id }, { $set: { 'profile.location': rawA.profile.phone } });
    expect((await User.findById(a._id)).profile.location).toMatch(/failed its integrity check/);
  });
});

describe('Key Management Module', () => {
  test('all five data keys exist and secrets are stored wrapped only', async () => {
    const keys = await CryptoKey.find().lean();
    expect(keys.map((k) => k.kid).sort()).toEqual(['ecc-pii-1', 'hmac-bidx-1', 'hmac-mac-1', 'hmac-session-1', 'rsa-content-1']);
    for (const k of keys) {
      expect(k.wrappedSecret).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(k.recordMac).toBeTruthy();
    }
  });

  test('a tampered key record (public key swap) stops the KMS from starting', async () => {
    const original = await CryptoKey.findOne({ kid: 'ecc-pii-1' }).lean();
    const attacker = require('../../../crypto').ecc.generateKeyPair();
    await CryptoKey.updateOne({ kid: 'ecc-pii-1' }, { $set: { publicKey: require('../../../crypto').ecc.publicKeyToString(attacker.publicKey) } });
    await expect(kms.init()).rejects.toThrow(/integrity check/);
    await CryptoKey.updateOne({ kid: 'ecc-pii-1' }, { $set: { publicKey: original.publicKey } });
    await kms.init();
  });

  test('rotation: new data uses the new key, old data stays readable', async () => {
    const before = await newUser({ email: 'rotate@example.com' });
    const { created, retired } = await kms.rotate('pii');
    expect(created.kid).toBe('ecc-pii-2');
    expect(retired).toBe('ecc-pii-1');
    const after = await newUser({ email: 'rotate2@example.com' });
    expect((await rawDoc('users', after._id)).name).toMatch(/^kk1\.ecg\.ecc-pii-2\./);
    expect((await User.findById(before._id)).name).toBe('Afia Tasnim');
  });

  test('the public-key listing never exposes secrets', () => {
    const listed = JSON.stringify(kms.listKeys());
    expect(listed).not.toMatch(/wrappedSecret/);
    expect(kms.publishedPublicKeys().every((k) => k.publicKey)).toBe(true);
  });
});

describe('Direct updates cannot bypass encryption (fail closed)', () => {
  let Job;
  let Conversation;
  beforeAll(() => {
    Job = require('../../../models/Job');
    Conversation = require('../../../models/Conversation');
  });

  test('findByIdAndUpdate with a plain-text encrypted field is refused', async () => {
    const post = await Feed.create({ createdBy: (await newUser({ email: 'guard1@example.com' }))._id, body: 'original' });
    await expect(Feed.findByIdAndUpdate(post._id, { body: 'sneaky plain text' })).rejects.toThrow(/encrypted field "body"/);
    await expect(Feed.updateOne({ _id: post._id }, { $set: { body: 'x' } })).rejects.toThrow(/EncryptedFieldWriteError|encrypted field/);
    expect((await rawDoc('feeds', post._id)).body).toMatch(/^kk1\.rsa\./);
  });

  test('pushing or positional-setting a plain-text array sub-field is refused', async () => {
    const author = await newUser({ email: 'guard2@example.com' });
    const post = await Feed.create({ createdBy: author._id, body: 'post' });
    await expect(Feed.updateOne({ _id: post._id }, { $push: { comment: { createdBy: author._id, body: 'hi' } } }))
      .rejects.toThrow(/comment\.body/);
    await expect(Feed.updateOne({ _id: post._id, 'comment._id': post._id }, { $set: { 'comment.$.body': 'x' } }))
      .rejects.toThrow(/comment\.body/);
  });

  test('replacing a parent object that contains an encrypted field is refused', async () => {
    const user = await newUser({ email: 'guard3@example.com' });
    await expect(User.updateOne({ _id: user._id }, { $set: { profile: { bio: 'plain bio' } } })).rejects.toThrow(/profile\.bio/);
    await expect(Conversation.updateOne({}, { $set: { lastMessage: { text: 'hey' } } })).rejects.toThrow(/lastMessage\.text/);
  });

  test('updates of non-encrypted fields still work', async () => {
    const user = await newUser({ email: 'guard4@example.com' });
    const post = await Feed.create({ createdBy: user._id, body: 'likes test' });
    await Feed.updateOne({ _id: post._id }, { $push: { upvote: user._id } });
    await User.updateOne({ _id: user._id }, { $set: { 'profile.avatar': 'https://example.com/a.png' }, $inc: { 'stats.completedOrders': 1 } });
    const updated = await Feed.findByIdAndUpdate(post._id, { $pull: { upvote: user._id } }, { new: true });
    expect(updated.body).toBe('likes test'); // returned document is decrypted
  });

  test('insertMany with plain text is refused', async () => {
    await expect(Job.insertMany([{ title: 'plain', description: 'plain' }])).rejects.toThrow(/encrypted field/);
  });
});

describe('Populated documents are decrypted', () => {
  test('populate() on a normal query decrypts the referenced user', async () => {
    const author = await newUser({ email: 'pop@example.com', name: 'Mobushir Ahmed' });
    const post = await Feed.create({ createdBy: author._id, body: 'populate me' });
    const loaded = await Feed.findById(post._id).populate('createdBy', 'name profile.avatar');
    expect(loaded.body).toBe('populate me');
    expect(loaded.createdBy.name).toBe('Mobushir Ahmed');
  });

  test('lean() needs decryptLean, including for populated documents', async () => {
    const author = await newUser({ email: 'pop2@example.com', name: 'Mobushir Ahmed' });
    const post = await Feed.create({ createdBy: author._id, body: 'lean me' });
    const lean = await Feed.findById(post._id).populate('createdBy', 'name').lean();
    expect(lean.body).toMatch(/^kk1\./);
    Feed.decryptLean(lean);
    User.decryptLean(lean.createdBy);
    expect(lean.body).toBe('lean me');
    expect(lean.createdBy.name).toBe('Mobushir Ahmed');
  });
});
