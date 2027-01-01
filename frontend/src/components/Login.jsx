// src/components/Login.jsx
// Step 1: email + password + Turnstile → POST /auth/login (no session yet).
// Step 2: the 6-digit code → POST /auth/2fa/verify → session cookie + CSRF token.
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn, Mail } from 'lucide-react';
import API from '../api';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Input } from './ui';
import AuthLayout from './auth/AuthLayout';
import CodeVerification from './auth/CodeVerification';
import PasswordInput from './auth/PasswordInput';
import TurnstileWidget from './auth/TurnstileWidget';
import { errorCode, errorMessage, errorStatus } from './auth/errors';
import { minutesLabel, retryAfterSeconds, roleHome, safeNext } from './auth/redirects';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Messages for redirects that end the session on purpose (?reason=…).
const REASONS = {
  'signed-out-everywhere': 'You were signed out of all devices.',
  idle: 'You were signed out because you were inactive. Please sign in again.',
  expired: 'Your session reached its time limit. Please sign in again.',
  'session-key-rotated': 'The session key was rotated, which ended every session. Please sign in again.',
};

export default function Login() {
  const { completeLogin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(() => {
    const reason = REASONS[params.get('reason')];
    if (reason) return { variant: 'info', message: reason };
    return next ? { variant: 'info', message: 'Please sign in to continue.' } : null;
  });
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const turnstileRef = useRef(null);
  const [challenge, setChallenge] = useState(null);

  const finish = (data) => {
    completeLogin(data.user, data.csrfToken, data.sessionTimeout);
    navigate(next || roleHome(data.user), { replace: true });
  };

  const validate = () => {
    const e = {};
    if (!form.email.trim()) e.email = 'Enter your email address';
    else if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email address';
    if (!form.password) e.password = 'Enter your password';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const loginError = (err) => {
    const status = errorStatus(err);
    const code = errorCode(err);
    const data = err.response?.data || {};
    if (status === 423 || code === 'ACCOUNT_LOCKED') {
      const s = retryAfterSeconds(err);
      return {
        variant: 'error',
        title: 'Account temporarily locked',
        message: `Too many failed sign-in attempts. Try again${s ? ` in ${minutesLabel(s)}` : ' later'}.`,
      };
    }
    if (code === 'ACCOUNT_SUSPENDED') {
      return {
        variant: 'error',
        title: 'Account suspended',
        message: data.message || 'This account has been suspended. Contact support if you think this is a mistake.',
      };
    }
    if (status === 401) return { variant: 'error', message: 'Invalid email or password.' };
    return { variant: 'error', message: errorMessage(err, 'Sign-in failed. Please try again.') };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);
    if (!validate()) return;
    if (!turnstileToken) {
      setAlert({ variant: 'warning', message: 'Please complete the security check.' });
      return;
    }

    setLoading(true);
    try {
      const { data } = await API.post(
        '/auth/login',
        { email: form.email.trim(), password: form.password, turnstileToken },
        { skipAuthRedirect: true }
      );
      if (data?.user && !data.mfaRequired) {
        finish(data);
        return;
      }
      setChallenge({
        challengeId: data.challengeId,
        method: data.method,
        destination: data.destination,
        devCode: data.devCode,
      });
    } catch (err) {
      setAlert(loginError(err));
      turnstileRef.current?.reset(); // Turnstile tokens are single-use
    } finally {
      setLoading(false);
    }
  };

  const backToStepOne = (message) => {
    setChallenge(null);
    setForm((f) => ({ ...f, password: '' }));
    setTurnstileToken(null);
    setAlert(message ? { variant: 'warning', message } : null);
  };

  if (challenge) {
    return (
      <AuthLayout>
        <CodeVerification
          challenge={challenge}
          purpose="login"
          onVerified={finish}
          onRestart={backToStepOne}
          onBack={() => backToStepOne(null)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      footer={(
        <>
          New to KAAJ KAAM?{' '}
          <Link to="/signup" className="font-medium text-brand-700 hover:text-brand-800">Create an account</Link>
        </>
      )}
    >
      <div className="mb-6 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Welcome back</h1>
        <p className="mt-1.5 text-sm text-ink-muted">Sign in to your account. We&apos;ll ask for a one-time code next.</p>
      </div>

      {alert && (
        <Alert variant={alert.variant} title={alert.title} onClose={() => setAlert(null)} className="mb-5">
          {alert.message}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@example.com"
          leftIcon={<Mail size={16} aria-hidden="true" />}
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          error={errors.email}
          autoFocus
        />

        <PasswordInput
          label="Password"
          autoComplete="current-password"
          placeholder="Your password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          error={errors.password}
        />

        <TurnstileWidget ref={turnstileRef} onToken={setTurnstileToken} />

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={loading}
          disabled={!turnstileToken}
          leftIcon={<LogIn size={18} aria-hidden="true" />}
        >
          {loading ? 'Signing in…' : 'Continue'}
        </Button>
        {!turnstileToken && (
          <p className="text-center text-xs text-ink-subtle">Waiting for the security check to finish…</p>
        )}
      </form>
    </AuthLayout>
  );
}
