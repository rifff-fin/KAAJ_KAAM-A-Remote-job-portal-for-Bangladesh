// Client-side copy of the server's password policy (backend/security/passwords.js
// validatePasswordPolicy). The server checks again; this only gives live feedback.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Each rule: { id, label, ok }. */
export function passwordChecks(password, { email = '', name = '' } = {}) {
  const pw = String(password || '');
  const lower = pw.toLowerCase();
  const sameAsEmail = Boolean(email) && lower === String(email).trim().toLowerCase();
  const sameAsName = Boolean(name) && lower === String(name).trim().toLowerCase();
  return [
    { id: 'length', label: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters`, ok: pw.length >= PASSWORD_MIN && pw.length <= PASSWORD_MAX },
    { id: 'letter', label: 'At least one letter (A–Z)', ok: /[A-Za-z]/.test(pw) },
    { id: 'digit', label: 'At least one number (0–9)', ok: /[0-9]/.test(pw) },
    { id: 'personal', label: 'Not the same as your email or name', ok: pw.length > 0 && !sameAsEmail && !sameAsName },
  ];
}

/** First failing rule as a message, or null when the password is acceptable. */
export function validatePassword(password, context) {
  const failed = passwordChecks(password, context).find((c) => !c.ok);
  if (!failed) return null;
  switch (failed.id) {
    case 'length': return `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`;
    case 'letter':
    case 'digit': return 'Password must contain letters and numbers';
    default: return 'Password must not be your email or name';
  }
}

/**
 * A simple strength estimate (no dictionary): 0 = empty … 4 = strong.
 * Rewards length and character variety; the policy rules above are what the server enforces.
 */
export function passwordStrength(password) {
  const pw = String(password || '');
  if (!pw) return { score: 0, label: '' };
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  let score = 0;
  if (pw.length >= PASSWORD_MIN) score += 1;
  if (pw.length >= 12) score += 1;
  if (pw.length >= 16) score += 1;
  score += Math.max(0, classes - 1);
  if (/^(.)\1+$/.test(pw) || /^(?:0123|1234|abcd|qwer|pass)/i.test(pw)) score -= 1;
  score = Math.max(1, Math.min(4, Math.round(score * 0.8)));
  return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] };
}
