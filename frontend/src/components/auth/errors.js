// Helpers for reading API errors ({ message, code? } JSON bodies).
import { clearAuthData } from '../../utils/auth';
import { minutesLabel, retryAfterSeconds } from './redirects';

export const errorCode = (err) => err?.response?.data?.code || null;
export const errorStatus = (err) => err?.response?.status || null;

/** Best user-facing message for an API error. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err?.response) return "Can't reach the server. Check your connection and try again.";
  const { status, data } = err.response;
  if (status === 429) {
    const s = retryAfterSeconds(err);
    if (!s) return 'Too many attempts. Please wait a moment and try again.';
    return `Too many attempts. Try again in ${s < 60 ? `${Math.ceil(s)} seconds` : minutesLabel(s)}.`;
  }
  return data?.message || fallback;
}

/** Per-field errors from a 400 response ({ errors: { field: message } }). */
export const fieldErrors = (err) => {
  const errors = err?.response?.data?.errors;
  return errors && typeof errors === 'object' && !Array.isArray(errors) ? errors : {};
};

/**
 * For calls made with skipAuthRedirect (password re-confirmation, where a wrong
 * password must not sign the user out): if the session itself has expired,
 * go to the login page as the API interceptor would. Returns true if it did.
 */
export function redirectIfSessionExpired(err) {
  if (errorStatus(err) !== 401 || errorCode(err) !== 'SESSION_EXPIRED') return false;
  clearAuthData();
  const { pathname, search } = window.location;
  window.location.assign(`/login?next=${encodeURIComponent(pathname + search)}`);
  return true;
}
