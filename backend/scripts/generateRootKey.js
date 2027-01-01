#!/usr/bin/env node
/**
 * Generates the KMS root key (a secp256k1 private key, 64 hex characters).
 *
 *   npm run kms:root-key               prints a new key to copy into your host's settings
 *   npm run kms:root-key -- --write-env adds it to backend/.env (the value is not printed)
 *
 * The root key wraps every data key in the `cryptokeys` collection. Keep it secret and
 * back it up: if it is lost or changed, everything already encrypted with it is unreadable.
 */
const fs = require('fs');
const path = require('path');
const { generateRootKeyHex } = require('../kms/keyManager');

const key = generateRootKeyHex();

if (process.argv.includes('--write-env')) {
  const envPath = path.join(__dirname, '..', '.env');
  const current = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  if (/^\s*KMS_ROOT_KEY\s*=\s*\S+/m.test(current)) {
    console.error('KMS_ROOT_KEY is already set in .env. Not replacing it: that would make existing encrypted data unreadable.');
    process.exit(1);
  }
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  const prefix = current && !current.endsWith('\n') ? eol : '';
  fs.appendFileSync(envPath, `${prefix}# CSE447 key manager root key. Keep secret, back it up, never commit.${eol}KMS_ROOT_KEY=${key}${eol}`);
  console.log('KMS_ROOT_KEY added to backend/.env (value not shown).');
} else {
  console.log('New KMS root key (store it as the KMS_ROOT_KEY environment variable, never in git):');
  console.log(key);
}
