// Step 2 of login and signup: the 6-digit code (email OTP or authenticator app),
// or a backup code for authenticator users.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound, Mail, RefreshCw, Smartphone } from 'lucide-react';
import API from '../../api';
import { Alert, Button, Input } from '../ui';
import OtpInput from './OtpInput';
import { errorCode, errorMessage, errorStatus } from './errors';
import { minutesLabel, retryAfterSeconds } from './redirects';

const RESEND_COOLDOWN = 60;

const formatBackupCode = (raw) => {
  const clean = raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

/**
 * <CodeVerification challenge={{ challengeId, method, destination, devCode }}
 *   purpose="login|signup" onVerified={({ user, csrfToken }) => …}
 *   onRestart={(message) => …} onBack={() => …} />
 */
export default function CodeVerification({ challenge, purpose = 'login', onVerified, onRestart, onBack }) {
  const isEmail = challenge.method !== 'totp';
  const [challengeId, setChallengeId] = useState(challenge.challengeId);
  const [destination, setDestination] = useState(challenge.destination);
  const [devCode, setDevCode] = useState(challenge.devCode || null);
  const [code, setCode] = useState('');
  const [backupMode, setBackupMode] = useState(false);
  const [backupCode, setBackupCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [cooldown, setCooldown] = useState(isEmail ? RESEND_COOLDOWN : 0);
  const [resending, setResending] = useState(false);
  const otpRef = useRef(null);
  const backupRef = useRef(null);

  // After a failed attempt (inputs re-enabled), put the cursor back in the code field.
  useEffect(() => {
    if (!loading && error) (backupMode ? backupRef : otpRef).current?.focus();
  }, [loading, error, backupMode]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const verify = async (value) => {
    const submitted = (value ?? (backupMode ? backupCode : code)).trim();
    if (backupMode ? submitted.replace(/[^a-z0-9]/gi, '').length !== 8 : !/^\d{6}$/.test(submitted)) {
      setError(backupMode ? 'Enter your 8-character backup code (xxxx-xxxx).' : 'Enter all 6 digits.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const { data } = await API.post('/auth/2fa/verify', { challengeId, code: submitted }, { skipAuthRedirect: true });
      onVerified(data);
    } catch (err) {
      const status = errorStatus(err);
      const codeName = errorCode(err);
      const data = err.response?.data || {};
      if (status === 410 || codeName === 'CHALLENGE_EXPIRED') {
        onRestart('Your verification code expired. Please start again.');
        return;
      }
      if (status === 423 || codeName === 'ACCOUNT_LOCKED') {
        const s = retryAfterSeconds(err);
        onRestart(`Too many failed attempts. Your account is locked${s ? ` for ${minutesLabel(s)}` : ''}.`);
        return;
      }
      if (codeName === 'INVALID_CODE' && data.attemptsLeft === 0) {
        onRestart('Too many incorrect codes. Please start again.');
        return;
      }
      if (codeName === 'INVALID_CODE') {
        const left = Number(data.attemptsLeft);
        setError(`That code isn't right.${Number.isFinite(left) ? ` ${left} attempt${left === 1 ? '' : 's'} left.` : ''}`);
      } else {
        setError(errorMessage(err, 'Verification failed. Please try again.'));
      }
      setCode('');
      setBackupCode('');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const { data } = await API.post('/auth/2fa/resend', { challengeId }, { skipAuthRedirect: true });
      if (data?.challengeId) setChallengeId(data.challengeId);
      if (data?.destination) setDestination(data.destination);
      setDevCode(data?.devCode || null);
      setCode('');
      setInfo('A new code is on its way.');
      setCooldown(RESEND_COOLDOWN);
      otpRef.current?.focus();
    } catch (err) {
      if (errorStatus(err) === 410 || errorCode(err) === 'CHALLENGE_EXPIRED') {
        onRestart('Your verification code expired. Please start again.');
        return;
      }
      const s = retryAfterSeconds(err);
      if (s) setCooldown(Math.ceil(s));
      setError(errorMessage(err, "Couldn't send a new code."));
    } finally {
      setResending(false);
    }
  };

  const toggleBackup = () => {
    setBackupMode((b) => !b);
    setError(null);
    setCode('');
    setBackupCode('');
  };

  const Icon = backupMode ? KeyRound : isEmail ? Mail : Smartphone;
  const title = purpose === 'signup'
    ? 'Verify your email'
    : backupMode ? 'Use a backup code' : isEmail ? 'Check your email' : 'Two-step verification';

  return (
    <div>
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon size={24} aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">{title}</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          {backupMode
            ? 'Enter one of the backup codes you saved when you set up your authenticator app. Each code works once.'
            : isEmail
              ? <>We sent a code to <span className="font-medium text-ink">{destination || 'your email'}</span>. It expires in 5 minutes.</>
              : 'Enter the code from your authenticator app.'}
        </p>
      </div>

      {devCode && isEmail && !backupMode && (
        <Alert variant="warning" title="Demo mode" className="mb-4">
          Your code is <span className="font-mono font-semibold tracking-widest">{devCode}</span>. It is shown here only
          because the server operator turned on demo code display; normally it arrives by email only.
        </Alert>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); verify(); }}
        className="space-y-5"
        noValidate
      >
        {backupMode ? (
          <Input
            ref={backupRef}
            label="Backup code"
            placeholder="xxxx-xxxx"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
            value={backupCode}
            onChange={(e) => setBackupCode(formatBackupCode(e.target.value))}
            leftIcon={<KeyRound size={16} aria-hidden="true" />}
            className="font-mono tracking-widest"
            error={error || undefined}
            maxLength={9}
          />
        ) : (
          <div>
            <OtpInput
              ref={otpRef}
              value={code}
              onChange={(v) => { setCode(v); if (error) setError(null); }}
              onComplete={(v) => verify(v)}
              autoFocus
              disabled={loading}
              invalid={Boolean(error)}
              label={isEmail ? 'Code from your email' : 'Code from your authenticator app'}
            />
            {error && <p className="mt-3 text-center text-sm text-accent-700" role="alert">{error}</p>}
          </div>
        )}

        {info && <p className="text-center text-sm text-brand-700" role="status">{info}</p>}

        <Button type="submit" fullWidth size="lg" loading={loading}>
          {purpose === 'signup' ? 'Verify and create account' : 'Verify and sign in'}
        </Button>
      </form>

      <div className="mt-5 flex flex-col items-center gap-2 text-sm">
        {isEmail && (
          <p className="text-ink-muted">
            Didn&apos;t get it?{' '}
            <button
              type="button"
              onClick={resend}
              disabled={cooldown > 0 || resending}
              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800 disabled:cursor-not-allowed disabled:text-ink-subtle"
            >
              <RefreshCw size={14} className={resending ? 'animate-spin' : ''} aria-hidden="true" />
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </p>
        )}
        {!isEmail && (
          <button type="button" onClick={toggleBackup} className="font-medium text-brand-700 hover:text-brand-800">
            {backupMode ? 'Use the code from my authenticator app' : 'Use a backup code'}
          </button>
        )}
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack} leftIcon={<ArrowLeft size={14} aria-hidden="true" />}>
            {purpose === 'signup' ? 'Back to sign up' : 'Back to sign in'}
          </Button>
        )}
      </div>
    </div>
  );
}
