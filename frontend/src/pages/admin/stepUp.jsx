// Step-up authentication for admin requests.
// Any admin call may fail with 403 STEP_UP_REQUIRED (the session needs a second
// factor entered in the last 10 minutes). useStepUp().run(fn) catches that,
// shows one shared code modal, and retries fn once after a successful code.
// 403 TOTP_REQUIRED means the admin must first enable an authenticator app.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import API from '../../api';
import { Alert, Button, Modal, Spinner } from '../../components/ui';
import OtpInput from '../../components/auth/OtpInput';
import { errorCode, errorMessage } from '../../components/auth/errors';

const StepUpContext = createContext(null);

export const STEP_UP_CANCELLED = 'STEP_UP_CANCELLED';

function StepUpModal({ open, onSuccess, onCancel, onTotpRequired }) {
  const [start, setStart] = useState(null); // { method, destination, devCode }
  const [starting, setStarting] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const begin = useCallback(async () => {
    setStarting(true); setError(null); setCode(''); setStart(null);
    try {
      const { data } = await API.post('/auth/2fa/step-up/start');
      setStart(data);
    } catch (err) {
      if (errorCode(err) === 'TOTP_REQUIRED') { onTotpRequired(); return; }
      setError(errorMessage(err, "Couldn't start verification."));
    } finally {
      setStarting(false);
    }
  }, [onTotpRequired]);

  useEffect(() => { if (open) begin(); }, [open, begin]);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) { setError('Enter all 6 digits.'); return; }
    setLoading(true); setError(null);
    try {
      await API.post('/auth/2fa/step-up', { code: value });
      onSuccess();
    } catch (err) {
      setCode('');
      const c = errorCode(err);
      if (c === 'TOTP_REQUIRED') { onTotpRequired(); return; }
      if (c === 'CHALLENGE_EXPIRED') { setError('That code expired. A new one is on its way.'); begin(); return; }
      if (c === 'INVALID_CODE') {
        const left = err.response?.data?.attemptsLeft;
        setError(`That code isn't right.${typeof left === 'number' ? ` ${left} attempt${left === 1 ? '' : 's'} left.` : ''}`);
      } else {
        setError(errorMessage(err, 'Verification failed.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const totp = start?.method === 'totp';

  return (
    <Modal
      open={open}
      onClose={onCancel}
      size="sm"
      title="Confirm it's you"
      description="This admin action needs a fresh verification code (valid for 10 minutes)."
      footer={(
        <>
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => submit()} loading={loading} disabled={!start}>Verify</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          <p className="text-sm text-ink-muted">
            {starting && 'Preparing…'}
            {start && (totp
              ? 'Enter the code from your authenticator app.'
              : <>We sent a code to <span className="font-medium text-ink">{start.destination || 'your email'}</span>.</>)}
          </p>
        </div>

        {start?.devCode && (
          <Alert variant="warning" title="Demo mode">
            Your code is <span className="font-mono font-semibold tracking-widest">{start.devCode}</span>. Shown only because demo code display is on.
          </Alert>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        {starting && <div className="flex justify-center py-2 text-brand-600"><Spinner /></div>}
        {start && (
          <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <OtpInput
              value={code}
              onChange={(v) => { setCode(v); if (error) setError(null); }}
              onComplete={submit}
              autoFocus
              disabled={loading}
              invalid={Boolean(error)}
              label={totp ? 'Code from your authenticator app' : 'Code from your email'}
            />
          </form>
        )}
      </div>
    </Modal>
  );
}

export function StepUpProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [totpRequired, setTotpRequired] = useState(false);
  const pending = useRef(null); // { promise, resolve, reject }

  const requestStepUp = useCallback(() => {
    if (!pending.current) {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      pending.current = { promise, resolve, reject };
      setOpen(true);
    }
    return pending.current.promise;
  }, []);

  const settle = useCallback((ok, err) => {
    const p = pending.current;
    pending.current = null;
    setOpen(false);
    if (!p) return;
    if (ok) p.resolve();
    else p.reject(err);
  }, []);

  const cancelled = (code = STEP_UP_CANCELLED) => Object.assign(new Error('Verification cancelled'), { code });

  const onTotpRequired = useCallback(() => {
    setTotpRequired(true);
    settle(false, cancelled('TOTP_REQUIRED'));
  }, [settle]);

  const run = useCallback(async (fn) => {
    try {
      return await fn();
    } catch (err) {
      const code = errorCode(err);
      if (code === 'TOTP_REQUIRED') { setTotpRequired(true); throw err; }
      if (code !== 'STEP_UP_REQUIRED') throw err;
      await requestStepUp();
      return fn();
    }
  }, [requestStepUp]);

  const value = useMemo(() => ({ run, totpRequired, clearTotpRequired: () => setTotpRequired(false) }), [run, totpRequired]);

  return (
    <StepUpContext.Provider value={value}>
      {children}
      <StepUpModal
        open={open}
        onSuccess={() => settle(true)}
        onCancel={() => settle(false, cancelled())}
        onTotpRequired={onTotpRequired}
      />
    </StepUpContext.Provider>
  );
}

/** useStepUp() → { run(fn), totpRequired, clearTotpRequired() } */
export function useStepUp() {
  const ctx = useContext(StepUpContext);
  if (!ctx) throw new Error('useStepUp must be used inside <StepUpProvider>');
  return ctx;
}

/** Message for an admin request failure, including a cancelled step-up. */
export function adminError(err, fallback) {
  const code = err?.code || errorCode(err);
  if (code === STEP_UP_CANCELLED || code === 'STEP_UP_REQUIRED') return 'This needs a fresh verification code. Try again and enter the code.';
  if (code === 'TOTP_REQUIRED') return 'Turn on an authenticator app in Security settings first.';
  if (code === 'FORBIDDEN') return "Your account doesn't have permission for this.";
  return errorMessage(err, fallback);
}
