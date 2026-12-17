// backend/routes/keys.js — public key directory (key distribution)
// Anyone can fetch the active public keys and fingerprints, e.g. to check which
// key protects their data. Secret material never leaves the key manager.
const express = require('express');
const kms = require('../kms/keyManager');

const router = express.Router();

router.get('/public', (req, res) => {
  const keys = kms.listKeys()
    .filter((k) => k.status !== 'destroyed')
    .map(({ kid, purpose, algorithm, status, fingerprint, publicKey, createdAt, version }) => ({
      kid, purpose, algorithm, version, status, fingerprint, publicKey: publicKey || null, createdAt
    }));
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    keys,
    format: 'kk1.<alg>.<kid>.<ciphertext base64url>.<HMAC-SHA256 tag base64url>',
    algorithms: {
      pii: 'EC-ElGamal on secp256k1 (identity and contact fields)',
      content: 'RSA-2048 with OAEP/SHA-256 (posts, messages, proposals, reviews, orders)',
      mac: 'HMAC-SHA256 over the ciphertext and its location (integrity)',
      bidx: 'HMAC-SHA256 blind index (email lookup and keyword search)',
      session: 'HMAC-SHA256 (session tokens, CSRF tokens, one-time codes)'
    }
  });
});

module.exports = router;
