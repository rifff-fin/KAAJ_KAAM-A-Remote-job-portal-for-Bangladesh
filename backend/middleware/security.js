// backend/middleware/security.js
// HTTP security headers (written by hand instead of a library) and request
// sanitising against NoSQL operator injection.

const isProduction = () => process.env.NODE_ENV === 'production';

/** Headers for a JSON API: nothing here should ever be framed, sniffed or embedded. */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (isProduction()) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/** Responses with personal or security data must not be stored by browsers or proxies. */
function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

const MAX_DEPTH = 10;

// Removes keys that start with "$" or contain "." from user input, so a body such
// as { "email": { "$ne": null } } can't turn into a MongoDB operator.
function clean(value, depth = 0) {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = clean(value[i], depth + 1);
    return value;
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
}

function sanitizeRequest(req, res, next) {
  if (req.body && typeof req.body === 'object') clean(req.body);
  if (req.params && typeof req.params === 'object') clean(req.params);
  if (req.query && typeof req.query === 'object') {
    const q = clean({ ...req.query });
    Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true, enumerable: true });
  }
  next();
}

module.exports = { securityHeaders, sanitizeRequest, noStore, clean };
