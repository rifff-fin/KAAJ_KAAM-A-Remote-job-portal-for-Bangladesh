# KAAJ KAAM — CSE447 Security Explained

**Every encryption, decryption, hashing and protection technique in the project, explained for the lab demo and viva**

**Course:** CSE447 Cryptography and Cryptanalysis, BRAC University (Fall 2026)
**Group:** Afia Tasnim (23301678) · Mobushir Ahmed (22201598) · Abdullah Al Rifat (22201979)

This document explains how and why the security of KAAJ KAAM works. The code is in `backend/crypto`, `backend/kms` and `backend/security`.

**How to read it:**
- Part A gives the background.
- Part B explains each algorithm, with small worked examples you can redo by hand.
- Part C shows how the website uses the algorithms.
- Part D is for the demo day: walkthroughs, a demo script, viva questions and honest limitations.

---

## Contents

- **Part A: Foundations**
  1. [What we are defending against](#1-what-we-are-defending-against)
  2. [Encoding vs hashing vs MAC vs encryption](#2-encoding-vs-hashing-vs-mac-vs-encryption)
  3. [The "asymmetric only, from scratch" rules](#3-the-asymmetric-only-from-scratch-rules)
  4. [The number theory we need](#4-the-number-theory-we-need)
- **Part B: The algorithms**
  5. [SHA-256](#5-sha-256)
  6. [HMAC-SHA256](#6-hmac-sha256-our-mac)
  7. [Password hashing: salt + PBKDF2](#7-password-hashing-salt--pbkdf2)
  8. [RSA with OAEP](#8-rsa-with-oaep)
  9. [Elliptic curves and EC-ElGamal](#9-elliptic-curves-and-ec-elgamal)
  10. [Which algorithm protects what, and why](#10-which-algorithm-protects-what-and-why)
- **Part C: How the website uses them**
  11. [Encrypt-then-MAC: how a protected value is stored](#11-encrypt-then-mac-how-a-protected-value-is-stored)
  12. [Blind indexes: login and search without decrypting](#12-blind-indexes-login-and-search-without-decrypting)
  13. [The Key Management Module](#13-the-key-management-module)
  14. [Two-step authentication](#14-two-step-authentication)
  15. [Secure session management](#15-secure-session-management)
  16. [Role-Based Access Control and the audit log](#16-role-based-access-control-and-the-audit-log)
  17. [Other defences](#17-other-defences)
- **Part D: Demo day**
  18. [End-to-end walkthroughs](#18-end-to-end-walkthroughs)
  19. [Lab demonstration script](#19-lab-demonstration-script)
  20. [Viva questions and answers](#20-viva-questions-and-answers)
  21. [Honest limitations](#21-honest-limitations)
- [Appendix A: Test vectors](#appendix-a-test-vectors) · [Appendix B: Glossary](#appendix-b-glossary)

---

# Part A: Foundations

## 1. What we are defending against

Security only means something against a stated attacker. Ours:

| Attacker | What they can do | Our defence |
|---|---|---|
| **Database thief** | Gets a full copy of MongoDB (leaked backup, stolen credentials) | Everything critical is encrypted with RSA or ECC; passwords are salted PBKDF2 hashes; the keys that could decrypt are themselves encrypted under a root key that **is not in the database** |
| **Database tamperer** | Can *change* records (edit a post, swap a key) | Every encrypted value carries an **HMAC tag**. Any change to it is detected |
| **Password guesser** | Tries many passwords online, or cracks stolen hashes offline | Rate limits + lockout online; salt + 310,000 PBKDF2 iterations offline; **2FA** means a correct password alone is not enough |
| **Session hijacker** | Steals or guesses a login token (XSS, sniffing, a shared computer) | Random 256-bit tokens in **HttpOnly, Secure, SameSite** cookies, stored hashed, with idle/absolute timeouts, server-side logout and authenticated sockets |
| **Malicious regular user** | Calls admin APIs or edits someone else's post | **RBAC** permission checks on every admin route + ownership checks on users' data |

What we do **not** claim to stop: an attacker who fully controls the running server (it holds the keys while running), or a user whose phone and password are both stolen. See [§21](#21-honest-limitations).

## 2. Encoding vs hashing vs MAC vs encryption

These four get confused in vivas all the time:

| Technique | Needs a key? | Reversible? | Gives you | Our examples |
|---|---|---|---|---|
| **Encoding** | No | Yes, by anyone | A format change only. **No security** | Base64url, Base32, UTF-8, QR codes |
| **Hashing** | No | No (one-way) | A fixed-size fingerprint | SHA-256, SHA-1 |
| **MAC** | Yes, a secret key | No | **Integrity + authenticity**: "this data was not changed, and was made by someone with the key" | HMAC-SHA256 |
| **Encryption** | Yes | Yes, with the right key | **Confidentiality**: only the key holder can read it | RSA-OAEP, EC-ElGamal |

A **password hash** is hashing made deliberately slow and salted (PBKDF2).

## 3. The "asymmetric only, from scratch" rules

**The brief says:** use only asymmetric encryption (RSA, ECC); symmetric encryption is not allowed; implement all encryption algorithms from scratch, without built-in or framework crypto.

**What this rules out, and how we comply:**

| Ruled out | Why it's tempting | What we do instead |
|---|---|---|
| AES, DES, ChaCha20 | Normal for bulk data | RSA-OAEP and EC-ElGamal encrypt the data directly, in chunks |
| **Hybrid encryption** (RSA or ECDH wraps an AES key) | How real systems handle big data | Not allowed: the bulk cipher would be AES. We encrypt chunk by chunk with the asymmetric scheme itself |
| **ECIES** | The "standard" way to encrypt with ECC | ECIES = ECDH + KDF + **AES** + MAC, so it contains symmetric encryption. We use **EC-ElGamal**, which encrypts message points directly |
| **CBC-MAC** | Named in the brief | CBC-MAC is built from a block cipher such as AES (symmetric). We use **HMAC**, the other option the brief names |
| `bcryptjs`, `jsonwebtoken`, Node `crypto.publicEncrypt` | One line of code | Not from scratch. Replaced by our own PBKDF2, server-side sessions, and our own RSA/ECC |

**What is *not* symmetric encryption** (so it's allowed):
- **HMAC and hash functions:** they hide nothing; a MAC is an integrity tag, and the brief requires one.
- **OAEP's mask:** OAEP is the padding step *inside* the RSA-OAEP standard. There is no shared secret key; see [§8.4](#84-why-raw-textbook-rsa-is-unsafe-and-how-oaep-fixes-it).
- **HTTPS/TLS:** it does use AES internally, but it's transport protection provided by Netlify/Render, not how *our system* encrypts and stores data.

**From scratch** means `backend/crypto/` contains our own SHA-256, SHA-1, HMAC, PBKDF2, Miller–Rabin, RSA-OAEP, secp256k1 arithmetic and EC-ElGamal. From the platform we use only `BigInt` arithmetic and the operating system's secure random generator (`crypto.randomBytes` / `crypto.randomInt`). A random generator is not an encryption algorithm. Node's own crypto functions appear **only in test files**, to prove our outputs are correct.

## 4. The number theory we need

### 4.1 Modular arithmetic

`a mod n` is the remainder after dividing by n. All RSA and ECC arithmetic happens "mod n" (or "mod p"), so numbers never grow beyond the modulus. Example: 17 mod 5 = 2.

The **modular inverse** of a mod n is the number x with a·x ≡ 1 (mod n). It exists only when gcd(a, n) = 1.

### 4.2 Fast exponentiation (square-and-multiply)

RSA needs numbers like 65¹⁷ mod 3233, and real exponents have 2048 bits. Multiplying 65 by itself 17 times is fine, but 2²⁰⁴⁸ times is impossible. Instead, write the exponent in binary and keep squaring.

17 = 10001₂ = 16 + 1, so 65¹⁷ = 65¹⁶ · 65¹:

| Step | Value mod 3233 |
|---|---|
| 65¹ | 65 |
| 65² = 65² | 992 |
| 65⁴ = 992² | 1232 |
| 65⁸ = 1232² | 1547 |
| 65¹⁶ = 1547² | 789 |
| 65¹⁷ = 65¹⁶ · 65¹ = 789 · 65 | **2790** |

That's 4 squarings + 1 multiplication instead of 16 multiplications. A 2048-bit exponent needs at most about 4,096 multiplications. This is our `modPow`.

### 4.3 Extended Euclidean algorithm (finding inverses)

**Example:** find 17⁻¹ mod 3120 (we need it for the RSA example). Run Euclid:

```
3120 = 17·183 + 9
  17 =  9·1   + 8
   9 =  8·1   + 1
```

Then work backwards:

```
1 = 9 − 8
  = 9 − (17 − 9)            = 2·9 − 17
  = 2·(3120 − 17·183) − 17  = 2·3120 − 367·17
```

So 17 · (−367) ≡ 1 (mod 3120), and **17⁻¹ = −367 + 3120 = 2753**. Check: 17 · 2753 = 46801 = 15 · 3120 + 1 ✓. This is our `modInv`.

### 4.4 Finding large primes: Miller–Rabin

RSA needs two random 1024-bit primes. Testing by division is impossible at that size, so we use the **Miller–Rabin** probabilistic test:

1. Write n − 1 = 2ˢ · d with d odd.
2. Pick a random a. Compute x = aᵈ mod n.
3. If x = 1 or x = n − 1, this round passes. Otherwise square x up to s − 1 times; if it never becomes n − 1, **n is definitely composite**.
4. A composite n passes one round with probability at most ¼. After 40 rounds, at most 4⁻⁴⁰ = 2⁻⁸⁰.

**Example:** n = 221 (= 13 · 17, composite). n − 1 = 220 = 2² · 55.
- a = 137: 137⁵⁵ mod 221 = 188; 188² mod 221 = 205 ≠ 220. **Composite proven.**
- a = 174: 174⁵⁵ mod 221 = 47; 47² mod 221 = 220 = n − 1. Passes, so 174 is a "strong liar". That's why we use many random rounds.

`generatePrime(1024)` takes random 1024-bit odd numbers, with the top two bits set so p·q is exactly 2048 bits. It quickly rejects multiples of small primes, then runs Miller–Rabin with 40 rounds.

### 4.5 Secure randomness

Every security value comes from the OS cryptographic random generator: salts, OTPs, session tokens, RSA primes, OAEP seeds, the ECC k values and private keys.

**Never `Math.random()`.** In V8 (Node and Chrome), `Math.random` is xorshift128+. Its internal state can be recovered from a handful of outputs, after which every future value is predictable. The old payment OTP code used it, which made those OTPs guessable in principle. For a random number below n we use **rejection sampling**: draw random bytes and retry if the value is ≥ n. That keeps the result perfectly uniform.

---

# Part B: The algorithms

## 5. SHA-256

**What it is:** a cryptographic hash. Any input produces a 256-bit (32-byte) fingerprint.

**Required properties:**
- **Preimage resistance:** given a hash, you can't find an input that produces it.
- **Second-preimage resistance:** given one input, you can't find another with the same hash.
- **Collision resistance:** you can't find any two inputs with the same hash.

**How it works (Merkle–Damgård construction):**

1. **Padding:** append the bit `1` (byte 0x80), then zeros, until the length ≡ 448 (mod 512) bits. Then append the original length as a 64-bit big-endian number. The message is now a whole number of 512-bit blocks.
2. **Initial state:** eight 32-bit words H₀…H₇. They are the first 32 bits of the fractional parts of the square roots of the first 8 primes. These are "nothing-up-my-sleeve" constants.
3. **For each 512-bit block:**
   - **Message schedule:** split the block into 16 words W₀…W₁₅, then extend to 64 words: Wₜ = σ₁(Wₜ₋₂) + Wₜ₋₇ + σ₀(Wₜ₋₁₅) + Wₜ₋₁₆. The σ functions mix rotations and shifts.
   - **64 rounds** on working variables a…h. Each round uses the functions Ch (choose), Maj (majority), Σ₀ and Σ₁ (rotations), the round constant Kₜ (from the cube roots of the first 64 primes) and Wₜ.
   - Add the result into H₀…H₇.
4. **Output:** H₀‖H₁‖…‖H₇.

**Test:** SHA-256("abc") = `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`

**Where we use it:**
- Inside HMAC, and so inside PBKDF2 and the blind indexes.
- Inside OAEP (the label hash and MGF1).
- Public-key fingerprints.

**Weakness that matters to us: length extension.** If you know SHA-256(secret ‖ message) and the length, you can compute SHA-256(secret ‖ message ‖ padding ‖ extra) **without knowing the secret**. So "hash the key together with the data" is *not* a safe MAC. That's why HMAC exists.

## 6. HMAC-SHA256 (our MAC)

**Purpose:** prove data wasn't changed, and that whoever created it had the secret key.

**Construction (RFC 2104):**

```
K'   = key padded with zeros to 64 bytes   (if the key is longer than 64 bytes, K' = SHA-256(key) first)
HMAC(K, m) = SHA-256( (K' ⊕ opad) ‖ SHA-256( (K' ⊕ ipad) ‖ m ) )
ipad = 0x36 repeated 64 times,   opad = 0x5c repeated 64 times
```

The **outer hash** blocks length extension: the attacker never sees the inner hash, and the outer hash re-keys everything.

**Verifying a tag:** recompute it and compare with **constant-time comparison**. Compare every byte and accumulate the differences with XOR, never stopping early. A normal `===` returns at the first wrong byte, and that timing difference lets an attacker guess a tag one byte at a time.

**Test (RFC 4231, case 2):** key = "Jefe", data = "what do ya want for nothing?" → `5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843`

**Where we use HMAC (each with its own key, see [§13](#13-the-key-management-module)):**

| Use | Key | Message |
|---|---|---|
| Integrity tag on every encrypted value | `hmac-mac` | version, algorithm, key ID, location, ciphertext |
| Blind index for email, search tokens | `hmac-bidx` | normalised email / word |
| Session token storage, OTP and CSRF checks | `hmac-session` | token / code |
| Audit-log chain, key-record tags | derived from the root key | the record |
| Inside PBKDF2 (passwords) | the password | salt and previous block |
| Inside TOTP (HMAC-**SHA1**) | the user's TOTP secret | the time step |

**Why a separate key per purpose (key separation)?** If one purpose leaks its key, the others stay safe. And a value computed for one purpose (say, a search token) can never be passed off as another (an integrity tag).

## 7. Password hashing: salt + PBKDF2

**Why hash, not encrypt?** Nobody, including us, should ever be able to get a password back. Encryption is reversible with the key; hashing is not. At login we only need to check "does this match?".

**Why a plain SHA-256 of the password isn't enough:**
1. **Same password → same hash.** One crack reveals everyone using that password, and precomputed "rainbow tables" work.
2. **SHA-256 is fast** (we measured ~1.7 million compressions per second in pure JS; GPUs do billions). Fast is bad for passwords, because the attacker gets billions of guesses.

**Fix 1: salt.** Generate 16 random bytes per user and mix them in. Identical passwords now produce different hashes, rainbow tables are useless, and every hash must be attacked separately. The salt isn't secret; it's stored next to the hash.

**Fix 2: stretching with PBKDF2 (RFC 8018).** Repeat HMAC many times so each guess costs the attacker the same large amount of work.

```
U₁ = HMAC(password, salt ‖ 00 00 00 01)
U₂ = HMAC(password, U₁)
 …
U_c = HMAC(password, U_{c−1})
DK = U₁ ⊕ U₂ ⊕ … ⊕ U_c            (c = 310,000;  32-byte output = one block)
```

Every guess now costs 310,000 HMACs. We measured ~360 ms per login in our pure-JS implementation. That's harmless for one real login, but crushing for an attacker trying millions. OWASP currently recommends 600,000 iterations for PBKDF2-HMAC-SHA256. We chose 310,000 so logins stay quick on free hosting, and stored the count with each hash so it can be raised later.

**Implementation note:** the HMAC key (the password) never changes during the loop. So we hash the padded key blocks once and reuse those two states. Each iteration then costs exactly 2 SHA-256 compressions instead of 4.

**Optional pepper** (`PASSWORD_PEPPER`, off unless it is set): a secret value in the server environment (not the DB), applied as HMAC(pepper, password) before PBKDF2. A database thief then can't even begin cracking without also stealing the server's environment.

**Stored format** (illustrative values):

```
pbkdf2_sha256$310000$q8Zc0rT1x2YwJm5N4aB7tQ$Vt0Kq…base64…9sE
  algorithm   iterations   salt (16 bytes)      derived key (32 bytes)
```

**Login check:** split the stored string → recompute PBKDF2 with the stored salt and iteration count → constant-time compare.

**Test:** PBKDF2-HMAC-SHA256("password", "salt", c = 1, 32 bytes) = `120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b`

## 8. RSA with OAEP

### 8.1 Key generation

1. Generate two random 1024-bit primes p and q (Miller–Rabin), with p ≠ q.
2. n = p · q (2048 bits). This is the **modulus**.
3. φ(n) = (p − 1)(q − 1).
4. e = 65537, the public exponent. It's prime and has only two 1-bits, so encryption is fast. Check gcd(e, φ(n)) = 1.
5. d = e⁻¹ mod φ(n) (extended Euclid). This is the private exponent.
6. For fast decryption, precompute dP = d mod (p − 1), dQ = d mod (q − 1) and qInv = q⁻¹ mod p.

- **Public key:** (n, e). It can be shown to anyone.
- **Private key:** d (plus p, q, dP, dQ, qInv). Never stored unencrypted.

### 8.2 Encryption and decryption

```
Encrypt:  c = mᵉ mod n
Decrypt:  m = cᵈ mod n
```

**Why it works:** e·d ≡ 1 (mod φ(n)), so e·d = 1 + k·φ(n). By Euler's theorem m^φ(n) ≡ 1 (mod n) when gcd(m, n) = 1, so c^d = m^(ed) = m · (m^φ(n))^k ≡ m. (The CRT argument covers the rare m sharing a factor with n.)

**Why it's secure:** computing d needs φ(n), which needs p and q, which needs **factoring n**. No efficient classical algorithm can factor a 2048-bit n.

### 8.3 Worked example (by hand)

| | Value |
|---|---|
| p, q | 61, 53 |
| n = p·q | 3233 |
| φ(n) = 60·52 | 3120 |
| e | 17 |
| d = 17⁻¹ mod 3120 | 2753 (worked out in [§4.3](#43-extended-euclidean-algorithm-finding-inverses)) |
| Message m | 65 |
| **Encrypt:** c = 65¹⁷ mod 3233 | **2790** (worked out in [§4.2](#42-fast-exponentiation-square-and-multiply)) |
| **Decrypt:** 2790²⁷⁵³ mod 3233 | **65** ✓ |

**Faster decryption with the Chinese Remainder Theorem (CRT).** Instead of one big exponentiation mod n, do two half-size ones mod p and mod q, then combine:

```
dP = 2753 mod 60 = 53        dQ = 2753 mod 52 = 49        qInv = 53⁻¹ mod 61 = 38
m₁ = 2790^53 mod 61 = 4
m₂ = 2790^49 mod 53 = 12
h  = qInv · (m₁ − m₂) mod p = 38 · (4 − 12) mod 61 = 1
m  = m₂ + h · q = 12 + 1·53 = 65 ✓
```

At 2048 bits this made our decryption about 3× faster (12 ms → 4 ms).

### 8.4 Why raw ("textbook") RSA is unsafe, and how OAEP fixes it

Textbook RSA (c = mᵉ mod n on the raw message) has three fatal problems:

1. **Deterministic:** the same plaintext always gives the same ciphertext. An attacker who sees two identical phone-number ciphertexts knows the numbers match. They can also encrypt every possible phone number with the public key and compare (a dictionary attack). Short fields are easy to enumerate.
2. **Malleable:** multiply the ciphertext by 2ᵉ mod n and it decrypts to 2·m. The attacker changed the plaintext without ever reading it.
3. **Small messages:** if mᵉ < n, then c = mᵉ exactly, and an e-th root recovers m.

**OAEP (Optimal Asymmetric Encryption Padding, PKCS #1 v2.2 / RFC 8017)** randomizes the message and adds structure *before* RSA. For our 2048-bit key, k = 256 bytes and hLen = 32 (SHA-256):

```
lHash      = SHA-256("")                                  (32 bytes)
DB         = lHash ‖ 00…00 ‖ 01 ‖ M                        (223 bytes; zero bytes fill the gap)
seed       = 32 fresh random bytes
dbMask     = MGF1(seed, 223)          ;  maskedDB   = DB   ⊕ dbMask
seedMask   = MGF1(maskedDB, 32)       ;  maskedSeed = seed ⊕ seedMask
EM         = 00 ‖ maskedSeed ‖ maskedDB                    (256 bytes)
c          = EMᵉ mod n

MGF1(Z, len) = SHA-256(Z ‖ 00000000) ‖ SHA-256(Z ‖ 00000001) ‖ …   truncated to len bytes
```

- **Random seed:** the same message encrypts differently every time, which fixes problem 1.
- **Structure check on decryption** (leading 00, correct lHash, the 01 separator): a tampered ciphertext is almost certainly rejected. That limits problem 2, and the HMAC catches the rest. The padding also fills the block, so problem 3 can't happen.
- **Max message per block:** k − 2·hLen − 2 = 256 − 64 − 2 = **190 bytes**.
- **Decryption errors must all look identical.** If the server said *which* check failed, an attacker could use that as an oracle (Manger's attack).

**Isn't the MGF1 mask a stream cipher?** No. There is no shared secret key. The mask comes from a random seed that is itself hidden inside the RSA operation, so only the private key holder can remove it. OAEP is the encoding step of the standard RSA encryption scheme; the secrecy comes entirely from RSA.

### 8.5 Long text: chunking

A post can be thousands of bytes, but one OAEP block holds 190. So `rsa.encrypt`:
1. Converts the text to UTF-8 bytes. A Bangla character is 3 bytes, so a block holds about 63 of them.
2. Splits the bytes into chunks of ≤190.
3. OAEP-encrypts each chunk separately, each with its own random seed.
4. Concatenates the 256-byte ciphertext blocks.

Every block has its own random seed, so **identical chunks still encrypt differently**. There's no "ECB penguin" pattern leak. An attacker *could* try to delete, reorder or duplicate blocks; the HMAC tag over the whole payload ([§11](#11-encrypt-then-mac-how-a-protected-value-is-stored)) detects that.

### 8.6 Where we use RSA

All **content users write**: posts and comments, job and gig text, proposals, chat messages, reviews, order and meeting text, notification text, and the free-text parts of profiles (bio, experience, education). Key: `rsa-content-N`.

## 9. Elliptic curves and EC-ElGamal

### 9.1 The curve

An elliptic curve over a prime field F_p is the set of points (x, y) with

```
y² = x³ + a·x + b   (mod p)
```

plus one extra "point at infinity" **O**, which acts like zero. We use **secp256k1**: a = 0, b = 7, so y² = x³ + 7.

| Parameter | Value |
|---|---|
| p | 2²⁵⁶ − 2³² − 977 (≡ 3 mod 4, which matters for [§9.6](#96-turning-bytes-into-points-koblitz-encoding)) |
| G | (`79BE667E…16F81798`, `483ADA77…FB10D4B8`), the fixed base point |
| n | `FFFFFFFF…D0364141`, the prime number of points generated by G (≈ 2²⁵⁶) |
| cofactor | 1 |

### 9.2 Point addition and doubling

To add P = (x₁, y₁) and Q = (x₂, y₂):

```
λ = (y₂ − y₁) / (x₂ − x₁)          if P ≠ Q      (slope of the line through P and Q)
λ = (3x₁² + a) / (2y₁)             if P = Q      (slope of the tangent: "doubling")
x₃ = λ² − x₁ − x₂
y₃ = λ(x₁ − x₃) − y₁
```

Division means multiplying by the modular inverse. P + (−P) = O, where −(x, y) = (x, −y).

**Speed trick:** inverses are slow. Our code uses **Jacobian coordinates** (X, Y, Z), which represent x = X/Z² and y = Y/Z³. They postpone all inversions to a single one at the end. That's how we get 1.6 ms per scalar multiplication.

### 9.3 Scalar multiplication and why ECC is secure

k·P means P + P + … + P (k times). Like square-and-multiply, **double-and-add** does it in about 256 doublings and additions for a 256-bit k. We use the **Montgomery ladder** variant, which performs the same operations for every bit of k, so the sequence of operations doesn't reveal the bits.

**The hard problem (ECDLP):** given G and Q = d·G, finding d is infeasible. The best known attack (Pollard's rho) needs about √n ≈ 2¹²⁸ operations. So:
- **Private key:** a random d in [1, n − 1] (32 bytes).
- **Public key:** Q = d·G.

**Security level (NIST SP 800-57):** 256-bit ECC ≈ 128-bit security ≈ RSA-3072. Our RSA-2048 ≈ 112-bit security, which NIST considers acceptable until 2030. ECC gets more security from much smaller keys.

### 9.4 Worked example on a toy curve (by hand)

Curve y² = x³ + 7 over F₁₇. It has 17 points + O = 18 elements. Take G = (15, 13), whose multiples cover all 18:

```
1G=(15,13)  2G=(2,10)  3G=(8,3)   4G=(12,1)  5G=(6,6)   6G=(5,8)
7G=(10,15)  8G=(1,12)  9G=(3,0)  10G=(1,5)  11G=(10,2) 12G=(5,9)
13G=(6,11) 14G=(12,16) 15G=(8,14) 16G=(2,7) 17G=(15,4) 18G=O
```

(Real curves have a *prime* number of points; 18 is just small enough to compute by hand.)

**Doubling check (2G):**
- λ = (3·15²)/(2·13) = 675/26 ≡ 12/9 ≡ 12 · 2 = 24 ≡ 7 (mod 17). Here 9⁻¹ = 2 because 9·2 = 18 ≡ 1.
- x = 7² − 15 − 15 = 19 ≡ 2
- y = 7·(15 − 2) − 13 = 78 ≡ 10
- So 2G = (2, 10) ✓

### 9.5 EC-ElGamal encryption

| Step | Formula | Toy example |
|---|---|---|
| Private key | d (random) | d = 7 |
| Public key | Q = d·G | Q = 7G = (10, 15) |
| Message as a point | M (see [§9.6](#96-turning-bytes-into-points-koblitz-encoding)) | M = (5, 8) |
| Fresh random number | k (new for **every** encryption) | k = 4 |
| **Encrypt**: C₁ | C₁ = k·G | 4G = (12, 1) |
| Shared mask | k·Q | 4·(10, 15) = 28G = 10G = (1, 5) |
| **Encrypt**: C₂ | C₂ = M + k·Q | (5, 8) + (1, 5) = **(2, 7)** |
| **Ciphertext** | (C₁, C₂) | ((12, 1), (2, 7)) |
| **Decrypt**: mask | S = d·C₁ (= d·k·G = k·Q) | 7·(12, 1) = 28G = (1, 5) ✓ same mask |
| **Decrypt**: message | M = C₂ − S = C₂ + (−S) | (2, 7) + (1, 12) = **(5, 8)** ✓ |

The last line by hand: λ = (12 − 7)/(1 − 2) = −5 ≡ 12; x = 144 − 2 − 1 = 141 ≡ 5; y = 12·(2 − 5) − 7 = −43 ≡ 8 ✓.

**Why it works:** the receiver computes d·C₁ = d·k·G = k·(d·G) = k·Q, the same mask the sender added. An eavesdropper sees k·G and d·G but can't compute k·d·G without solving the discrete log (the Diffie–Hellman problem).

### 9.6 Turning bytes into points: Koblitz encoding

EC-ElGamal encrypts **points**, but we have **bytes**. Koblitz's method:

1. Take a chunk of message bytes as a number m.
2. Try x = m·K + j for j = 0, 1, 2, …
3. Stop at the first x where x³ + 7 is a square mod p. Then y = √(x³ + 7) and (x, y) is on the curve.
4. **Decode:** m = ⌊x / K⌋.

About half of all x values work, so each try succeeds with probability ½.

**Toy (p = 17, K = 5, m = 2):** try x = 2·5 + 0 = 10. Then 10³ + 7 = 1007 ≡ 4 (mod 17), and 4 = 2² is a square, so y = 2 and M = (10, 2). That's on the curve: it's 11G in the table. Decoding: ⌊10/5⌋ = 2 ✓.

**Real parameters:**
- K = 256, so j fits in one byte. Each chunk is **30 bytes**, so m < 2²⁴⁰ and x < 2²⁴⁸ < p.
- The chance that all 256 values of j fail is about 2⁻²⁵⁶, effectively impossible.
- Square roots are easy because **p ≡ 3 (mod 4)**: y = r^((p+1)/4) mod p. (The toy p = 17 is ≡ 1 mod 4, so there we just found y = 2 by trying.)
- The plaintext is padded (append 0x80, then zeros to a multiple of 30), so the receiver knows exactly where the message ends.

**Storage:** each point is stored compressed: the x-coordinate plus one byte (02/03) saying whether y is even or odd. That's 33 bytes. Each 30-byte chunk becomes C₁ + C₂ = 66 bytes, about 2.2× larger. Every decoded point is checked to be on the curve before use.

### 9.7 Why a fresh k for every chunk

If two chunks M₁ and M₂ used the same k, both would be hidden by the same mask k·Q. Then C₂ − C₂′ = M₁ − M₂. Worse: if the attacker knows or guesses one chunk (for example the common start "Hi, I am…"), they get k·Q = C₂ − M₁ and **decrypt every other chunk** that used that k. It's the same failure as reusing a one-time pad. So every chunk gets its own k: 2 scalar multiplications to encrypt, 1 to decrypt.

### 9.8 EC-ElGamal is malleable

An attacker can add any point P to C₂, and the message decrypts as M + P. They changed the plaintext without the key. Again, the **HMAC tag** catches this ([§11](#11-encrypt-then-mac-how-a-protected-value-is-stored)).

### 9.9 Where we use ECC

- **User identity and contact information:** name, email, profile name, phone, location, website, company name (key `ecc-pii-N`).
- The **TOTP secret** for Google Authenticator.
- **Key wrapping:** the root key (also secp256k1) encrypts every other key ([§13](#13-the-key-management-module)).

## 10. Which algorithm protects what, and why

The brief demands at least two asymmetric algorithms, each for a different part. Our rule:

> **Who you are → ECC (EC-ElGamal).  What you write → RSA (RSA-OAEP).**

| Data class | Algorithm | Reason |
|---|---|---|
| Identity and contact info (name, email, phone, location, website, company) | **EC-ElGamal, secp256k1** | Short fields: a name fits in one 30-byte point, decrypted with one 1.6 ms multiplication (one RSA decryption is 4.1 ms). Names appear on nearly every page (post authors, chat lists), so the cheap path matters. Also the most sensitive data gets the higher, 128-bit security level |
| TOTP secrets | **EC-ElGamal** | 20 bytes = one point |
| All written content (posts, comments, jobs, gigs, messages, reviews, profile text) | **RSA-2048-OAEP** | Long text: one RSA block carries 190 bytes vs 30 per ECC point. Per byte, our RSA decryption is about 2.5× cheaper (~0.02 vs ~0.05 ms/byte) |
| All other keys (wrapping) | **EC-ElGamal** under the root key | The root key is a single 32-byte value that's easy to keep in an environment variable |
| Passwords | **PBKDF2-HMAC-SHA256** | Must be one-way |
| Integrity of everything | **HMAC-SHA256** | The MAC requirement |

**Why not one algorithm for everything?**
1. The brief requires two.
2. **Algorithm diversity:** a breakthrough against one (say, a factoring advance against RSA) doesn't expose the other data class.
3. **Separate keys per data class** limit the damage if one key leaks.
4. Each algorithm is used where its cost profile fits best. We measured this rather than guessed.

---

# Part C: How the website uses them

## 11. Encrypt-then-MAC: how a protected value is stored

Every protected field in MongoDB stays a string with this shape:

```
kk1.<alg>.<kid>.<ciphertext>.<tag>
```

Example (shortened; real values are longer):

```json
{
  "_id": "676193e5c1a2b3c4d5e6f701",
  "name":  "kk1.ecg.ecc-pii-1.Ah3kQ…p9Zw.T1x…Lw",
  "email": "kk1.ecg.ecc-pii-1.A0c1…9aQe.mQ2…8c",
  "emailIndex": "3f1a9c…e0c9",
  "password": "pbkdf2_sha256$310000$q8Zc0rT1x2YwJm5N4aB7tQ$Vt0Kq…9sE",
  "role": "seller",
  "profile": {
    "phone": "kk1.ecg.ecc-pii-1.Ax9…Rt.Pp0…Zk",
    "bio":   "kk1.rsa.rsa-content-1.Bm4…==.Wq7…Yu"
  }
}
```

**Saving (encrypt-then-MAC):**
1. The plain value arrives from the controller, already validated.
2. Encrypt it with the active key for its class (ECC or RSA). We now have `payload`.
3. `tag = HMAC(macKey, "kk1" ‖ alg ‖ kid ‖ collection ‖ documentId ‖ fieldPath ‖ payload)`. Every part is length-prefixed so different splits can't produce the same input.
4. Store `kk1.alg.kid.payload.tag`.

**Reading (verify-then-decrypt):**
1. Parse the string. Recompute the tag from the stored parts **plus where the value actually sits** (collection, document, field).
2. Compare in constant time. **If it doesn't match, stop:** don't decrypt, log an `integrity.violation`, and show a warning.
3. Only then decrypt with the key named by `kid`.

**What the tag detects:**

| Attack | Detected because |
|---|---|
| Change any character of the ciphertext | Payload differs → tag differs |
| Delete, reorder or duplicate RSA blocks or ECC points | Payload differs |
| Add a point to an EC-ElGamal C₂, or multiply an RSA block (malleability) | Payload differs |
| Copy user A's encrypted phone into user B's record (**cut-and-paste**) | documentId is in the tag |
| Move a value from `bio` into `name` | fieldPath is in the tag |
| Edit `kid` to point at a different key | kid is in the tag |
| Forge a new value without the MAC key | Impossible without the key |

**Why "encrypt-then-MAC" and not the other way round?** We check integrity *before* touching the decryption code. A tampered ciphertext never reaches RSA or ECC decryption, which closes off padding-oracle-style attacks.

## 12. Blind indexes: login and search without decrypting

**Problem:** login needs `find the user whose email = X`. But every email is encrypted, and because the encryption is randomized, the same email encrypts differently every time. We can't search for a ciphertext.

**Solution: a blind index.** Store a keyed fingerprint next to the ciphertext:

```
emailIndex = HMAC(bidxKey, lowercase(trim(email)))
```

- Login computes the same HMAC from the typed email and runs `findOne({ emailIndex })`.
- A unique index on `emailIndex` stops duplicate registrations, even with different letter case.
- Without `bidxKey` the index can't be reversed. A plain SHA-256 could be reversed by hashing every known email; the secret key prevents that.

**Keyword search** works the same way. On save, each distinct lowercase word of a title or name becomes `HMAC(bidxKey, word)` in a `searchTokens` array. A search for "react developer" looks for records containing both tokens.

**What this leaks (say it in the viva):** equality only. An attacker with the DB can see that two records share a word or an email, and could study how often each token appears (frequency analysis). They can't learn *what* the word is. It's a deliberate trade-off to keep search working.

## 13. The Key Management Module

### 13.1 Key hierarchy

```
              ┌────────────────────────────────────────────┐
              │ KMS_ROOT_KEY  (secp256k1 private key)       │  lives ONLY in the server environment
              │ never in MongoDB, never in git              │  (.env locally, Render secret in prod)
              └──────────────────┬─────────────────────────┘
                                 │ EC-ElGamal "wraps" (encrypts) every key below
     ┌───────────────┬───────────┴────┬──────────────────┬───────────────────┐
     ▼               ▼                ▼                  ▼                   ▼
 ecc-pii-N      rsa-content-N      hmac-mac-N        hmac-bidx-N       hmac-session-N
 secp256k1      RSA-2048           32-byte key       32-byte key       32-byte key
 user identity  all content        integrity tags    blind indexes     sessions, OTPs, CSRF
```

This is **envelope encryption** done entirely with asymmetric primitives. The data keys protect the data; the root key protects the data keys.

### 13.2 Lifecycle

```
 generate ──► active ──(rotate)──► decrypt-only ──(re-encryption done)──► destroyed
               │                       │                                     │
        encrypts new data        still decrypts old data             wrapped secret deleted;
                                 while it's being migrated           old ciphertext unreadable
```

| Stage | What happens |
|---|---|
| **Generation** | RSA: Miller–Rabin primes → n, e, d, CRT values. ECC: random d in [1, n−1], Q = d·G. HMAC: 32 random bytes. The root key comes from `scripts/generateRootKey.js`, run once and copied into the environment |
| **Storage** | A `CryptoKey` record: public key in plain text (it's public), private part/HMAC key **wrapped with EC-ElGamal under the root key**, SHA-256 fingerprint, status, dates, and a **record MAC** |
| **Distribution** | (1) Root key → server through environment variables. (2) Inside the server, `kms.getEncryptionKey(purpose)` hands out *public* keys to encrypt; `kms.getDecryptionKey(kid)` unwraps a private key into memory only, cached ≤10 min, never logged or sent. (3) `GET /api/keys/public` publishes the active public keys + fingerprints, shown on the Security page |
| **Rotation** | New version becomes `active`; old becomes `decrypt-only`; a background job re-encrypts every value carrying the old `kid`; then the old key is **destroyed**. An admin starts it, with an authenticator app and a code from the last 10 minutes. The start and the result are written to the audit log |
| **Root rotation** | Not built yet. The hierarchy makes it cheap: only the handful of `CryptoKey` records would be re-wrapped under the new root, with no data re-encryption |

**Why the record MAC matters:** without it, an attacker with DB write access could replace `rsa-content`'s public key with **their own**. Every new post would then be encrypted to *them*. The MAC (with a key derived from the root) makes the server refuse a modified key record.

### 13.3 What each kind of compromise exposes

| Attacker has | Can read data? | Why |
|---|---|---|
| Database only | **No** | Data keys are wrapped; the root key isn't in the DB |
| Environment (root key) only | **No** | Nothing to decrypt without the DB |
| Both | Yes | This is why the two are kept apart. All keys would have to be replaced immediately |
| The running server | Yes | Any server-side encryption design has this limit ([§21](#21-honest-limitations)) |

**Operational rule:** back up `KMS_ROOT_KEY` offline. If it's lost, all encrypted data is lost permanently. That's the price of real encryption.

## 14. Two-step authentication

**Two factors** = something you **know** (password) + something you **have** (your email inbox or phone).

**Login flow:**

```
Browser                          Server
  │ POST /auth/login (email, password, CAPTCHA)
  │──────────────────────────────► find by emailIndex, PBKDF2-verify password
  │                                create AuthChallenge (5 min, max 5 tries)
  │◄────────────────────────────── {mfaRequired, challengeId}   ← no session yet!
  │ POST /auth/2fa/verify (challengeId, 6-digit code)
  │──────────────────────────────► verify code (constant-time), mark challenge used
  │◄────────────────────────────── Set-Cookie: session (§15)
```

### 14.1 Email OTP

- The code is `crypto.randomInt(0, 1 000 000)`, zero-padded to 6 digits.
- The database stores only `HMAC(sessionKey, challengeId ‖ code)`, so a DB thief can't read a pending code.
- Valid 5 minutes, at most 5 attempts, single use.
- **Brute-force odds:** 5 tries out of 1,000,000 codes = 0.0005% per challenge, and requesting new challenges is rate-limited.
- **Note:** Render's free tier blocks SMTP, so on the deployed site this needs an HTTP email API. TOTP avoids email entirely.

### 14.2 TOTP: Google Authenticator (RFC 6238)

**Setup:**
1. The server creates a random 20-byte secret K and shows it as a QR code: `otpauth://totp/KAAJ%20KAAM:you?secret=<Base32>&issuer=KAAJ%20KAAM`.
2. The phone app stores K.
3. The server stores K **encrypted with EC-ElGamal**. It must be recoverable, because the server needs K to check codes; a hash wouldn't do.
4. The user confirms with a first code before 2FA is switched on.

**Computing a code (both the phone and the server do this, with no network needed):**

```
T      = floor(unixTime / 30)                         the current 30-second step
H      = HMAC-SHA1(K, T as 8-byte big-endian)          20 bytes
offset = last byte of H & 0x0F                         "dynamic truncation"
bin    = 31-bit number from H[offset … offset+3]       top bit cleared
code   = bin mod 10⁶                                   6 digits
```

**Test (RFC 6238):** K = ASCII "12345678901234567890", time = 59 s → T = 1 → 8-digit code `94287082`. Our 6-digit version is `287082`.

**Server checks:**
- Accept T−1, T and T+1, which allows ±30 s of clock drift.
- Remember the last step used and **reject any step ≤ it**, so a shoulder-surfed code can't be replayed.

**Why SHA-1 when SHA-1 is "broken"?** The SHA-1 attacks are **collision** attacks. HMAC's security depends on a different property (behaving like a random function), which collisions don't break. RFC 6238 defaults to SHA-1, and Google Authenticator expects it. We implement SHA-1 from scratch only for this.

**Backup codes:** 10 random single-use codes, shown once and stored as salted PBKDF2 hashes, in case the phone is lost.

**Sensitive admin actions need a fresh code.** Opening the Encryption Inspector requires a second-factor check within the last 10 minutes. Rotating keys requires that too, and the admin must be using an authenticator app. This is called **step-up authentication**.

## 15. Secure session management

**Before:** a 7-day JWT in `localStorage`.
- Any XSS bug could read it.
- Logout only deleted the browser's copy; the token stayed valid for 7 days.
- The chat socket trusted any user ID the browser claimed.

**After: server-side sessions.** (The `Secure` flag, HSTS and the `__Host-` prefix are switched on in production; localhost has no HTTPS.)

| Threat | Defence |
|---|---|
| **XSS steals the token** | Token in an **HttpOnly** cookie, which JavaScript can't read |
| **Network sniffing** | **Secure** flag (HTTPS only) + HSTS header |
| **CSRF** (another site makes your browser send requests) | **SameSite=Strict** + an `X-CSRF-Token` header (= HMAC of the session) required on every change |
| **Guessing a token** | 32 random bytes = 2²⁵⁶ possibilities |
| **DB leak of the sessions table** | Only `HMAC(sessionKey, token)` is stored; the real token can't be replayed |
| **Session fixation** (attacker plants a token before you log in) | A brand-new token is issued at every login, only after 2FA. Changing the password ends all other sessions |
| **Stolen cookie used later** | 30-minute **idle timeout** (2 minutes in the demo setup), 12-hour **absolute timeout**, browser fingerprint (user-agent hash) must match |
| **Logout that doesn't log out** | Logout **revokes the session on the server**; "Sign out everywhere" revokes all; admins can force-logout; suspension revokes everything |
| **Socket impersonation** (old bug) | The socket must present a 60-second single-use **ticket** obtained with a valid session; the server sets the user ID itself and checks conversation membership |
| **Role change not taking effect** | Each request reloads the user's role and suspension status from the DB |

**Cookie:** `__Host-kk_sid=<token>; HttpOnly; Secure; SameSite=Strict; Path=/`. The `__Host-` prefix makes the browser refuse the cookie unless it's Secure, has Path=/ and has no Domain, so a subdomain can't set it. Netlify proxies `/api/*` to the backend, so the cookie belongs to the site's own origin.

**Authentication vs authorization:** the session answers *"who are you?"* (authentication). RBAC answers *"are you allowed to do this?"* (authorization).

## 16. Role-Based Access Control and the audit log

**Roles:** `buyer` and `seller` (regular users) and `admin`. Each role maps to a set of **permissions** in one table, `backend/security/permissions.js`. Every admin route checks a permission from it, not a role name. Posting jobs (buyers) and applying to them (sellers) check the role directly.

| Admin only | Regular users only |
|---|---|
| List/suspend users, force logout, delete any content, review reports, read the audit log, view and rotate keys, Encryption Inspector | Post jobs (buyers), apply to jobs (sellers) |

**Two kinds of privilege escalation, two kinds of checks:**
- **Vertical** (a user acting as admin) → stopped by **permission checks** (`authorize('users:suspend')`), returning **403**.
- **Horizontal** (user A editing user B's post) → stopped by **ownership checks** (only the owner can edit; an admin can only delete).

**Admins can't sign up.** They're created only from the server command line (`scripts/createAdmin.js`).

**Least privilege:** the permission table gives each role only what it needs.

**Tamper-evident audit log.** Each entry stores `hash = HMAC(auditKey, entry ‖ previousHash)`, where `auditKey` is derived from the root key. That chains it to the one before, like a blockchain without the mining. Editing or deleting any entry breaks the chain from that point, and the admin page shows the chain as ✅ or ❌.

**Logged events:** logins (success and failure), 2FA, password changes, session revocations, admin actions, key rotation and destruction, refused permissions, rejected CSRF tokens, and integrity violations.

## 17. Other defences

| Defence | Protects against |
|---|---|
| **Rate limiting** (login + signup: 20 per 15 min per IP; 5 tries per code) + a 15-minute lockout after 5 wrong passwords | Online password and OTP guessing |
| **One generic error** ("Invalid email or password") + always running the password hash | **Account enumeration**: learning which emails are registered from the message or the response time |
| **Cloudflare Turnstile** CAPTCHA (already in the project) | Bots and automated signups |
| Our own request sanitizer (drops `$` and dotted keys) + checking that inputs are strings | **NoSQL injection** (e.g. sending `{"$ne": null}` as the email) |
| Escaped regex + length caps | **ReDoS** (catastrophic regex backtracking) |
| Security headers written by hand (CSP, frame-deny, no-sniff, and HSTS in production) | XSS impact, clickjacking, MIME sniffing |
| Generic 500 errors; never logging bodies, tokens, OTPs, keys or plain PII | Information leakage through errors and logs |

---

# Part D: Demo day

## 18. End-to-end walkthroughs

### 18.1 Registration

1. Browser → `POST /api/auth/signup` {name, email, phone, password, role, CAPTCHA} over HTTPS.
2. Server checks the CAPTCHA and validates the plain-text input.
3. `emailIndex = HMAC(bidx, normalised email)`. Is it already taken? Reject.
4. `password = PBKDF2(password, random salt, 310,000)`.
5. Mongoose `save()` → the plugin encrypts name, email and phone with **EC-ElGamal** and the bio with **RSA-OAEP**. Each gets an HMAC tag bound to (users, _id, field).
6. MongoDB receives **only ciphertext, hashes and indexes**.
7. → A 6-digit code is emailed. The account is verified and signed in only after it's entered.

### 18.2 Login

1. `emailIndex` lookup → PBKDF2 check → `AuthChallenge` created.
2. The user enters the emailed code → the server compares its HMAC with the stored one → match → the challenge is consumed. (With Google Authenticator on, the server computes HMAC-SHA1(K, T±1) instead.)
3. A new random session token is created; only its HMAC is stored; it's sent in an HttpOnly cookie.

### 18.3 Creating and reading a post

- **Create:** `POST /api/feed` → `protect` validates the session and the CSRF token → the plugin RSA-encrypts the body in 190-byte chunks, HMACs it and saves it.
- **Read:** `GET /api/feed` → for each post, verify the tag → RSA-CRT-decrypt the chunks → join the bytes → UTF-8 decode. The author's name is EC-ElGamal-decrypted the same way → plain JSON goes to the browser over HTTPS.

### 18.4 Tampering

An attacker changes one character of a post in the DB → on read, the recomputed tag ≠ the stored tag → no decryption happens → the page shows "⚠ This content failed its integrity check" → `integrity.violation` appears in the audit log and on the admin page.

### 18.5 Key rotation

1. The admin rotates the content key, after entering a fresh authenticator code.
2. `rsa-content-2` is generated (≈1 s) and becomes active; `rsa-content-1` becomes decrypt-only.
3. New posts get `kid = rsa-content-2`. The re-encryption job converts the old data one document at a time.
4. When none reference `rsa-content-1`, its wrapped private key is deleted and the key is marked destroyed.

### 18.6 Database breach

The attacker dumps MongoDB and gets:
- `kk1.…` strings they can't decrypt;
- `pbkdf2_sha256$310000$…` hashes, each needing 310,000 HMACs per guess;
- `CryptoKey` records whose secrets are wrapped under a root key they don't have;
- HMAC indexes that reveal only equality.

## 19. Lab demonstration script

Have three windows ready: the website, the database (**MongoDB Atlas** or **Compass**, database `kaajkaam_cse447`), and a terminal. The backend runs locally.

| # | Do | Show / say |
|---|---|---|
| 1 | Open the README and the `backend` folder | `crypto` = algorithms, `kms` = keys, `security` = uses both to protect the site |
| 2 | `npm run test:security` | Our SHA-256, HMAC, PBKDF2, SHA-1, RSA-OAEP and ECC pass the official RFC/NIST test vectors and match Node's built-in output, which is used **only** in tests |
| 3 | Register a new user with a phone number | Compass: `name`/`email`/`phone` = `kk1.ecg…`, bio = `kk1.rsa…`, `password` = `pbkdf2_sha256$…`, `emailIndex` |
| 4 | Register a second user with the **same password** | Different salt → completely different hash |
| 5 | Log in → emailed code (or Google Authenticator) | No session exists before the code; each code works once; DevTools: HttpOnly/SameSite cookie and an **empty** localStorage; Compass `sessions`: only `tokenHash` |
| 6 | Create a post, then edit it | The UI is readable; Compass shows a new random ciphertext after each save (OAEP randomness) |
| 7 | Admin → **Encryption Inspector** on that post | Raw DB value, kid, algorithm, MAC ✅, decrypted text side by side |
| 8 | Change one character of the post in Compass → reload | "Integrity check failed" + an entry in Admin → Integrity alerts / Audit log |
| 9 | Copy user A's `phone` ciphertext into user B → load B's profile | MAC ❌: cut-and-paste detected (context binding) |
| 10 | As a regular user, call `GET /api/admin/users` | **403**. As admin: works. Show the permission matrix |
| 11 | Log out, then replay the old cookie with `curl` | **401**: the session was revoked on the server. Show "sign out everywhere" |
| 12 | Admin → Keys → **Rotate** the content key | New kid, re-encryption progress, old key → destroyed; posts still readable |
| 13 | 5 wrong passwords / 5 wrong codes | The account locks for 15 minutes / the code stops working |
| 14 | Open `users`, `feeds` and `messages` in the database | The DB as an attacker sees it: names, posts and messages are unreadable |
| 15 | Edit an audit log entry in Compass | Audit chain turns ❌ |

## 20. Viva questions and answers

**Rules and choices**

1. **"Symmetric crypto is banned. Isn't HMAC symmetric?"** The ban is on symmetric *encryption* (AES, DES…). HMAC is a MAC: it gives integrity, not secrecy, and the brief explicitly requires a MAC and names HMAC.
2. **"Why not CBC-MAC?"** CBC-MAC is built on a block cipher such as AES, which is symmetric encryption, so it's not allowed. Plain CBC-MAC is also insecure for variable-length messages unless the length is prefixed.
3. **"Why not ECIES?"** ECIES = ECDH + KDF + **AES** + MAC, which includes symmetric encryption. EC-ElGamal encrypts points directly.
4. **"Doesn't HTTPS use AES?"** Yes, but that's the hosting platform's transport layer. Our system's own encryption of stored data is asymmetric only.
5. **"Which algorithm protects what?"** ECC: identity and contact fields, TOTP secrets, key wrapping. RSA: all written content. HMAC: integrity and indexes. PBKDF2: passwords ([§10](#10-which-algorithm-protects-what-and-why)).
6. **"Why that split?"** We measured both: ECC is cheaper per short field, RSA cheaper per byte of long text. Plus algorithm diversity and key separation.
7. **"Why RSA-2048 and not 4096?"** 2048 gives 112-bit security, which NIST accepts until 2030. 4096 would make pure-JS decryption roughly 6–8× slower.
8. **"Why secp256k1?"** a = 0 makes doubling simpler; p ≡ 3 (mod 4) makes square roots easy (needed for Koblitz encoding and point compression); it's very well studied. P-256 would also work.

**Algorithms**

9. **"Why does the same text give a different ciphertext each time?"** OAEP adds a random seed; EC-ElGamal uses a random k. Otherwise equal values would be visible as equal, and short values could be dictionary-attacked with the public key.
10. **"What's OAEP for? Is MGF1 a cipher?"** It randomizes the message, blocks malleability and small-message attacks, and adds a structure check. MGF1 is a mask generator inside the RSA-OAEP standard with no shared key; secrecy comes from RSA ([§8.4](#84-why-raw-textbook-rsa-is-unsafe-and-how-oaep-fixes-it)).
11. **"What if two EC-ElGamal chunks used the same k?"** Both share the mask kQ, so knowing one chunk reveals the mask and decrypts the other. Like reusing a one-time pad.
12. **"How do you turn text into an elliptic-curve point?"** Koblitz encoding: x = 256·m + j, try j until x³ + 7 is a square ([§9.6](#96-turning-bytes-into-points-koblitz-encoding)).
13. **"Show RSA by hand."** p = 61, q = 53, n = 3233, e = 17, d = 2753; 65 → 2790 → 65 ([§8.3](#83-worked-example-by-hand)).
14. **"What does CRT do?"** Splits one 2048-bit exponentiation into two 1024-bit ones: about 3× faster decryption.
15. **"How sure are you that p is prime?"** 40 Miller–Rabin rounds → error ≤ 2⁻⁸⁰.

**Passwords and data**

16. **"Why hash passwords instead of encrypting them?"** Nobody should ever be able to recover a password. Hashing is one-way, and we only need to compare.
17. **"What do the salt and the iterations do?"** The salt makes identical passwords hash differently and kills rainbow tables. The iterations make each guess 310,000× more expensive.
18. **"How does login find a user if the email is encrypted?"** Blind index: HMAC of the normalised email with a secret key.
19. **"What does the blind index leak?"** Only equality (same email or word → same value). Without the key it can't be reversed.
20. **"The DB is stolen. What does the attacker get?"** Ciphertext, slow salted hashes, wrapped keys and equality-only indexes. Nothing readable, because the root key isn't in the DB ([§18.6](#186-database-breach)).
21. **"The attacker can *modify* the DB. Then what?"** Every change to a ciphertext, key record or audit entry breaks an HMAC and is detected. Limitations: plain fields such as prices and wallet balances carry no MAC, and putting back an *older valid* value of the same field isn't detected ([§21](#21-honest-limitations)).

**Keys**

22. **"How are keys generated, stored, distributed and rotated?"** See [§13.2](#132-lifecycle): generated from scratch, private parts wrapped under the root key, root only in the environment, an internal API for the crypto layer, public keys published with fingerprints, versioned kids with background re-encryption.
23. **"What if you lose the root key?"** All encrypted data is gone. That's why it's backed up offline. It's the honest cost of real encryption.
24. **"Why is the public key MAC'd if it's public?"** So an attacker can't swap in *their* public key and receive all new data.

**Authentication and sessions**

25. **"How does Google Authenticator work offline?"** Both sides share K and know the time: HMAC-SHA1(K, ⌊t/30⌋) → truncate → 6 digits ([§14.2](#142-totp-google-authenticator-rfc-6238)).
26. **"Isn't SHA-1 broken?"** Only for collisions. HMAC-SHA1 relies on a different property and is still safe. RFC 6238 and Google Authenticator use it.
27. **"How do you prevent session hijacking?"** HttpOnly + Secure + SameSite cookie, 256-bit random token stored hashed, fresh token at login, idle and absolute timeouts, UA binding, server-side logout and revocation, CSRF token, authenticated sockets ([§15](#15-secure-session-management)).
28. **"Why not keep JWT?"** A JWT can't be revoked before it expires (the old ones lasted 7 days), and it lived in localStorage where XSS can read it. Server-side sessions can be killed instantly.
29. **"Authentication vs authorization?"** Who you are (password + 2FA + session) vs what you may do (RBAC).
30. **"Vertical vs horizontal privilege escalation?"** User → admin (stopped by permission checks) vs user A → user B's data (stopped by ownership checks).

**Correctness and security of the code**

31. **"How do you know your from-scratch code is correct?"** Official known-answer test vectors from the RFCs and NIST, cross-checks against Node's built-in crypto (in tests only), and round-trip tests at chunk boundaries and with Bangla text.
32. **"Is it safe against timing attacks?"** Partly. Tag and OTP comparisons are constant-time, and the Montgomery ladder runs uniform operations. But JavaScript `BigInt` arithmetic isn't constant-time. Fine for a lab; production systems use audited libraries or HSMs.

## 21. Honest limitations

Saying these out loud in a viva shows understanding:

1. **Not constant-time:** `BigInt` operations leak timing. Real deployments use audited, constant-time libraries.
2. **Server-side encryption, not end-to-end:** the server can decrypt (it has to, to show pages). Someone who fully controls the running server, or has both the DB and the root key, can read data.
3. **Performance:** pure-JS public-key encryption of every field is slow compared with AES, which is exactly why real systems use hybrid encryption. Render's free tier makes it slower still, so we paginate and decrypt summaries for list views.
4. **Blind indexes leak equality** and token frequency.
5. **Metadata is plain:** who posted, when, to whom, counts, categories, prices and wallet balances are visible in the DB, and they carry no MAC.
6. **Rollback isn't detected:** replacing a field with an *older valid ciphertext of the same field and record* passes the MAC. A per-record version counter inside the tag would fix this.
7. **Media files** (Cloudinary images and attachments) are not encrypted.
8. **The root key in an environment variable** is a single point of failure; real systems use an HSM or a cloud KMS.
9. **TLS uses symmetric crypto**; it's outside our application's scope.
10. **Email OTP needs an HTTP email API** on Render's free tier, because SMTP is blocked.

---

## Appendix A: Test vectors

Every value below was checked against Node's built-in implementation on 17 Dec 2026.

| Primitive | Input | Expected output |
|---|---|---|
| SHA-256 | `"abc"` | `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad` |
| SHA-256 | `""` (empty) | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| SHA-256 | 1,000,000 × `"a"` | `cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0` |
| SHA-1 | `"abc"` | `a9993e364706816aba3e25717850c26c9cd0d89d` |
| SHA-1 | `""` | `da39a3ee5e6b4b0d3255bfef95601890afd80709` |
| HMAC-SHA256 (RFC 4231 #1) | key = 20 × `0x0b`, `"Hi There"` | `b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7` |
| HMAC-SHA256 (RFC 4231 #2) | key = `"Jefe"`, `"what do ya want for nothing?"` | `5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843` |
| PBKDF2-HMAC-SHA256 | `"password"`, `"salt"`, c = 1, 32 B | `120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b` |
| PBKDF2-HMAC-SHA256 | `"password"`, `"salt"`, c = 4096, 32 B | `c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a` |
| PBKDF2-HMAC-SHA256 (RFC 7914 §11) | `"passwd"`, `"salt"`, c = 1, 64 B | `55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783` |
| PBKDF2-HMAC-SHA256 (RFC 7914 §11) | `"Password"`, `"NaCl"`, c = 80000, 64 B | `4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d` |
| TOTP SHA-1 (RFC 6238) | K = `"12345678901234567890"`, t = 59 s | 8 digits `94287082` → 6 digits `287082` |
| Toy RSA | p = 61, q = 53, e = 17, m = 65 | n = 3233, d = 2753, c = 2790 |
| Toy EC-ElGamal | y² = x³ + 7 over F₁₇, G = (15,13), d = 7, k = 4, M = (5,8) | Q = (10,15), C₁ = (12,1), C₂ = (2,7) |
| RSA-OAEP capacity | 2048-bit, SHA-256 | 190 bytes per block |
| secp256k1 | p mod 4 | 3 |

## Appendix B: Glossary

| Term | Meaning |
|---|---|
| **Asymmetric encryption** | Different keys to encrypt (public) and decrypt (private) |
| **Blind index** | A keyed hash (HMAC) stored next to encrypted data so it can be searched for equality |
| **Ciphertext / plaintext** | Encrypted data / readable data |
| **CRT** | Chinese Remainder Theorem; speeds up RSA decryption |
| **CSRF** | Cross-Site Request Forgery: another site making your browser send requests |
| **CSPRNG** | Cryptographically secure random number generator |
| **ECDLP** | Elliptic Curve Discrete Logarithm Problem: finding d from Q = d·G |
| **Encrypt-then-MAC** | Encrypt first, then MAC the ciphertext; verify the MAC before decrypting |
| **Envelope encryption / key wrapping** | Encrypting keys with another key |
| **kid** | Key ID stored with each ciphertext; tells the system which key version to use |
| **Koblitz encoding** | Mapping a number to a curve point via x = m·K + j |
| **MAC** | Message Authentication Code; proves integrity and authenticity |
| **OAEP / MGF1** | Randomized padding for RSA / the mask generation function it uses |
| **Pepper** | A secret mixed into password hashing, kept outside the DB |
| **RBAC** | Role-Based Access Control |
| **Salt** | Unique random value per password hash; not secret |
| **Session fixation** | Attacker makes the victim use a session ID the attacker knows |
| **Step-up authentication** | Asking for 2FA again before a sensitive action |
| **TOTP / HOTP** | Time-based / counter-based one-time passwords (RFC 6238 / 4226) |
