// Authenticator-app setup: confirm password → scan QR / enter key + first code
// → backup codes (shown once). The QR code is only an encoding of the
// otpauth:// URI; the 20-byte secret is generated and encrypted by the server.
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, Check } from 'lucide-react';
import API from '../../api';
import { Alert, Button, Modal, cn } from '../../components/ui';
import OtpInput from '../../components/auth/OtpInput';
import PasswordInput from '../../components/auth/PasswordInput';
import { errorCode, errorMessage, redirectIfSessionExpired } from '../../components/auth/errors';
import CopyButton from '../common/CopyButton';
import BackupCodesPanel from './BackupCodesPanel';

const STEPS = [
  { id: 'password', label: 'Confirm password' },
  { id: 'scan', label: 'Scan & verify' },
  { id: 'codes', label: 'Backup codes' },
];

function Stepper({ step }) {
  const index = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="mb-5 flex items-center gap-2 text-xs" aria-label="Setup progress">
      {STEPS.map((s, i) => (
        <li key={s.id} className="flex flex-1 items-center gap-2" aria-current={i === index ? 'step' : undefined}>
          <span className={cn(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-semibold',
            i < index ? 'bg-brand-600 text-white' : i === index ? 'bg-brand-100 text-brand-800 ring-2 ring-brand-600' : 'bg-surface-sunken text-ink-subtle'
          )}>
            {i < index ? <Check size={12} aria-hidden="true" /> : i + 1}
          </span>
          <span className={cn('hidden sm:inline', i === index ? 'font-medium text-ink' : 'text-ink-muted')}>{s.label}</span>
          {i < STEPS.length - 1 && <span className="h-px flex-1 bg-line" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

const groupSecret = (secret) => (secret || '').replace(/\s+/g, '').match(/.{1,4}/g)?.join(' ') || '';

export default function TotpSetupModal({ open, onClose, onEnabled }) {
  const [step, setStep] = useState('password');
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setStep('password'); setPassword(''); setSetup(null); setCode('');
      setBackupCodes([]); setSaved(false); setError(null);
    }
  }, [open]);

  const startSetup = async (e) => {
    e.preventDefault();
    if (!password) { setError('Enter your password.'); return; }
    setLoading(true); setError(null);
    try {
      const { data } = await API.post('/auth/2fa/totp/setup', { password }, { skipAuthRedirect: true });
      setSetup({ otpauthUri: data.otpauthUri, secret: data.secret });
      setPassword('');
      setStep('scan');
    } catch (err) {
      if (redirectIfSessionExpired(err)) return;
      setError(errorMessage(err, "Couldn't start the setup. Check your password and try again."));
    } finally {
      setLoading(false);
    }
  };

  const enable = async (value = code) => {
    if (!/^\d{6}$/.test(value)) { setError('Enter the 6-digit code from the app.'); return; }
    setLoading(true); setError(null);
    try {
      const { data } = await API.post('/auth/2fa/totp/enable', { code: value });
      setBackupCodes(Array.isArray(data?.backupCodes) ? data.backupCodes : []);
      setStep('codes');
      onEnabled?.();
    } catch (err) {
      setCode('');
      setError(errorCode(err) === 'INVALID_CODE'
        ? "That code didn't match. Check the time on your phone and try the newest code."
        : errorMessage(err, "Couldn't enable the authenticator app."));
    } finally {
      setLoading(false);
    }
  };

  const finished = step === 'codes';
  // Once codes are on screen, closing requires the "I saved them" confirmation.
  const mustConfirm = finished && backupCodes.length > 0 && !saved;
  const close = mustConfirm ? undefined : onClose;

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title="Set up an authenticator app"
      description="Use Google Authenticator, Microsoft Authenticator, or any app that supports TOTP codes."
      footer={finished ? (
        <Button onClick={onClose} disabled={mustConfirm}>Done</Button>
      ) : null}
    >
      <Stepper step={step} />

      {error && <Alert variant="error" className="mb-4" onClose={() => setError(null)}>{error}</Alert>}

      {step === 'password' && (
        <form onSubmit={startSetup} className="space-y-4">
          <p className="text-sm text-ink-muted">For your security, confirm your password before changing two-step verification.</p>
          <PasswordInput
            label="Current password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={loading} rightIcon={<ArrowRight size={16} aria-hidden="true" />}>Continue</Button>
          </div>
        </form>
      )}

      {step === 'scan' && setup && (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-[auto,1fr] sm:items-start">
            <div className="mx-auto rounded-xl border border-line bg-white p-3 shadow-card">
              <QRCodeSVG value={setup.otpauthUri} size={176} level="M" marginSize={1} title="QR code for your authenticator app" />
            </div>
            <div className="space-y-3 text-sm">
              <ol className="list-decimal space-y-1.5 pl-5 text-ink-muted">
                <li>Open your authenticator app and add a new account.</li>
                <li>Scan this QR code, or type the setup key below.</li>
                <li>Enter the 6-digit code the app shows.</li>
              </ol>
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">Setup key</p>
                <div className="flex items-start gap-2 rounded-lg border border-line bg-surface-muted px-3 py-2">
                  <code className="flex-1 break-all font-mono text-sm tracking-wider text-ink">{groupSecret(setup.secret)}</code>
                  <CopyButton value={(setup.secret || '').replace(/\s+/g, '')} label="Copy setup key" />
                </div>
                <p className="mt-1 text-xs text-ink-subtle">Time-based · 6 digits · 30 seconds</p>
              </div>
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); enable(); }} className="space-y-4 border-t border-line pt-5">
            <p className="text-center text-sm font-medium text-ink">Enter the code from the app</p>
            <OtpInput
              value={code}
              onChange={(v) => { setCode(v); if (error) setError(null); }}
              onComplete={enable}
              disabled={loading}
              invalid={Boolean(error)}
              label="Code from your authenticator app"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button type="submit" loading={loading}>Verify and turn on</Button>
            </div>
          </form>
        </div>
      )}

      {finished && (
        <div className="space-y-4">
          <Alert variant="success" title="Authenticator app turned on">
            From now on you&apos;ll sign in with a code from the app.
          </Alert>
          {backupCodes.length > 0 && (
            <BackupCodesPanel codes={backupCodes} confirmed={saved} onConfirmChange={setSaved} />
          )}
        </div>
      )}
    </Modal>
  );
}
