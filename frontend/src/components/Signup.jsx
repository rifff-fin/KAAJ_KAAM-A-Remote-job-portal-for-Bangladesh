// src/components/Signup.jsx
// Account details + Turnstile → POST /auth/signup → email code (CodeVerification)
// → POST /auth/2fa/verify → session. The server encrypts name, email and phone
// with EC-ElGamal before they are stored.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Briefcase, Laptop, Lock, Mail, Phone, User, UserPlus } from 'lucide-react';
import API from '../api';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Input, cn } from './ui';
import AuthLayout from './auth/AuthLayout';
import CodeVerification from './auth/CodeVerification';
import PasswordChecklist from './auth/PasswordChecklist';
import PasswordInput from './auth/PasswordInput';
import TurnstileWidget from './auth/TurnstileWidget';
import { validatePassword } from './auth/passwordPolicy';
import { errorMessage, errorStatus, fieldErrors } from './auth/errors';
import { roleHome } from './auth/redirects';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BD_PHONE_RE = /^\+?8801[3-9]\d{8}$/; // same rule as the server

const ROLES = [
  { value: 'buyer', title: 'Client', text: 'I want to hire freelancers', Icon: Briefcase },
  { value: 'seller', title: 'Freelancer', text: 'I want to find work', Icon: Laptop },
];

function RolePicker({ value, onChange, error }) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-ink">
        I&apos;m joining as<span className="ml-0.5 text-accent-600">*</span>
      </legend>
      <div className="grid grid-cols-2 gap-3">
        {ROLES.map(({ value: v, title, text, Icon }) => {
          const selected = value === v;
          return (
            <label
              key={v}
              className={cn(
                'relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-3 transition-colors sm:p-4',
                'focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2',
                selected ? 'border-brand-600 bg-brand-50' : 'border-line hover:border-line-strong hover:bg-surface-muted'
              )}
            >
              <input
                type="radio"
                name="role"
                value={v}
                checked={selected}
                onChange={() => onChange(v)}
                className="sr-only"
              />
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', selected ? 'bg-brand-600 text-white' : 'bg-surface-sunken text-ink-muted')}>
                <Icon size={18} aria-hidden="true" />
              </span>
              <span>
                <span className="block font-display text-sm font-semibold text-ink">{title}</span>
                <span className="block text-xs text-ink-muted">{text}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1.5 text-xs text-accent-700">{error}</p>}
    </fieldset>
  );
}

export default function Signup() {
  const { completeLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '', role: '' });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const turnstileRef = useRef(null);
  const [challenge, setChallenge] = useState(null);

  // Preselect the role from ?role=buyer|seller (links on the home page).
  useEffect(() => {
    const role = searchParams.get('role');
    if (role === 'buyer' || role === 'seller') setForm((f) => ({ ...f, role }));
  }, [searchParams]);

  const set = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  const validate = () => {
    const e = {};
    const name = form.name.trim();
    const email = form.email.trim();
    const phone = form.phone.replace(/[\s-]/g, '');
    if (!name) e.name = 'Enter your full name';
    else if (name.length < 2 || name.length > 80) e.name = 'Name must be 2–80 characters';
    if (!email) e.email = 'Enter your email address';
    else if (!EMAIL_RE.test(email)) e.email = 'Enter a valid email address';
    if (phone && !BD_PHONE_RE.test(phone)) e.phone = 'Use a Bangladeshi mobile number, e.g. +8801712345678';
    const pw = validatePassword(form.password, { email, name });
    if (pw) e.password = pw;
    if (!form.confirmPassword) e.confirmPassword = 'Re-enter your password';
    else if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match';
    if (!form.role) e.role = 'Choose Client or Freelancer';
    setErrors(e);
    return Object.keys(e).length === 0;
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
      const phone = form.phone.replace(/[\s-]/g, '');
      const { data } = await API.post(
        '/auth/signup',
        {
          name: form.name.trim(),
          email: form.email.trim(),
          ...(phone ? { phone } : {}),
          password: form.password,
          role: form.role,
          turnstileToken,
        },
        { skipAuthRedirect: true }
      );
      if (data?.user && !data.challengeId) {
        finish(data);
        return;
      }
      setChallenge({
        challengeId: data.challengeId,
        method: 'email',
        destination: data.destination || form.email.trim(),
        devCode: data.devCode,
      });
    } catch (err) {
      const status = errorStatus(err);
      if (status === 409) {
        setErrors((errs) => ({ ...errs, email: 'This email is already registered.' }));
        setAlert({ variant: 'error', message: 'An account with this email already exists. Try signing in instead.' });
      } else {
        const perField = fieldErrors(err);
        if (Object.keys(perField).length) setErrors((errs) => ({ ...errs, ...perField }));
        setAlert({ variant: 'error', message: errorMessage(err, 'Sign-up failed. Please try again.') });
      }
      turnstileRef.current?.reset();
    } finally {
      setLoading(false);
    }
  };

  const finish = (data) => {
    completeLogin(data.user, data.csrfToken, data.sessionTimeout);
    navigate(roleHome(data.user), { replace: true });
  };

  const backToForm = (message) => {
    setChallenge(null);
    setTurnstileToken(null);
    setAlert(message ? { variant: 'warning', message } : null);
  };

  if (challenge) {
    return (
      <AuthLayout>
        <CodeVerification
          challenge={challenge}
          purpose="signup"
          onVerified={finish}
          onRestart={backToForm}
          onBack={() => backToForm(null)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      wide
      footer={(
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-brand-700 hover:text-brand-800">Sign in</Link>
        </>
      )}
    >
      <div className="mb-6 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Create your account</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Your name, email and phone are encrypted before they&apos;re stored.
        </p>
      </div>

      {alert && (
        <Alert variant={alert.variant} onClose={() => setAlert(null)} className="mb-5">
          {alert.message}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <RolePicker
          value={form.role}
          onChange={(role) => { setForm((f) => ({ ...f, role })); setErrors((errs) => ({ ...errs, role: undefined })); }}
          error={errors.role}
        />

        <Input
          label="Full name"
          required
          autoComplete="name"
          placeholder="e.g. Nusrat Jahan"
          leftIcon={<User size={16} aria-hidden="true" />}
          value={form.name}
          onChange={set('name')}
          error={errors.name}
          maxLength={80}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Email"
            required
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            leftIcon={<Mail size={16} aria-hidden="true" />}
            value={form.email}
            onChange={set('email')}
            error={errors.email}
          />
          <Input
            label="Phone (optional)"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="+8801XXXXXXXXX"
            hint="+8801XXXXXXXXX"
            leftIcon={<Phone size={16} aria-hidden="true" />}
            value={form.phone}
            onChange={set('phone')}
            error={errors.phone}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput
            label="Password"
            required
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            error={errors.password}
            maxLength={128}
          />
          <PasswordInput
            label="Confirm password"
            required
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={set('confirmPassword')}
            error={errors.confirmPassword}
            maxLength={128}
          />
        </div>

        <PasswordChecklist password={form.password} email={form.email} name={form.name} />

        <TurnstileWidget ref={turnstileRef} onToken={setTurnstileToken} />

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={loading}
          disabled={!turnstileToken}
          leftIcon={<UserPlus size={18} aria-hidden="true" />}
        >
          {loading ? 'Creating account…' : 'Create account'}
        </Button>

        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-subtle">
          <Lock size={12} aria-hidden="true" />
          Passwords are hashed with PBKDF2 and a unique salt. We never store them in plain text.
        </p>
      </form>
    </AuthLayout>
  );
}
