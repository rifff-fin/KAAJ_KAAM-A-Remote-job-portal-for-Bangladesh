/**
 * Report evidence: creates a user, a post and a chat message through the real models
 * on a throwaway in-memory database, then prints the raw stored documents exactly as
 * MongoDB holds them (long ciphertexts are shortened for the page).
 *
 *   node src/tests/helpers/exportEvidence.js
 */
const mongoose = require('mongoose');
const { startTestEnv, stopTestEnv } = require('./testEnv');

const short = (v) => (typeof v === 'string' && v.length > 70 ? `${v.slice(0, 58)}…(${v.length} chars)` : v);

function shorten(value) {
  if (Array.isArray(value)) return value.map(shorten);
  if (value instanceof mongoose.Types.ObjectId) return `ObjectId(${value})`;
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v)]));
  }
  return short(value);
}

(async () => {
  await startTestEnv();
  process.env.PBKDF2_ITERATIONS = '310000'; // the production setting, not the fast test one
  const User = require('../../../models/User');
  const Feed = require('../../../models/Feed');
  const Message = require('../../../models/Message');
  const { hashPassword } = require('../../../security/passwords');

  const user = await User.create({
    name: 'Afia Tasnim', email: 'afia.tasnim@example.com', password: hashPassword('dhaka2026pass'),
    role: 'seller', isVerified: true,
    profile: { phone: '+8801712345678', location: 'Dhaka, Bangladesh', bio: 'Full-stack developer who loves React.' }
  });
  const post = await Feed.create({ createdBy: user._id, body: 'Looking for a React developer for a 2-week project in Dhaka.' });
  const message = await Message.create({ conversationId: new mongoose.Types.ObjectId(), sender: user._id, text: 'Hi! Can we discuss the milestone payment?' });

  const db = mongoose.connection.db;
  const pick = (doc, keys) => Object.fromEntries(keys.filter((k) => doc[k] !== undefined).map((k) => [k, doc[k]]));
  const rawUser = await db.collection('users').findOne({ _id: user._id });
  const rawPost = await db.collection('feeds').findOne({ _id: post._id });
  const rawMsg = await db.collection('messages').findOne({ _id: message._id });
  const rawKey = await db.collection('cryptokeys').findOne({ purpose: 'content' }) || await db.collection('cryptokeys').findOne({});

  const out = {
    users: shorten({ ...pick(rawUser, ['_id', 'name', 'email', 'emailIndex', 'password', 'role']), profile: pick(rawUser.profile || {}, ['phone', 'location', 'bio']) }),
    feeds: shorten(pick(rawPost, ['_id', 'createdBy', 'body', 'searchTokens'])),
    messages: shorten(pick(rawMsg, ['_id', 'sender', 'text'])),
    cryptokeys: shorten(pick(rawKey, ['kid', 'purpose', 'algorithm', 'status', 'publicKey', 'wrappedSecret', 'fingerprint', 'recordMac']))
  };
  if (Array.isArray(out.feeds.searchTokens)) out.feeds.searchTokens = [...out.feeds.searchTokens.slice(0, 3), `…${rawPost.searchTokens.length - 3} more`];
  console.log(JSON.stringify(out, null, 2));
  await stopTestEnv();
})().catch(async (err) => { console.error(err); await stopTestEnv(); process.exit(1); });
