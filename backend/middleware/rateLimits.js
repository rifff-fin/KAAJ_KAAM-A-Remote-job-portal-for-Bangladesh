// backend/middleware/rateLimits.js
// Brute-force and abuse limits (per client IP; `trust proxy` is set in index.js so
// req.ip is the real client behind Render/Netlify).
const rateLimit = require('express-rate-limit');

const skip = () => process.env.NODE_ENV === 'test' && process.env.TEST_RATE_LIMITS !== 'true';

const limiter = (windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  skip,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    const retryAfter = Math.ceil(options.windowMs / 1000);
    res.status(429).json({ code: 'RATE_LIMITED', message, retryAfter });
  }
});

module.exports = {
  // Password attempts (login + signup): 20 per 15 minutes per IP.
  authLimiter: limiter(15 * 60 * 1000, 20, 'Too many attempts. Please wait a few minutes and try again.'),
  // Code checks and resends: 30 per 15 minutes per IP (each challenge also allows only 5 tries).
  codeLimiter: limiter(15 * 60 * 1000, 30, 'Too many code attempts. Please wait a few minutes.'),
  // Password change / TOTP setup (these verify the password): 10 per 15 minutes.
  sensitiveLimiter: limiter(15 * 60 * 1000, 10, 'Too many attempts. Please wait a few minutes.'),
  // Everything else under /api: 300 requests per minute per IP.
  apiLimiter: limiter(60 * 1000, 300, 'Too many requests. Please slow down.')
};
