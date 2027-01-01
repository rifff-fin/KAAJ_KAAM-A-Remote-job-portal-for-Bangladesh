/**
 * Known-answer + cross-check tests for the from-scratch crypto library.
 * Node's built-in `crypto` appears ONLY here, as an independent reference
 * implementation to prove our outputs are correct. The application never uses it
 * for hashing/MAC/encryption.
 */
const nodeCrypto = require('crypto');
const {
  encoding, bigint, prime, rsa, ecc, elgamal,
  sha256, sha1, hmacSha256, hmacSha1, pbkdf2Sha256, timingSafeEqual
} = require('../../../crypto');

const hex = encoding.bytesToHex;
const utf8 = encoding.utf8Encode;

describe('SHA-256 (FIPS 180-4 vectors)', () => {
  test('"abc"', () => {
    expect(hex(sha256('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  test('empty string', () => {
    expect(hex(sha256(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  test('448-bit message (two-block padding case)', () => {
    expect(hex(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))
      .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  test('1,000,000 × "a"', () => {
    expect(hex(sha256('a'.repeat(1000000)))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });
  test('matches Node for random lengths 0..300 (incl. 55/56/63/64/65 boundaries)', () => {
    for (let len = 0; len <= 300; len++) {
      const data = new Uint8Array(nodeCrypto.randomBytes(len));
      expect(hex(sha256(data))).toBe(nodeCrypto.createHash('sha256').update(data).digest('hex'));
    }
  });
});

describe('SHA-1 (used only for TOTP)', () => {
  test('"abc" and empty', () => {
    expect(hex(sha1('abc'))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(hex(sha1(''))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
  });
  test('matches Node for random lengths', () => {
    for (let len = 0; len <= 200; len += 7) {
      const data = new Uint8Array(nodeCrypto.randomBytes(len));
      expect(hex(sha1(data))).toBe(nodeCrypto.createHash('sha1').update(data).digest('hex'));
    }
  });
});

describe('HMAC (RFC 4231 / RFC 2202)', () => {
  test('HMAC-SHA256 test case 1', () => {
    expect(hex(hmacSha256(new Uint8Array(20).fill(0x0b), 'Hi There')))
      .toBe('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
  });
  test('HMAC-SHA256 test case 2', () => {
    expect(hex(hmacSha256('Jefe', 'what do ya want for nothing?')))
      .toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });
  test('HMAC-SHA256 with a key longer than the block (test case 6)', () => {
    expect(hex(hmacSha256(new Uint8Array(131).fill(0xaa), 'Test Using Larger Than Block-Size Key - Hash Key First')))
      .toBe('60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54');
  });
  test('HMAC-SHA1 RFC 2202 test case 2', () => {
    expect(hex(hmacSha1('Jefe', 'what do ya want for nothing?'))).toBe('effcdf6ae5eb2fa2d27416d5f184df9c259a7c79');
  });
  test('matches Node for random keys/messages', () => {
    for (let i = 0; i < 50; i++) {
      const key = nodeCrypto.randomBytes(i * 3);
      const msg = nodeCrypto.randomBytes(i * 11);
      expect(hex(hmacSha256(new Uint8Array(key), new Uint8Array(msg))))
        .toBe(nodeCrypto.createHmac('sha256', key).update(msg).digest('hex'));
    }
  });
});

describe('PBKDF2-HMAC-SHA256', () => {
  test('"password"/"salt" c=1 and c=4096', () => {
    expect(hex(pbkdf2Sha256('password', 'salt', 1, 32))).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
    expect(hex(pbkdf2Sha256('password', 'salt', 4096, 32))).toBe('c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
  });
  test('RFC 7914 §11 vectors (64-byte output = two blocks)', () => {
    expect(hex(pbkdf2Sha256('passwd', 'salt', 1, 64))).toBe(
      '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783');
    expect(hex(pbkdf2Sha256('Password', 'NaCl', 80000, 64))).toBe(
      '4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d');
  });
  test('long password (> 64 bytes) matches Node', () => {
    const pw = 'x'.repeat(100);
    expect(hex(pbkdf2Sha256(pw, 'salty', 1000, 32))).toBe(nodeCrypto.pbkdf2Sync(pw, 'salty', 1000, 32, 'sha256').toString('hex'));
  });
});

describe('Number theory', () => {
  test('toy RSA numbers from the explanation doc', () => {
    expect(bigint.modInv(17n, 3120n)).toBe(2753n);
    expect(bigint.modPow(65n, 17n, 3233n)).toBe(2790n);
    expect(bigint.modPow(2790n, 2753n, 3233n)).toBe(65n);
  });
  test('Miller–Rabin: 221 has witness 137, 174 is a strong liar', () => {
    // 220 = 2^2 · 55
    expect(prime.millerRabinRound(221n, 55n, 2, 137n)).toBe(false);
    expect(prime.millerRabinRound(221n, 55n, 2, 174n)).toBe(true);
    expect(prime.isProbablePrime(221n)).toBe(false);
  });
  test('known primes and Carmichael numbers', () => {
    expect(prime.isProbablePrime(2n ** 127n - 1n)).toBe(true); // Mersenne prime
    expect(prime.isProbablePrime(561n)).toBe(false); // Carmichael
    expect(prime.isProbablePrime(ecc.P)).toBe(true);
    expect(prime.isProbablePrime(ecc.N)).toBe(true);
  });
});

describe('RSA-2048 with OAEP', () => {
  let keys;
  beforeAll(() => {
    keys = rsa.generateKeyPair(2048);
  });

  const toNodeKeys = ({ privateKey: k }) => {
    const b = (n) => encoding.base64UrlEncode(encoding.bigIntToBytes(n));
    return {
      pub: nodeCrypto.createPublicKey({ key: { kty: 'RSA', n: b(k.n), e: b(k.e) }, format: 'jwk' }),
      priv: nodeCrypto.createPrivateKey({
        key: { kty: 'RSA', n: b(k.n), e: b(k.e), d: b(k.d), p: b(k.p), q: b(k.q), dp: b(k.dP), dq: b(k.dQ), qi: b(k.qInv) },
        format: 'jwk'
      })
    };
  };

  test('key is well formed', () => {
    const { privateKey: k } = keys;
    expect(bigint.bitLength(k.n)).toBe(2048);
    expect((k.e * k.d) % ((k.p - 1n) * (k.q - 1n))).toBe(1n);
    expect(rsa.maxMessageLength(k.k)).toBe(190);
  });

  test('round trip at chunk boundaries and with Bangla/emoji', () => {
    for (const len of [0, 1, 189, 190, 191, 380, 381, 1000]) {
      const msg = new Uint8Array(nodeCrypto.randomBytes(len));
      const ct = rsa.encrypt(msg, keys.publicKey);
      expect(ct.length).toBe(Math.max(1, Math.ceil(len / 190)) * 256);
      expect(Buffer.from(rsa.decrypt(ct, keys.privateKey)).equals(Buffer.from(msg))).toBe(true);
    }
    const text = 'আমি বাংলায় কথা বলি 🇧🇩 — KAAJ KAAM'.repeat(10);
    const ct = rsa.encrypt(utf8(text), keys.publicKey);
    expect(encoding.utf8Decode(rsa.decrypt(ct, keys.privateKey))).toBe(text);
  });

  test('encryption is randomized (same plaintext → different ciphertext)', () => {
    const m = utf8('01712345678');
    expect(hex(rsa.encrypt(m, keys.publicKey))).not.toBe(hex(rsa.encrypt(m, keys.publicKey)));
  });

  test('our OAEP ciphertext decrypts with Node, and Node ciphertext decrypts with ours', () => {
    const { pub, priv } = toNodeKeys(keys);
    const msg = utf8('cross-check with an independent implementation');
    const ours = rsa.encryptBlock(msg, keys.publicKey);
    const decryptedByNode = nodeCrypto.privateDecrypt(
      { key: priv, padding: nodeCrypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, ours);
    expect(decryptedByNode.toString()).toBe('cross-check with an independent implementation');
    const theirs = nodeCrypto.publicEncrypt(
      { key: pub, padding: nodeCrypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(msg));
    expect(encoding.utf8Decode(rsa.decryptBlock(new Uint8Array(theirs), keys.privateKey)))
      .toBe('cross-check with an independent implementation');
  });

  test('a tampered ciphertext is rejected with one generic error', () => {
    const ct = rsa.encrypt(utf8('hello'), keys.publicKey);
    ct[100] ^= 0x01;
    expect(() => rsa.decrypt(ct, keys.privateKey)).toThrow('RSA decryption error');
  });

  test('serialization round trip', () => {
    const restored = rsa.privateKeyFromSecret(rsa.privateKeyToSecret(keys.privateKey));
    expect(restored.d).toBe(keys.privateKey.d);
    const pub = rsa.publicKeyFromString(rsa.publicKeyToString(keys.publicKey));
    expect(pub.n).toBe(keys.publicKey.n);
  });
});

describe('secp256k1 elliptic curve', () => {
  test('G is on the curve and n·G = O', () => {
    expect(ecc.isOnCurve(ecc.G)).toBe(true);
    expect(ecc.multiply(ecc.N - 1n, ecc.G)).toEqual(ecc.pointNegate(ecc.G));
    expect(ecc.pointAdd(ecc.multiply(ecc.N - 1n, ecc.G), ecc.G)).toBeNull();
  });

  test('2G and 3G match the known values', () => {
    const twoG = ecc.multiply(2n, ecc.G);
    expect(twoG.x).toBe(0xc6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5n);
    const threeG = ecc.pointAdd(twoG, ecc.G);
    expect(threeG.x).toBe(0xf9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9n);
    expect(ecc.multiply(3n, ecc.G)).toEqual(threeG);
  });

  test('public keys and ECDH secrets match Node', () => {
    for (let i = 0; i < 5; i++) {
      const a = ecc.generateKeyPair();
      const b = ecc.generateKeyPair();
      const nodeA = nodeCrypto.createECDH('secp256k1');
      nodeA.setPrivateKey(Buffer.from(ecc.privateKeyToSecret(a.privateKey)));
      expect(hex(ecc.compressPoint(a.publicKey))).toBe(nodeA.getPublicKey('hex', 'compressed'));
      const shared = ecc.multiply(a.privateKey, b.publicKey);
      const nodeShared = nodeA.computeSecret(Buffer.from(ecc.compressPoint(b.publicKey)));
      expect(hex(encoding.bigIntToBytes(shared.x, 32))).toBe(nodeShared.toString('hex'));
    }
  });

  test('compression round trip and invalid points rejected', () => {
    const { publicKey } = ecc.generateKeyPair();
    expect(ecc.decompressPoint(ecc.compressPoint(publicKey))).toEqual(publicKey);
    const bad = ecc.compressPoint(publicKey);
    bad[0] = 0x05;
    expect(() => ecc.decompressPoint(bad)).toThrow();
  });
});

describe('EC-ElGamal', () => {
  const { privateKey, publicKey } = ecc.generateKeyPair();

  test('round trip at the 30-byte chunk boundaries', () => {
    for (const len of [0, 1, 29, 30, 31, 59, 60, 61, 200]) {
      const msg = new Uint8Array(nodeCrypto.randomBytes(len));
      const ct = elgamal.encrypt(msg, publicKey);
      expect(ct.length % elgamal.BLOCK_SIZE).toBe(0);
      expect(Buffer.from(elgamal.decrypt(ct, privateKey)).equals(Buffer.from(msg))).toBe(true);
    }
  });

  test('Bangla text and emails', () => {
    for (const text of ['abdullah.rifat@example.com', 'আফিয়া তাসনিম', '+880 1712-345678']) {
      expect(encoding.utf8Decode(elgamal.decrypt(elgamal.encrypt(utf8(text), publicKey), privateKey))).toBe(text);
    }
  });

  test('randomized, and the wrong key fails', () => {
    const m = utf8('same message');
    expect(hex(elgamal.encrypt(m, publicKey))).not.toBe(hex(elgamal.encrypt(m, publicKey)));
    const other = ecc.generateKeyPair();
    expect(() => elgamal.decrypt(elgamal.encrypt(m, publicKey), other.privateKey)).toThrow();
  });

  test('Koblitz encoding produces points on the curve that decode back', () => {
    const chunk = new Uint8Array(nodeCrypto.randomBytes(30));
    const pt = elgamal.encodeChunk(chunk);
    expect(ecc.isOnCurve(pt)).toBe(true);
    expect(Buffer.from(elgamal.decodeChunk(pt)).equals(Buffer.from(chunk))).toBe(true);
  });
});

describe('Encoding helpers', () => {
  test('Base32 (RFC 4648 vectors)', () => {
    expect(encoding.base32Encode(utf8('foobar'))).toBe('MZXW6YTBOI');
    expect(encoding.utf8Decode(encoding.base32Decode('MZXW6YTBOI======'))).toBe('foobar');
  });
  test('length-prefixed framing is unambiguous', () => {
    expect(hex(encoding.lengthPrefixed(['ab', 'c']))).not.toBe(hex(encoding.lengthPrefixed(['a', 'bc'])));
  });
  test('timingSafeEqual', () => {
    expect(timingSafeEqual(utf8('abc'), utf8('abc'))).toBe(true);
    expect(timingSafeEqual(utf8('abc'), utf8('abd'))).toBe(false);
    expect(timingSafeEqual(utf8('abc'), utf8('ab'))).toBe(false);
  });
});
