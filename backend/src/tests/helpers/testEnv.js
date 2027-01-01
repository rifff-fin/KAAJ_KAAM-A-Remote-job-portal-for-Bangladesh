/**
 * Test environment: an in-memory MongoDB (never the real Atlas database) and a
 * throwaway KMS root key. PBKDF2 iterations are lowered so tests run quickly.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

// Real services are blanked so that loading index.js (which runs dotenv) can never
// reach the real database, mail account, Turnstile or Cloudinary from a test.
// dotenv does not override variables that are already set, even to ''.
const BLOCKED_SERVICES = [
  'MONGO_CONN', 'MONGO_DB_NAME', 'EMAIL_USER', 'EMAIL_PASSWORD', 'TURNSTILE_SECRET_KEY',
  'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'PASSWORD_PEPPER'
];

async function startTestEnv() {
  process.env.NODE_ENV = 'test';
  for (const name of BLOCKED_SERVICES) process.env[name] = '';
  process.env.PBKDF2_ITERATIONS = '2000';
  process.env.CLIENT_URL = 'http://localhost:3000';
  // Tests read one-time codes from the API response instead of an inbox.
  if (process.env.DEMO_SHOW_OTP === undefined) process.env.DEMO_SHOW_OTP = 'true';
  const kms = require('../../../kms/keyManager');
  process.env.KMS_ROOT_KEY = kms.generateRootKeyHex();
  // Pin to the MongoDB binary already cached on the dev machine (override with MONGOMS_VERSION).
  mongod = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION || '8.2.6' } });
  await mongoose.connect(mongod.getUri(), { dbName: 'kaajkaam_test' });
  await kms.init();
  return { kms, mongoose };
}

async function stopTestEnv() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

/** Raw document exactly as stored in MongoDB (what a database thief would see). */
function rawDoc(collection, id) {
  return mongoose.connection.db.collection(collection).findOne({ _id: id });
}

module.exports = { startTestEnv, stopTestEnv, rawDoc };
