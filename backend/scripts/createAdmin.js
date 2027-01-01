#!/usr/bin/env node
/**
 * Creates an admin account, or promotes an existing account to admin.
 *
 *   ADMIN_PASSWORD='a-strong-pass-2026' npm run admin:create -- --email admin@example.com --name "Abdullah Al Rifat"
 *   npm run admin:create -- --email someone@example.com --promote
 *
 * Reads MONGO_CONN, MONGO_DB_NAME and KMS_ROOT_KEY from backend/.env. The name and email
 * are encrypted and the password is hashed exactly as sign-up does it.
 * To protect the old production database, it refuses to run unless MONGO_DB_NAME is set
 * (pass --allow-default-db to override).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : '';
}
const flag = (name) => process.argv.includes(`--${name}`);

async function main() {
  const email = arg('email');
  const name = arg('name') || 'Administrator';
  const promote = flag('promote');
  if (!email) throw new Error('Usage: npm run admin:create -- --email <email> [--name "<name>"] [--promote]');
  if (!process.env.MONGO_CONN) throw new Error('MONGO_CONN is not set in backend/.env');
  if (!process.env.MONGO_DB_NAME && !flag('allow-default-db')) {
    throw new Error('MONGO_DB_NAME is not set. Set it (e.g. kaajkaam_cse447) so the admin goes into the CSE447 database.');
  }

  const kms = require('../kms/keyManager');
  const User = require('../models/User');
  const { hashPassword, validatePasswordPolicy } = require('../security/passwords');
  const { normalizeEmail, emailIndexCandidates } = require('../security/blindIndex');

  await mongoose.connect(process.env.MONGO_CONN, process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {});
  await kms.init();

  const clean = normalizeEmail(email);
  const existing = await User.findOne({ emailIndex: { $in: emailIndexCandidates(clean) } });

  if (existing) {
    if (!promote) throw new Error('An account with this email already exists. Add --promote to make it an admin.');
    existing.role = 'admin';
    await existing.save();
    console.log(`Promoted ${clean} to admin.`);
    return;
  }

  const password = process.env.ADMIN_PASSWORD || '';
  const policyError = validatePasswordPolicy(password, { email: clean, name });
  if (policyError) throw new Error(`ADMIN_PASSWORD: ${policyError}`);

  await User.create({ name, email: clean, password: hashPassword(password), role: 'admin', isVerified: true });
  console.log(`Created admin ${clean}. Sign in normally (the email code step still applies).`);
  console.log('Key rotation also needs an authenticator app: turn it on in Security settings.');
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
