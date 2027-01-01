# KAAJ KAAM - A Remote Job Portal for Bangladesh

A modern remote job portal designed specifically for job seekers in Bangladesh.

## 🔗 Live Demo

- **Frontend**: https://kaajkaam.netlify.app/
- **Backend**: https://kaaj-kaam-a-remote-job-portal-for-9etv.onrender.com

> **Note**: The backend is hosted on Render's free tier. Free instances spin down with inactivity, which can delay requests by 50 seconds or more.

## 📊 Technology Stack

This project is built with:

| Language | Percentage |
|----------|-----------|
| JavaScript | 92.9% |
| TypeScript | 6.2% |
| Other | 0.9% |

## 📝 About

KAAJ KAAM is a dedicated job portal platform that connects remote job opportunities with professionals in Bangladesh, making it easier to find and apply for global remote positions.

## 🔐 CSE447 Security Edition

For BRAC University CSE447 (Cryptography and Cryptanalysis), the portal was extended with a security layer built on our own from-scratch cryptography. This group work was done by Afia Tasnim (23301678), Mobushir Ahmed (22201598) and Abdullah Al Rifat (22201979).

- Identity and contact data are encrypted with **EC-ElGamal (secp256k1)**. Posts, chat, profiles and other written content are encrypted with **RSA-2048 OAEP**.
- Every ciphertext carries an **HMAC-SHA256** tag. Passwords use **PBKDF2-SHA256** with a per-user salt.
- **Two-step verification:** email code, authenticator app (TOTP) or backup codes.
- A **key management module**: root key, five data keys, and rotation with re-encryption.
- **RBAC** (buyer, seller, admin), **secure sessions** (HttpOnly cookie, CSRF token, idle timeout, hijack detection) and an HMAC-chained **audit log**.

### Run locally

Requirements: Node.js 20+, and a MongoDB database (Atlas or local).

```bash
# backend
cd backend
npm install
# create a .env file with MONGO_CONN, MONGO_DB_NAME, EMAIL_USER, EMAIL_PASSWORD,
# CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET
npm run kms:root-key -- --write-env   # adds KMS_ROOT_KEY to .env (keep it secret, back it up)
ADMIN_PASSWORD='choose-a-strong-pass-2026' npm run admin:create -- --email admin@example.com --name "Admin"
npm run dev                           # http://localhost:8080

# frontend (second terminal)
cd frontend
npm install
# create a .env file with VITE_API_URL, VITE_SOCKET_URL, VITE_TURNSTILE_SITE_KEY
npm run dev                           # http://localhost:3000
```

**Session time:** users are signed out after 30 minutes without activity, or 12 hours at most. Background polling doesn't count as activity. `SESSION_IDLE_MINUTES` and `SESSION_MAX_MINUTES` can shorten these limits. `npm run dev` uses 2 minutes, set in `backend/nodemon.json`, so the sign-out is easy to demonstrate.

Tests (110 security tests on an in-memory database; never touches the real one):

```bash
cd backend
npm run test:security
```

---

*Last Updated: 2027-01-01*
