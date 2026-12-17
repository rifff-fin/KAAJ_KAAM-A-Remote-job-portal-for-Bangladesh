// What protects what. Kept in one place so the security settings card, the
// public explainer and the admin console describe the scheme the same way.
// Source of truth: CSE447_SECURITY_EXPLAINED.md and backend/kms/keyManager.js.

export const KEY_PURPOSES = {
  pii: {
    label: 'Identity & contact',
    prefix: 'ecc-pii',
    algorithm: 'EC-ElGamal · secp256k1',
    protects: 'Names, emails, phone numbers, locations, websites, company names, authenticator secrets',
  },
  content: {
    label: 'Written content',
    prefix: 'rsa-content',
    algorithm: 'RSA-2048 · OAEP (SHA-256)',
    protects: 'Posts, comments, jobs, gigs, messages, proposals, reviews, orders, meetings, notifications, profile text',
  },
  mac: {
    label: 'Integrity tags',
    prefix: 'hmac-mac',
    algorithm: 'HMAC-SHA256',
    protects: 'The tag on every encrypted value, the audit-log chain',
  },
  bidx: {
    label: 'Blind indexes',
    prefix: 'hmac-bidx',
    algorithm: 'HMAC-SHA256',
    protects: 'Email lookup at login and keyword search, without decrypting',
  },
  session: {
    label: 'Sessions & one-time codes',
    prefix: 'hmac-session',
    algorithm: 'HMAC-SHA256',
    protects: 'Session tokens, email codes and CSRF tokens (only their HMAC is stored)',
  },
};

/** Accepts a purpose ("pii") or a kid prefix ("ecc-pii"). */
export const purposeInfo = (purpose) =>
  KEY_PURPOSES[purpose]
  || Object.values(KEY_PURPOSES).find((p) => p.prefix === purpose || String(purpose).startsWith(`${p.prefix}-`))
  || { label: purpose, prefix: purpose, algorithm: '', protects: '' };

export const ALG_NAMES = { ecg: 'EC-ElGamal', rsa: 'RSA-OAEP' };

/** The short mapping shown on the security settings page. */
export const PROTECTION_MAP = [
  { what: 'Identity & contact details', detail: 'Name, email, phone, location, website, company', how: 'EC-ElGamal on secp256k1', tone: 'brand' },
  { what: 'Posts, messages, proposals, reviews, orders', detail: 'Everything you write on the site', how: 'RSA-2048 with OAEP padding', tone: 'info' },
  { what: 'Integrity of every encrypted value', detail: 'Any change to stored data is detected', how: 'HMAC-SHA256', tone: 'warning' },
  { what: 'Your password', detail: 'Never stored, only a one-way hash', how: 'PBKDF2-HMAC-SHA256 · 310,000 iterations · per-user salt', tone: 'neutral' },
];

export const KEY_STATUS = {
  active: { variant: 'success', label: 'Active' },
  'decrypt-only': { variant: 'warning', label: 'Decrypt-only' },
  destroyed: { variant: 'neutral', label: 'Destroyed' },
};
