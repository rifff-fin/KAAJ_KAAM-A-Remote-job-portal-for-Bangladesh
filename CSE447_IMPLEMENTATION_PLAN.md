# KAAJ KAAM — CSE447 Secure Edition: Implementation Plan

**Course:** CSE447 Cryptography and Cryptanalysis, Lab Project, BRAC University (Fall 2026)
**Project:** Reuse the existing KAAJ KAAM remote job portal and add the security features in the CSE447 lab brief

| Student ID | Name |
|---|---|
| 23301678 | Afia Tasnim |
| 22201598 | Mobushir Ahmed |
| 22201979 | Abdullah Al Rifat |

**Repository:** https://github.com/rifff-fin/KAAJ_KAAM-A-Remote-job-portal-for-Bangladesh
**Based on:** a full review of `origin/main` at commit `ae50ecf` (11 Dec 2026)
**Companion document:** [CSE447_SECURITY_EXPLAINED.md](CSE447_SECURITY_EXPLAINED.md) explains every algorithm and technique for the lab demo and viva.

---

## 0. Summary

The website works: login and registration, jobs, gigs, a social feed, profiles, chat, orders, payments and a wallet. But **almost none of the CSE447 requirements are met yet**:

- There is no encryption anywhere. Names, emails, phone numbers, posts and messages are stored as plain text in MongoDB.
- Passwords are hashed with `bcryptjs`, which is a library. The brief says *"All encryption algorithms must be implemented from scratch"*, so we replace it with our own PBKDF2.
- Two-step verification exists only for payments, deposits and withdrawals, not for login.
- There is no key management, no MAC and no admin module.
- Sessions are 7-day JWTs in `localStorage` with no real logout. The chat socket trusts whatever user ID the browser sends.

This plan fixes all of that in **12 phases (0–11)**. Each phase ends with a check you can run or show. The work order is:

```
Phase 0  Sync repo, rotate leaked secrets, clean up
Phase 1  Crypto library from scratch (SHA-256, HMAC, PBKDF2, SHA-1, RSA-OAEP, ECC, EC-ElGamal)
Phase 2  Key Management Module (generate, store wrapped, distribute, rotate, destroy)
Phase 3  Password hashing + salting (own PBKDF2)
Phase 4  Encrypted registration and user information (ECC) + blind index for login
Phase 5  Encrypted posts, profiles and all content (RSA) + HMAC integrity on everything
Phase 6  Two-step authentication at login (email OTP, then Google Authenticator / TOTP)
Phase 7  Secure session management (server-side sessions, cookies, socket auth)
Phase 8  RBAC: admin vs regular users, admin console, audit log
Phase 9  Hardening (rate limits, injection, enumeration, headers)
Phase 10 Full UI upgrade
Phase 11 Data migration, testing, deployment, demo rehearsal
```

---

## 1. Before you start: your local repo is NOT up to date

I checked on 17 Dec 2026. `git status` reports **`main...origin/main [ahead 70, behind 76]`**, and the two histories **share no common commit**.

**What happened:** on 11 Dec 2026 the GitHub history was rewritten to purge the committed `backend/.env` (commit `4bdf034 "Remove committed .env and hard-coded JWT secret fallback"`). Every commit got a new hash, so your laptop's old history and GitHub's new history look unrelated. For example, local `a760535 hoccena kn` is the same commit as GitHub's `fa25826 hoccena kn`.

**Is any work at risk?** No. Your local files are identical to GitHub's `fa25826`, except that your local copy still tracks `backend/.env`. GitHub has 6 newer commits: README, `backend/.env.example`, removal of the hard-coded JWT fallback, a test-setup fix and a logo rename.

**How to sync safely** (run from the repo root, in Git Bash):

```bash
cp backend/.env ../kaajkaam.env.backup     # keep your local secrets; reset would delete the file
git branch backup/old-local-history         # safety pointer to the old history
git fetch origin
git reset --hard origin/main                # new .md files are untracked, so they survive
cp ../kaajkaam.env.backup backend/.env      # restore (now gitignored, never committed again)
git switch -c cse447-security               # do all CSE447 work on a branch
```

> **Rotate every secret that was in `backend/.env`.** It was public on GitHub for months, and rewriting history does not "un-leak" it, because forks, clones and caches may still have it. Change the MongoDB user password (`MONGO_CONN`), `CLOUDINARY_API_SECRET`, the Gmail app password (`EMAIL_PASSWORD`) and `TURNSTILE_SECRET_KEY`. `JWT_SECRET` goes away entirely in Phase 7.

**Pushing:** push only from your own account (Abdullah Al Rifat). Keep work on the `cse447-security` branch until the demo build is stable.

---

## 2. Audit: where each requirement stands today

| # | Requirement (from the brief) | Status today | Evidence in the code | What's missing |
|---|---|---|---|---|
| 1 | Login and Registration modules | ✅ Exists | [authController.js](backend/controllers/authController.js) `signup`/`login`, Turnstile CAPTCHA | Account enumeration (`"User not found"` vs `"Invalid password"`), suspended users can still log in, no lockout or rate limit |
| 2 | User info encrypted before storage, decrypted on retrieval | ❌ Not done | [User.js](backend/models/User.js): `name`, `email`, `profile.phone`, `profile.location` are plain `String` | Encryption, plus a blind index so login can still find a user by email |
| 3 | Passwords hashed **and salted** | ⚠️ Library only | `bcrypt.hash(password, 12)` in `signup` and `changePassword` | bcrypt does salt, but it's the `bcryptjs` library. Replace with our own PBKDF2-HMAC-SHA256 + per-user salt |
| 4 | Two-step authentication before access | ❌ Not on login | OTP exists only in [depositController.js](backend/controllers/depositController.js), [paymentController.js](backend/controllers/paymentController.js), [withdrawalController.js](backend/controllers/withdrawalController.js) | Login 2FA. The existing OTPs also use `Math.random()` (not secure), are stored in plain text, and **withdrawal allows unlimited wrong guesses** ([withdrawalController.js:119](backend/controllers/withdrawalController.js#L119)) |
| 5 | Key Management Module (generation, distribution, storage, rotation) | ❌ None | — | Whole module |
| 6 | Create/view/edit posts and view/update profiles, auto-encrypted | ⚠️ Features exist, no encryption | Feed: `POST/GET/PUT /api/feed` ([routes/feed.js](backend/routes/feed.js)); profile: `GET /api/profile/me`, `PUT /api/profile/update` | Encryption on save, decryption on read |
| 7 | All critical data (user info, posts, keys) encrypted at rest | ❌ Not done | Every model stores plain text | Encrypt user info, all content and keys |
| 8 | MAC (CBC-MAC or HMAC) verifies integrity | ❌ Not done | — | HMAC-SHA256 tag on every encrypted value and other critical records |
| 9 | Asymmetric encryption only (RSA, ECC); no symmetric | — | No encryption exists yet | Must avoid AES and also ECIES, which uses AES internally |
| 10 | At least two different asymmetric algorithms | ❌ Not done | — | RSA-OAEP for one data class, EC-ElGamal for another |
| 11 | RBAC: separate admin and user privileges | ⚠️ Partial | `role` enum has `admin`. Two admin checks in [feedController.js:246](backend/controllers/feedController.js#L246) and [:403](backend/controllers/feedController.js#L403). Job creation checks `buyer` | No `authorize()` middleware, no admin routes or UI, no safe way to create an admin, suspension not enforced at login |
| 12 | Secure session management, anti-hijacking | ❌ Weak | 7-day JWT in `localStorage` ([utils/auth.js](frontend/src/utils/auth.js)); logout only clears the browser; [chatSocket.js:14](backend/sockets/chatSocket.js#L14) trusts `socket.handshake.query.userId` | Server-side sessions, httpOnly cookies, idle and absolute timeouts, revocation, authenticated sockets |
| — | Note: all algorithms from scratch | ❌ | `bcryptjs`, `jsonwebtoken` | Our own `backend/crypto/` library. Remove both packages from the security path |

### 2.1 Other problems found during the review (fixed in Phase 9 unless noted)

1. **Socket impersonation:** anyone can open a socket with `?userId=<victim>`, join `user_<victim>`, and receive that user's notifications and call offers. `join_conversation` doesn't check membership either. Fixed in Phase 7.
2. **NoSQL injection in login:** `User.findOne({ email })` takes `email` straight from the JSON body, so `{"email": {"$ne": null}}` matches the first user. The blind index in Phase 4 removes this query entirely; also enable `mongoose.set('sanitizeFilter', true)`.
3. **Search** builds `$regex` from raw input (ReDoS risk) and lets anyone search users **by email** (privacy leak) ([searchController.js:40-43](backend/controllers/searchController.js#L40-L43)). After encryption these regex queries can't work anyway; Phase 5 replaces them.
4. **Three different backend URLs:** [socket.js](frontend/src/socket.js) uses `kaajkaam.onrender.com`, the CORS list in [index.js](backend/index.js) has `kaaj-kaam-a-remote-job-portal-for.onrender.com`, and the README says `…-9etv.onrender.com`. Pick one.
5. `backend/server.js` is a broken leftover: it uses `app` and `PORT`, which are never defined. Delete it.
6. The global error handler and the `signup`/`login` catch blocks send `err.message` to the client, which leaks internals.
7. `express-rate-limit` is installed but never used.
8. [api.js](frontend/src/api.js) logs every request with token presence, and [socket.js](frontend/src/socket.js) logs user IDs. Remove both.
9. The frontend has no route guards; [vite.config.js](frontend/vite.config.js) ships source maps (`sourcemap: true`) in production.
10. [backend/.gitignore](backend/.gitignore) ignores **`index.js`**, the backend entry point. It's already tracked so nothing breaks, but remove that line. The `.md` line in the same file is meaningless.
11. Committed junk: `backend/test_output*.txt`, `backend/test_final.txt`, `backend/uploads/*`, `frontend/vite.config.js.timestamp-*.mjs`.
12. `getMe` has no `try/catch`.
13. **Email in production is broken:** Render's free tier has blocked outbound SMTP (ports 25/465/587) since September 2025, so nodemailer/Gmail can't send from the deployed backend. Payment OTP emails don't arrive there today. This affects Phase 6; see the note there.

---

## 3. Design decisions (read before writing any code)

### 3.1 What "from scratch" covers

**We write ourselves** in `backend/crypto/`, with no crypto library: big-integer helpers (modular exponentiation, modular inverse), Miller–Rabin primality testing, **RSA** key generation + **OAEP** padding + CRT decryption, **secp256k1** elliptic-curve arithmetic, **EC-ElGamal** encryption with Koblitz message encoding, **SHA-256**, **SHA-1** (needed only for Google Authenticator), **HMAC**, **PBKDF2**, Base32/Base64url helpers, and constant-time comparison.

**We use from the platform** (none of these is an encryption algorithm):
- `crypto.randomBytes` / `crypto.randomInt` as the operating system's secure random source.
- JavaScript `BigInt` arithmetic.
- HTTPS/TLS provided by Netlify and Render (transport, outside our storage encryption).

Node's `crypto.createHash`, `createHmac`, `publicEncrypt` and similar may appear **only in test files**, to check that our output matches a known-good implementation.

> **Confirm with the lab instructor:** (a) Is using the OS random generator acceptable? If not, we implement HMAC-DRBG (NIST SP 800-90A) from scratch, seeded once from the OS. (b) HMAC is a keyed hash, not encryption, and the brief names it explicitly, so it should be allowed. Ask to be sure.

### 3.2 Which algorithm protects which data

The brief requires two different asymmetric algorithms, each used for a different part. We split data by **what it is**:

> **Who you are (identity and contact) → ECC.  What you write (content) → RSA.**

We also checked the cost of each choice. Measured on the development laptop, in pure JavaScript (Render's free tier will be roughly 2–5× slower):

| Operation (our code) | Time | Bytes per operation |
|---|---|---|
| RSA-2048 key generation | ~1.1 s | — |
| RSA-2048 encrypt (e = 65537) | 0.08 ms | 190 B per OAEP block |
| RSA-2048 decrypt with CRT | 4.1 ms | 190 B per block → ~0.02 ms/byte |
| secp256k1 scalar multiplication | 1.6 ms | 30 B per point → ~0.05 ms/byte |
| PBKDF2-HMAC-SHA256, 310,000 iterations | ~360 ms | — |

So **ECC is cheaper for short fields**: a name or phone number is one point, decrypted with one 1.6 ms multiplication instead of a 4 ms RSA decryption. **RSA is cheaper for long text**, about 2.5× less work per byte. Names and avatars appear on almost every page (post authors, chat lists), so the cheap path matters there.

| Data | Collection.field | Algorithm | Why |
|---|---|---|---|
| Identity and contact info | `User`: `name`, `email`, `profile.name`, `profile.phone`, `profile.location`, `profile.website`, `profile.companyName` | **EC-ElGamal (secp256k1)**, key `ecc-pii-vN` | Short, read on nearly every page, the most sensitive PII; 128-bit security level |
| TOTP secret (Google Authenticator) | `User.twoFactor.totpSecret` | **EC-ElGamal** | Must be recoverable (not hashed) to check codes; 20 bytes = 1 point |
| Profile text | `User.profile.bio`, `experience[].title/company/description`, `education[].degree/institute` | **RSA-2048-OAEP**, key `rsa-content-vN` | Free text, can be long |
| Posts and comments | `Feed.body`, `Feed.comment[].body` | **RSA-OAEP** | The "posts" in the brief |
| Job posts, applications | `Job.title`, `Job.description`, `Job.applicants[].message`, `Proposal.coverLetter` | **RSA-OAEP** | User-written content |
| Gigs | `Gig.title`, `Gig.description`, `Gig.packages[].name/description` | **RSA-OAEP** | User-written content |
| Chat | `Message.text`, `Conversation.lastMessage.text` (a copy of the last message!) | **RSA-OAEP** | Private content |
| Reviews, orders, meetings, notifications | `Review.comment`, `Order.description`, `Order.delivery.description/notes`, `Order.rejectionReason`, `Meeting.title/agenda/notes/cancellationReason`, `Notification.message` | **RSA-OAEP** | Content that can quote messages or names |
| Data keys (private halves) and HMAC keys | `CryptoKey.wrappedSecret` | **EC-ElGamal under the root key** | Keys must be stored encrypted. The root key lives only in the server environment, never in the database |
| Passwords | `User.password` | **PBKDF2-HMAC-SHA256** + 16-byte salt (+ optional pepper) | Must never be decryptable: hash, not encrypt |
| OTP codes, backup codes, session tokens | `AuthChallenge`, `User.twoFactor.backupCodes`, `Session.tokenHash` | **HMAC-SHA256** (keyed hash) | We only ever need "does this match?" |
| Integrity of every ciphertext, key records, audit log, (extra) wallet balance | all | **HMAC-SHA256** | The MAC requirement |
| Email lookup, keyword search | `User.emailIndex`, `*.searchTokens` | **HMAC-SHA256 blind index** | Find records without decrypting everything |

**Left in plain text on purpose** (not sensitive, and the app must filter, sort or count on them): ObjectId references, `role`, status enums, timestamps, counts and ratings, `category`, prices and budgets, `skills` (public tags), and Cloudinary media URLs (the files are public anyway). The wallet balance stays plain so `$inc` still works, but in Phase 5 it gets an HMAC so tampering is detected. **Put this classification table in the lab report.** It shows we chose what to protect deliberately.

### 3.3 Parameters

| Item | Value |
|---|---|
| RSA | 2048-bit modulus, e = 65537, 1024-bit primes, Miller–Rabin with 40 rounds, CRT decryption |
| RSA padding | OAEP with SHA-256 and MGF1-SHA-256 → max **190 bytes** per block; longer text is split into chunks |
| ECC | secp256k1 (y² = x³ + 7). Koblitz encoding K = 256 → **30 bytes** per point. A **fresh random k for every point** |
| Root key | One secp256k1 private key (32 bytes, hex) in env var `KMS_ROOT_KEY`. Never in DB or git |
| HMAC | HMAC-SHA256, 32-byte keys, separate key per purpose (MAC, blind index, session) |
| Passwords | PBKDF2-HMAC-SHA256, 16-byte random salt, **310,000 iterations** (env `PBKDF2_ITERATIONS`). OWASP's current figure is 600,000 (~0.7 s per login on the laptop in pure JS, slower on Render), so tune after testing on Render |
| Sessions | 32-byte random token; idle timeout 30 min, absolute 12 h |
| Email OTP | 6 digits, 5 min, max 5 attempts, single use |
| TOTP | SHA-1, 6 digits, 30 s step, accepts ±1 step, a code can't be reused |

### 3.4 How an encrypted value is stored

Every encrypted field stays a `String` in Mongoose, so schema changes are small:

```
kk1.<alg>.<kid>.<payload>.<tag>
 │    │     │       │       └─ HMAC-SHA256 tag (base64url) over everything to its left + context
 │    │     │       └─ ciphertext (base64url)
 │    │     └─ key ID that encrypted it, e.g. ecc-pii-3 or rsa-content-2 (needed for rotation)
 │    └─ "ecg" (EC-ElGamal) or "rsa" (RSA-OAEP)
 └─ format version
```

`tag = HMAC(macKey, len‖"kk1" ‖ len‖alg ‖ len‖kid ‖ len‖collection ‖ len‖docId ‖ len‖fieldPath ‖ len‖payload)`

Each part is length-prefixed so there are no ambiguous joins. Including `collection`, `docId` and `fieldPath` **binds the ciphertext to its location**. Copying user A's encrypted phone number into user B's record (a "cut-and-paste" attack) then fails verification.

### 3.5 Target folder structure (new files in **bold**)

```
backend/
  crypto/                      ← pure algorithms, no Express/Mongoose imports
    bigint.js                    modPow, modInv (ext. Euclid), gcd, bytes⇄BigInt
    random.js                    randomBytes wrapper, uniform random BigInt in [1, n-1]
    prime.js                     Miller–Rabin, generatePrime(bits)
    sha256.js  sha1.js           hash functions
    hmac.js                      HMAC over any hash
    pbkdf2.js                    PBKDF2-HMAC-SHA256
    rsa.js                       keygen, OAEP encode/decode (MGF1), encrypt/decrypt (CRT), chunking
    ecc.js                       secp256k1 field ops, point add/double (Jacobian), ladder, compress
    elgamal.js                   Koblitz encode/decode, EC-ElGamal encrypt/decrypt, chunking
    encoding.js                  base64url, base32 (for TOTP), utf8, length-prefixing
    constantTime.js              timingSafeEqual
    index.js
  kms/
    keyManager.js                generate, wrap/unwrap, cache, getActive(purpose), getByKid(kid)
    rotation.js                  rotate(purpose), re-encryption job, destroy retired keys
  security/
    fieldCrypto.js               encryptField / decryptField (+ HMAC tag, context binding)
    encryptedFields.plugin.js    Mongoose plugin: encrypt on save, decrypt on load
    blindIndex.js                emailIndex, searchTokens
    passwords.js                 hashPassword / verifyPassword (PBKDF2 format)
    otp.js  totp.js              email OTP, TOTP (RFC 6238), backup codes
    sessions.js                  create / validate / rotate / revoke sessions
    permissions.js               RBAC matrix + authorize()
    audit.js                     HMAC-chained audit log
  models/
    CryptoKey.js  Session.js  AuthChallenge.js  AuditLog.js      (new)
  routes/admin.js  controllers/adminController.js  routes/keys.js  (new)
  scripts/
    generate-root-key.js  init-kms.js  create-admin.js  migrate-encrypt.js  seed-demo.js  demo-db-dump.js
  src/tests/crypto/*.test.js     known-answer tests for every primitive
```

---

## 4. Step-by-step implementation

Sizes: **S** = a few hours, **M** = about a day, **L** = several days.

### Phase 0: Sync, clean up, branch (S)

- [ ] Sync with GitHub (section 1). Rotate the leaked secrets.
- [ ] Create a **new database** for this project (e.g. `kaajkaam_cse447`) so old plain-text data never mixes with encrypted data.
- [ ] Delete `backend/server.js`, the committed test output files, `backend/uploads/*` and the Vite timestamp file. Fix `backend/.gitignore` (remove the `index.js` and `.md` lines).
- [ ] Make one backend URL the single source of truth (env `VITE_API_URL`, `VITE_SOCKET_URL`) and update the CORS list.
- [ ] Add npm scripts: `test:crypto`, `kms:init`, `admin:create`, `migrate:encrypt`, `seed:demo`, `demo:dump`.

**Done when:** `git status` is clean on `cse447-security`, and backend and frontend both start locally.

### Phase 1: Crypto library from scratch (L, the most important phase)

Build bottom-up and **test each file against published test vectors before moving on**. The values are listed in the explanation doc, Appendix A.

- [ ] **1.1 `encoding.js`, `bigint.js`:** bytes⇄BigInt (big-endian), `modPow` (square-and-multiply), `modInv` (extended Euclid), `gcd`.
- [ ] **1.2 `random.js`:** `randomBigIntBelow(n)` by rejection sampling. Never use `Math.random()` for anything security-related.
- [ ] **1.3 `sha256.js`:** padding, message schedule, 64 rounds. Test: `SHA-256("abc")`, `SHA-256("")`, and a 1,000,000 × "a" input.
- [ ] **1.4 `hmac.js`:** RFC 2104 construction (ipad 0x36, opad 0x5c, 64-byte block). Test: RFC 4231 test cases.
- [ ] **1.5 `pbkdf2.js`:** Test: RFC 7914 §11 vectors (`"passwd"`/`"salt"`, c = 1, and `"Password"`/`"NaCl"`, c = 80,000, both with a 64-byte output), plus the `"password"`/`"salt"` vectors in Appendix A.
- [ ] **1.6 `sha1.js`:** only for TOTP. Test: `SHA-1("abc")`.
- [ ] **1.7 `prime.js`:** trial division by small primes, then Miller–Rabin (40 rounds); `generatePrime(1024)` forces the top two bits and the low bit to 1.
- [ ] **1.8 `rsa.js`:**
  - `generateKeyPair(2048)`: p ≠ q, gcd(e, φ) = 1, d = e⁻¹ mod φ, plus CRT values dP, dQ, qInv.
  - `oaepEncode`/`oaepDecode` with MGF1-SHA-256 (label = empty). Decode errors must all look the same (no "which check failed" message).
  - `encrypt(bytes)` splits input into ≤190-byte chunks and concatenates the 256-byte ciphertext blocks. `decrypt` reverses it using CRT.
- [ ] **1.9 `ecc.js`:**
  - secp256k1 constants (p, n, G).
  - Field arithmetic mod p, point addition/doubling in Jacobian coordinates.
  - Scalar multiplication with a Montgomery ladder (same operations for every bit).
  - `isOnCurve` check on every decoded point; compressed encoding (33 bytes).
  - Square root via r^((p+1)/4), valid because p ≡ 3 (mod 4).
- [ ] **1.10 `elgamal.js`:**
  - Pad the message bytes (append `0x80`, then zeros up to a multiple of 30).
  - For each 30-byte chunk m: find a point with x = 256·m + j, j = 0..255.
  - Pick a **fresh** random k, output C1 = kG and C2 = M + kQ.
  - Decrypt: M = C2 − d·C1, then m = x ≫ 8.
- [ ] **1.11 `constantTime.js`:** XOR-accumulate comparison, used for every MAC, hash and OTP check.
- [ ] **1.12 Cross-check tests** (test files only):
  - Encrypt with our RSA-OAEP, decrypt with Node's `crypto.privateDecrypt({oaepHash:'sha256'})`, and the reverse direction.
  - Check that our secp256k1 public key equals Node's `createECDH('secp256k1')` output for the same private key.
  - Compare our SHA-256/HMAC/PBKDF2 against Node on 1,000 random inputs.

**Done when:** `npm run test:crypto` passes: all known-answer tests, the cross-checks, and round-trip tests with empty strings, 1-byte inputs, exact chunk boundaries (30, 60, 190, 380 bytes), Bangla UTF-8 text and emoji.

> Chunk **bytes, not characters**. A Bangla character is 3 bytes in UTF-8, so one 190-byte RSA block holds about 63 Bangla characters. Split the bytes, encrypt, and join the bytes back together before decoding UTF-8.

### Phase 2: Key Management Module (M)

**Key hierarchy:**

```
KMS_ROOT_KEY (env only, secp256k1 private key)        ← root of trust, never stored in DB
   └─ wraps (EC-ElGamal) →  CryptoKey documents in MongoDB:
        ecc-pii-vN        secp256k1 key pair      → user identity/contact fields
        rsa-content-vN    RSA-2048 key pair       → all content
        hmac-mac-vN       32-byte HMAC key        → integrity tags
        hmac-bidx-vN      32-byte HMAC key        → blind index / search tokens
        hmac-session-vN   32-byte HMAC key        → session tokens, OTP and CSRF hashes
```

- [ ] **Model `CryptoKey`:** `kid`, `purpose`, `algorithm`, `version`, `status` (`active` | `decrypt-only` | `destroyed`), `publicKey` (plain text: it's public), `wrappedSecret` (private key or HMAC key, EC-ElGamal-encrypted under the root key), `fingerprint` (SHA-256 of the public key), `createdAt`/`activatedAt`/`retiredAt`/`destroyedAt`, `recordMac`.
- [ ] **`recordMac`** = HMAC over the whole key record, using a key derived from the root key. This stops an attacker with DB write access from **swapping in their own public key** so that new data gets encrypted to them.
- [ ] **Generation:** `scripts/generate-root-key.js` prints a new root key once; you copy it into `.env` and into Render's environment settings. `scripts/init-kms.js` creates v1 of each data key.
- [ ] **Storage:** only wrapped secrets in the DB; private keys are unwrapped in memory only, cached for at most 10 minutes, and never logged or returned by any API.
- [ ] **Distribution:**
  - Internal: `kms.getEncryptionKey(purpose)` returns the active public key, and `kms.getDecryptionKey(kid)` returns the unwrapped private key to the crypto layer only.
  - External: `GET /api/keys/public` publishes the active public keys and their fingerprints, shown on the frontend Security page.
  - Server instances: each gets the root key through the environment and loads wrapped data keys from the DB.
- [ ] **Rotation** (`kms/rotation.js`):
  1. Generate v(N+1) and mark it `active`; the old key becomes `decrypt-only`.
  2. A background re-encryption job walks every collection in batches, re-encrypting any value whose `kid` is old (decrypt, encrypt with the new key, compute a new tag). It is resumable and safe to run twice.
  3. When no value references the old `kid`, delete its `wrappedSecret` and mark it `destroyed`.
  4. Write an audit log entry for each step.
  - Triggers: admin button (Phase 8) or a `node-cron` schedule (already a dependency), e.g. every 90 days.
- [ ] **Root key rotation:** with `KMS_ROOT_KEY_NEXT` set, re-wrap every `CryptoKey` (only a handful of records, not all data), then swap the env vars.

**Done when:** `npm run kms:init` creates the keys. The DB shows only `kk1.ecg.root…` wrapped secrets. Editing one byte of a key record makes the server refuse to start with an integrity error.

> **Back up `KMS_ROOT_KEY` offline** (password manager). If you lose it, every encrypted record is gone for good. Use different root keys for development and production.

### Phase 3: Password hashing with salt (S)

- [ ] `security/passwords.js`:
  - `hashPassword(pw)` → `pbkdf2_sha256$310000$<salt b64>$<hash b64>`, with a 16-byte random salt per user.
  - `verifyPassword(pw, stored)` recomputes the hash with the stored salt and iteration count, then compares in constant time.
  - Optional pepper: `PASSWORD_PEPPER` in env, applied as HMAC(pepper, password) before PBKDF2.
- [ ] Use it in `signup`, `login` and `changePassword` ([authController.js](backend/controllers/authController.js)). `changePassword` must also verify the old password and revoke other sessions (Phase 7).
- [ ] Password policy, checked on the plain text in the controller: at least 8 characters, letters and digits, not equal to the email. The schema's `minlength: 6` only ever checked the hash, so remove it.
- [ ] Remove `bcryptjs` from [backend/package.json](backend/package.json). On a fresh DB there are no bcrypt hashes to migrate. If you migrate old users, see Phase 11.

**Done when:** a new user's `password` field starts with `pbkdf2_sha256$`, two users with the same password have different hashes, and login works.

### Phase 4: Encrypted registration and user information + blind index (M)

- [ ] **`User` schema** ([User.js](backend/models/User.js)):
  - Remove `lowercase`, `trim` and `match` from `email`, and `trim` from `name`. They would run on the ciphertext and corrupt it.
  - Add `emailIndex: { type: String, unique: true }` and drop the old `email_1` index in MongoDB.
  - Add `twoFactor { method, totpSecret, totpLastStep, backupCodes[], enabledAt }` and `failedLogins`, `lockedUntil`.
- [ ] **Blind index** (`security/blindIndex.js`): `emailIndex = HMAC(bidxKey, lowercase(trim(email)))`. Signup checks for duplicates and login finds the user **by `emailIndex`**, never by `email`.
- [ ] **Signup:**
  1. Validate the plain-text input first (email format, name length, role ∈ {buyer, seller}, password policy).
  2. Add an optional **phone** field (the brief mentions "contact info").
  3. Compute `emailIndex`, hash the password (Phase 3), then save. The encryption plugin (Phase 5) encrypts name, email and phone **before the document reaches MongoDB**.
  4. Don't hand out a session yet; continue to 2FA (Phase 6).
- [ ] **Everything that reads `user.email`** (email service, notification helper) gets plain text back from the plugin. Exception: queries using `.lean()` skip document hooks. There are **7 `.lean()` calls** in the controllers, utils and sockets; audit each one.
- [ ] Limit `populate()`: never send another user's `email` to the browser. Several feed populates ask for `'name email profile.avatar'`; drop `email` from them.

**Done when:** after signing up, MongoDB Compass shows `kk1.ecg.ecc-pii-1…` for name, email and phone; login works; signing up twice with the same email (in any letter case) is rejected.

### Phase 5: Encrypt all content (RSA) + HMAC integrity everywhere (L)

- [ ] **`security/fieldCrypto.js`:** `encryptField(value, {alg, purpose, collection, docId, path})` → `kk1…` string; `decryptField(str, context)` **verifies the HMAC first**, then decrypts. If the tag is wrong, it throws `IntegrityError` and never decrypts.
- [ ] **Mongoose plugin `encryptedFields`.** Usage:
  ```js
  feedSchema.plugin(encryptedFields, { collection: 'feeds', fields: { body: 'rsa' } });
  commentSchema.plugin(encryptedFields, { collection: 'feeds.comment', fields: { body: 'rsa' } });
  userSchema.plugin(encryptedFields, { collection: 'users', fields: {
    name: 'ecg', email: 'ecg', 'profile.name': 'ecg', 'profile.phone': 'ecg', 'profile.location': 'ecg',
    'profile.website': 'ecg', 'profile.companyName': 'ecg', 'twoFactor.totpSecret': 'ecg',
    'profile.bio': 'rsa' /* + experience/education sub-schemas */ } });
  ```
  - `pre('save')`: encrypt each listed path that is new or modified, after validation (validators see plain text). `_id` already exists before the first save, so the context binding works.
  - `post('init')` and `post('save')`: decrypt in place, then `unmarkModified(path)`, so a later `save()` only re-encrypts fields the controller actually changed, and responses never contain ciphertext.
  - On `IntegrityError`: set the field to `null`, record it in `doc.$locals.integrityErrors`, write an `integrity.violation` audit entry, and let the API show "⚠ This content failed its integrity check".
- [ ] **Apply the plugin** to: User, Feed (+ comment sub-schema), Job (+ applicants), Gig (+ packages), Proposal, Message, Conversation (`lastMessage.text`), Review, Order, Meeting, Notification. See the table in §3.2.
- [ ] **Updates that skip hooks.** There are 44 `findByIdAndUpdate`/`findOneAndUpdate`/`updateOne`/`updateMany` calls. Most only touch plain fields (status, counts), which is fine. Any call that **writes an encrypted field** must be refactored to load → change → `save()`. Known cases: `updateProfile` in [authController.js](backend/controllers/authController.js), and the chat controller/socket updating `Conversation.lastMessage`.
- [ ] **Search** ([searchController.js](backend/controllers/searchController.js)) can't run `$regex` on ciphertext. Replace it with **blind search tokens**:
  - On save, `searchTokens = [HMAC(bidxKey, word) for each distinct lowercase word in title/name]`.
  - On search, HMAC each query word and query `{ searchTokens: { $all: [...] } }`.
  - Remove search-by-email.
  - Category/skills filters keep working because those fields stay plain.
- [ ] **Performance:** list pages (jobs, gigs) should not decrypt full descriptions. Store an encrypted `summary` (≤190 bytes = one RSA block) for list views, decrypt the full `description` only on detail pages, and keep feed pagination (already 10 per page).
- [ ] **Extra MAC demo (recommended):** `wallet.mac = HMAC(macKey, userId‖balance‖currency‖walletVersion)`.
  - Route every balance change through one `walletService.adjust(userId, delta)`. It verifies the MAC first, updates atomically with `findOneAndUpdate({ _id, 'wallet.version': v })`, and writes the new MAC.
  - A balance edited directly in the DB is then detected and the wallet frozen.

**Done when:** creating and editing a post, job, gig, message or review stores only `kk1.rsa…` values. The UI still shows plain text. Changing one character of a ciphertext in Compass produces the integrity warning and an audit entry.

### Phase 6: Two-step authentication at login (M)

> **Email delivery in production:** Render's free tier blocks SMTP. For email OTP on the deployed site, either switch `emailService.js` to an HTTP email API (e.g. Brevo or Resend) or run the email-OTP demo locally. **TOTP (Google Authenticator) needs no email at all**, which is why it should be the main second factor.

**New login flow:**

```
POST /api/auth/login        {email, password, turnstileToken}
   → password OK → 200 {mfaRequired: true, challengeId, method: "totp" | "email"}   (no session yet)
POST /api/auth/2fa/verify   {challengeId, code}
   → code OK     → session cookie set (Phase 7), 200 {user}
POST /api/auth/2fa/resend   {challengeId}           (email method only, rate-limited)
```

- [ ] **Model `AuthChallenge`:** `userId`, `method`, `codeHash = HMAC(sessionKey, challengeId‖code)`, `expiresAt` (with a TTL index), `attempts`, `consumedAt`, `uaHash`.
- [ ] **6A Email OTP** (default until TOTP is enabled): the code comes from `crypto.randomInt(0, 1_000_000)` and is zero-padded to 6 digits. Valid 5 minutes, max 5 attempts, single use.
- [ ] **6B TOTP / Google Authenticator** (`security/totp.js`, RFC 6238):
  - `POST /api/auth/2fa/totp/setup` (logged in, password re-entered): create a 20-byte secret and return the `otpauth://totp/KAAJ%20KAAM:<label>?secret=<BASE32>&issuer=KAAJ%20KAAM` URI. The frontend draws it as a QR code with `qrcode.react` (QR is encoding, not crypto).
  - `POST /api/auth/2fa/totp/enable {code}`: confirm the first code, store the secret **ECC-encrypted**, and issue **10 backup codes** (shown once, stored HMAC-hashed, single use).
  - `POST /api/auth/2fa/totp/disable {password, code}`.
  - Verification accepts steps t−1, t and t+1 and rejects any step ≤ `totpLastStep` (no replay).
- [ ] **Admins must use TOTP** (enforced at login).
- [ ] **Fix the money OTPs** (deposit, payment, withdrawal): use the shared `otp.js` (secure random, HMAC-hashed, 5 attempts). The withdrawal controller currently allows unlimited guesses.

**Done when:** login is impossible without the second factor; a Google Authenticator code works and can't be used twice; 5 wrong codes kill the challenge.

### Phase 7: Secure session management (M)

Replace the 7-day JWT in `localStorage` with **server-side sessions**. This also removes `jsonwebtoken`.

- [ ] **Model `Session`:** `userId`, `tokenHash = HMAC(sessionKey, token)`, `createdAt`, `lastSeenAt`, `idleExpiresAt` (+30 min), `absoluteExpiresAt` (+12 h, TTL index), `uaHash`, `ipPrefix` (logged, not enforced), `mfaAt`, `revokedAt`, `revokeReason`.
- [ ] **Issue** after successful 2FA: a 32-byte random token → cookie `kk_sid`; `HttpOnly; Secure; SameSite=Strict; Path=/`; production name `__Host-kk_sid`.
  - The **DB stores only the HMAC** of the token, so a leaked session table can't be replayed.
  - **Always create a new token** at login, after 2FA, after a password change and after a role change (prevents session fixation).
- [ ] **Keep the middleware name `protect`** ([middleware/auth.js](backend/middleware/auth.js)) so the routes don't change. It now:
  1. Reads the cookie and looks up the session by HMAC.
  2. Checks the idle and absolute expiry, the revocation flag and the UA hash.
  3. Loads the user **fresh** (so role changes and suspensions apply immediately).
  4. Sets `req.user = { id, role, sessionId }`.
  5. Pushes the idle expiry forward at most once a minute.
- [ ] **CSRF:** SameSite=Strict, plus a header `X-CSRF-Token` = HMAC(sessionKey, token‖"csrf") required on POST/PUT/PATCH/DELETE. It's returned at login and kept in memory on the client.
- [ ] **Endpoints:** `POST /api/auth/logout` (revokes on the server), `POST /api/auth/logout-all`, `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id`, `GET /api/auth/me`.
- [ ] **Same-origin cookies.** Netlify already proxies `/api/*` to Render ([netlify.toml](netlify.toml)), and Vite already proxies `/api` to `localhost:8080` ([vite.config.js](frontend/vite.config.js)). So set the frontend `baseURL` to **`/api`** and `withCredentials: true`; the cookie is then first-party. On Render, set `app.set('trust proxy', …)` correctly so `req.ip` and rate limiting see the real client.
- [ ] **Socket.IO** can't go through the Netlify proxy (it doesn't proxy WebSockets), so:
  - Add `GET /api/auth/socket-ticket`: a 60-second, single-use random ticket (stored HMAC-hashed).
  - The client connects with `io(url, { auth: { ticket } })`.
  - The server verifies it in `io.use(...)` and sets `socket.userId` from the session. **Ignore `query.userId` and the `user_online` payload.**
  - `join_conversation` checks that the user is a participant.
  - Logout disconnects that session's sockets.
- [ ] **Frontend:**
  - Delete the token from [utils/auth.js](frontend/src/utils/auth.js) and [api.js](frontend/src/api.js).
  - Add an `AuthContext` that calls `/api/auth/me` on load.
  - Keep user data in memory, not `localStorage`.
  - A 401 response redirects to `/login`.
- [ ] Remove `jsonwebtoken` and `JWT_SECRET` (including the startup check in [index.js](backend/index.js)).

**Done when:**
- DevTools shows an HttpOnly/Secure/SameSite cookie and nothing in `localStorage`.
- After logout, replaying the old cookie with `curl` returns 401.
- "Sign out all devices" works.
- A socket opened with someone else's `userId` gets nothing.

### Phase 8: RBAC, admin console, audit log (M)

- [ ] **`security/permissions.js`**, a single matrix:

| Permission | buyer | seller | admin |
|---|:-:|:-:|:-:|
| Read public jobs, gigs, feed, profiles | ✅ | ✅ | ✅ |
| Create job post | ✅ | — | — |
| Create gig | — | ✅ | — |
| Create feed post / comment, chat | ✅ | ✅ | ✅ |
| Edit/delete **own** content | ✅ | ✅ | ✅ |
| Delete **any** content | — | — | ✅ |
| Wallet: deposit / pay / withdraw | ✅ | ✅ | — (separation of duties) |
| List users, suspend/unsuspend, force logout | — | — | ✅ |
| Review reports | — | — | ✅ |
| Read audit log, integrity alerts | — | — | ✅ |
| View key status / **rotate keys** | — | — | ✅ (+ TOTP within the last 10 min) |
| Encryption Inspector (ciphertext vs plain text) | — | — | ✅ |

- [ ] `authorize('permission')` middleware, plus an ownership helper `assertOwnerOr(req.user, ownerId, 'content:delete:any')`. It replaces the hand-written checks in the feed, job and gig controllers.
- [ ] **No admin self-signup** (keep the buyer/seller restriction). Admins are created only with `npm run admin:create` on the server (CLI prompt) and must enable TOTP at first login.
- [ ] **Enforce `isSuspended` / `isActive`** at login and in `protect`. Suspending a user revokes all their sessions.
- [ ] **`routes/admin.js`:**
  - `GET /stats`; `GET /users` (paginated, decrypted names, **masked** emails like `ri***@gmail.com`); `PATCH /users/:id/suspend|unsuspend`; `POST /users/:id/revoke-sessions`.
  - `GET /reports`; `DELETE /content/:type/:id`.
  - `GET /audit` (with chain verification); `GET /integrity-alerts`.
  - `GET /keys`; `POST /keys/rotate` (step-up auth); `GET /inspector/:collection/:id`.
- [ ] **`AuditLog`:** `{at, actorId, action, target, result, ipHash, prev, tag}` with `tag = HMAC(macKey, prev‖entry)`. Each entry is chained to the previous one, so deleting or editing an entry breaks the chain, and the admin page shows ✅ or ❌. Log: logins (success/fail), 2FA, password changes, session revocations, admin actions, key lifecycle, integrity violations.

**Done when:** a regular user calling `/api/admin/users` gets **403**; an admin without a recent TOTP can't rotate keys; editing an audit entry in Compass turns the chain ❌.

### Phase 9: Hardening (S–M)

- [ ] `express-rate-limit`:
  - Login: 5 per 15 min per IP + emailIndex. 2FA verify: 5 per challenge. Signup: 10 per hour per IP. OTP resend: 3 per 10 min.
  - Progressive lockout: `lockedUntil` doubles after each 5 failures.
- [ ] One generic error, **"Invalid email or password"**, for both an unknown user and a wrong password. Run the password hash even when the user doesn't exist, so response timing doesn't reveal valid emails.
- [ ] `mongoose.set('sanitizeFilter', true)`, and check that every ID/email/code input is a `string`.
- [ ] Escape regex for any remaining text filter; cap input lengths.
- [ ] `helmet` on the backend (CSP, HSTS, no-sniff, frame-deny), and a Netlify `_headers` file for the frontend.
- [ ] Generic 500 responses in production (log details on the server only). **Never log request bodies, plain-text PII, OTPs, tokens or keys.**
- [ ] Remove the debug `console.log` calls from [api.js](frontend/src/api.js) and [socket.js](frontend/src/socket.js); set `build.sourcemap: false`.

### Phase 10: Full UI upgrade (L, can run in parallel with Phases 4–9)

The site was first built for an earlier course. For CSE447 the redesign should **look polished and make the security visible**.

- [ ] **10.1 Foundations:**
  - Design tokens in [tailwind.config.js](frontend/tailwind.config.js): brand palette, semantic colors (success/warning/danger/info), radius, shadow and spacing scale, and optionally a dark mode via the `class` strategy.
  - Shared components in `src/components/ui/`: `Button`, `Input`, `PasswordInput` (show/hide + strength meter), `OtpInput` (6 boxes, paste support, auto-advance), `Card`, `Badge`, `Modal`, `Table`, `Tabs`, `Skeleton`, `EmptyState`, `SecurityBadge` (e.g. "🔒 Encrypted · RSA-2048").
  - **Pick one toast system:** the app has both `react-toastify` and a custom `Toast.jsx`.
- [ ] **10.2 Layout and navigation:**
  - Split [Navbar.jsx](frontend/src/components/Navbar.jsx) (887 lines) into `Navbar`, `UserMenu`, `MobileMenu`, `NotificationBell`.
  - `AppShell`, a footer with *"CSE447 Lab Project · Group: Afia Tasnim, Mobushir Ahmed, Abdullah Al Rifat"*.
  - Route guards (`ProtectedRoute`, `RoleRoute`, `GuestRoute`), 403/404 pages, lazy-loaded routes.
- [ ] **10.3 Auth screens:**
  - Login step 1 → step 2 "Enter the 6-digit code" (`OtpInput`, resend countdown, "use a backup code").
  - Signup with phone, password rules, a live strength meter, Turnstile.
  - 2FA setup wizard: QR code → manual key → confirm code → download backup codes.
- [ ] **10.4 Security settings** (extend [Settings.jsx](frontend/src/components/Settings.jsx)): change password, two-step verification, **active sessions** (device, last active, "sign out" / "sign out everywhere"), recent login activity, and the existing notification preferences.
- [ ] **10.5 Admin console `/admin/*`:** Overview, Users, Reports, Content moderation, **Audit log** (chain ✅/❌), **Key management** (kid, algorithm, status, created, fingerprint, *Rotate*), **Integrity alerts**, and the **Encryption Inspector** (raw DB value next to decrypted value with MAC status; the best screen for the demo).
- [ ] **10.6 Restyle every existing page** with the new components: Home (add a "How we protect your data" section), Jobs, Gigs, GigDetails, PostJob, CreateGig, Feed (composer, edit in place), Profile, both Dashboards, Messages/Chat, Orders, and the Payment/Withdrawal/AddMoney modals (all using `OtpInput`).
  - Break up [Profile.jsx](frontend/src/components/Profile.jsx) (1,468 lines) and [ChatWindow.jsx](frontend/src/components/ChatWindow.jsx) (914 lines) into smaller components.
- [ ] **10.7 Public "Security" page:** plain-language explanation of RSA/ECC/HMAC/2FA and the live public-key fingerprints from `GET /api/keys/public`.
- [ ] **10.8 Quality pass:** test at 360 / 768 / 1280 px widths; visible keyboard focus; labels on every input; WCAG AA contrast; skeleton loaders (decryption adds a little latency).

### Phase 11: Migration, testing, deployment, demo prep (M)

- [ ] **Data:** start with the fresh `kaajkaam_cse447` DB and `scripts/seed-demo.js` (demo buyer, seller and admin; a few posts, jobs, gigs and messages).
  - To keep old data instead: `scripts/migrate-encrypt.js` encrypts plain-text fields in place (idempotent; skips values starting with `kk1.`). Old bcrypt users either reset their password or are re-hashed with PBKDF2 at their next successful login, the only time the plain password is available.
- [ ] **Tests** (jest, supertest and mongodb-memory-server are already devDependencies):
  - Crypto known-answer tests.
  - Signup → login → 2FA → session → logout.
  - RBAC 403s; tamper detection; cut-and-paste detection; rotation (old data readable, then re-encrypted).
  - Fix the existing 4 test files for the new session auth.
- [ ] **Deployment (Render):**
  - Add `KMS_ROOT_KEY`, `PBKDF2_ITERATIONS`, `PASSWORD_PEPPER` (optional), and the email API key if used. Remove `JWT_SECRET`.
  - Run `kms:init` and `admin:create` once.
  - Free instances sleep and take about 50 s to wake: **open the site 2 minutes before the demo.**
- [ ] **Rehearse** the demo script in the explanation doc (§19), twice, with Compass open. Every member should be able to answer the viva questions in §20.

---

## 5. Requirement → implementation → demo evidence

| Requirement | Implemented in | Show this in the demo |
|---|---|---|
| Login and Registration | Phases 3, 4, 6, 7 | Register → login → 2FA → dashboard |
| User info encrypted on registration | Phase 4 (EC-ElGamal) | Compass: `name`/`email`/`phone` are `kk1.ecg…` |
| Passwords hashed + salted | Phase 3 (PBKDF2) | Two users with the same password → different `pbkdf2_sha256$…` values |
| Two-step authentication | Phase 6 | Google Authenticator code; wrong code ×5 → challenge dead |
| Key Management Module | Phase 2 | Admin → Keys: versions, fingerprints, rotate, re-encryption progress |
| Posts/profiles auto encrypt/decrypt | Phase 5 | Create/edit a post and profile → UI plain, DB `kk1.rsa…` |
| All critical data encrypted | Phases 2, 4, 5 | `npm run demo:dump` prints the DB as an attacker sees it |
| MAC integrity | Phase 5 (HMAC-SHA256) | Edit one character in Compass → "integrity check failed" + audit entry |
| Asymmetric only | Phases 1, 2 | Code walkthrough: no AES, no ECIES; `package.json` has no crypto libraries |
| Two different algorithms | §3.2 | Inspector shows `ecg` on user info, `rsa` on content |
| RBAC | Phase 8 | User → `/api/admin/users` = 403; admin console works |
| Secure sessions | Phase 7 | HttpOnly cookie, server-side logout, replay after logout = 401, socket impersonation fails |
| From scratch | Phase 1 | `backend/crypto/` + known-answer tests passing |

## 6. Suggested split across the three members

| Member | Phases | Why together |
|---|---|---|
| A | 1, 2 (crypto library + KMS) | One person owns all the math; everyone else calls `fieldCrypto` / `kms` |
| B | 3, 6, 7, 8, 9 (auth, 2FA, sessions, RBAC, hardening) | All the auth middleware and flows |
| C | 4, 5, 10 (data encryption integration + UI) | Touches every model and every page |
| All | 11 + learning the explanation doc | Everyone must be able to answer viva questions on every part |

**Dependencies:**
- Can start on day one: Phase 8's permission matrix, `authorize()` middleware and admin routes, Phase 9, and Phase 10.
- Phases 3 and 7 need only SHA-256, HMAC and PBKDF2 (steps 1.3–1.5), so build those first.
- Phases 4, 5 and 6 need all of Phases 1 and 2.

## 7. Gotchas checklist

1. `lowercase`, `trim`, `match`, `minlength` on an encrypted field run **on the ciphertext**. Remove them and validate in the controller or a `pre('validate')` hook.
2. You can't put a unique index, sort, range query or `$regex` on an encrypted field. Use the blind index or search tokens.
3. `findByIdAndUpdate`, `updateOne`, `updateMany`, `.lean()` and `aggregate()` **skip document hooks**: no encryption on write, no decryption on read.
4. `BigInt` can't go into JSON directly. Store keys and points as hex or base64url.
5. Our `BigInt` math is **not constant-time** (timing side channels). That's acceptable for a lab; say so in the report.
6. Never reuse the EC-ElGamal random k, and never skip OAEP ("textbook RSA").
7. Check the HMAC **before** decrypting, and compare tags in constant time.
8. Lose `KMS_ROOT_KEY` and you lose the data. Back it up, and never commit it.
9. Render free tier: no SMTP, cold starts, a slower CPU (re-measure PBKDF2 there).
10. Netlify doesn't proxy WebSockets, which is why the socket ticket exists.
11. `Conversation.lastMessage.text` and `Notification.message` are **copies** of message content. Encrypt them too, or the encryption of `Message.text` is pointless.
