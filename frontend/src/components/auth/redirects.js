// Where to send a user after sign-in, and a guard against open redirects.

/** Landing page for a signed-in user. Regular users keep the old behaviour (home). */
export const roleHome = (user) => (user?.role === 'admin' ? '/admin' : '/');

/**
 * Returns `next` only if it is a same-site path ("/orders?x=1"), never an
 * absolute or protocol-relative URL ("https://evil", "//evil", "/\\evil").
 */
export const safeNext = (next) => {
  if (typeof next !== 'string' || !next.startsWith('/')) return null;
  if (next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next.startsWith('/login') || next.startsWith('/signup')) return null;
  return next;
};

/** Seconds to wait from a 423/429 response (body `retryAfter` or the Retry-After header). */
export const retryAfterSeconds = (error) => {
  const body = Number(error?.response?.data?.retryAfter);
  if (Number.isFinite(body) && body > 0) return body;
  const header = Number(error?.response?.headers?.['retry-after']);
  return Number.isFinite(header) && header > 0 ? header : null;
};

export const minutesLabel = (seconds) => {
  const m = Math.max(1, Math.ceil(seconds / 60));
  return `${m} minute${m === 1 ? '' : 's'}`;
};
