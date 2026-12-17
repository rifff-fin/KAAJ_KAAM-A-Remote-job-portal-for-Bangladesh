// Two-step verification: current method, authenticator setup/disable, backup codes.
import { useCallback, useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Mail, RefreshCw, ShieldOff, Smartphone } from 'lucide-react';
import API from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Badge, Button, Card, CardHeader, Input, Modal, Spinner } from '../../components/ui';
import OtpInput from '../../components/auth/OtpInput';
import PasswordInput from '../../components/auth/PasswordInput';
import { errorCode, errorMessage, redirectIfSessionExpired } from '../../components/auth/errors';
import { fmtDate } from '../common/format';
import BackupCodesPanel from './BackupCodesPanel';
import TotpSetupModal from './TotpSetupModal';

const formatBackupCode = (raw) => {
  const clean = raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

function DisableTotpModal({ open, onClose, onDisabled }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) { setPassword(''); setCode(''); setUseBackup(false); setError(null); }
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) { setError('Enter your password.'); return; }
    const ok = useBackup ? code.replace(/-/g, '').length === 8 : /^\d{6}$/.test(code);
    if (!ok) { setError(useBackup ? 'Enter a backup code (xxxx-xxxx).' : 'Enter the 6-digit code from your app.'); return; }
    setLoading(true); setError(null);
    try {
      await API.post('/auth/2fa/totp/disable', { password, code }, { skipAuthRedirect: true });
      onDisabled();
    } catch (err) {
      if (redirectIfSessionExpired(err)) return;
      setCode('');
      setError(errorCode(err) === 'INVALID_CODE' ? "That code isn't right." : errorMessage(err, "Couldn't turn off the authenticator app."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Turn off the authenticator app?"
      description="Sign-in codes will be sent to your email instead."
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="disable-totp-form" variant="danger" loading={loading}>Turn off</Button>
        </>
      )}
    >
      <form id="disable-totp-form" onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert variant="error">{error}</Alert>}
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        {useBackup ? (
          <Input
            label="Backup code"
            placeholder="xxxx-xxxx"
            className="font-mono tracking-widest"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(formatBackupCode(e.target.value))}
            maxLength={9}
          />
        ) : (
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Code from your authenticator app</p>
            <OtpInput value={code} onChange={setCode} disabled={loading} invalid={Boolean(error)} label="Code from your authenticator app" />
          </div>
        )}
        <button
          type="button"
          onClick={() => { setUseBackup((b) => !b); setCode(''); setError(null); }}
          className="text-sm font-medium text-brand-700 hover:text-brand-800"
        >
          {useBackup ? 'Use a code from the app instead' : "Lost your phone? Use a backup code"}
        </button>
      </form>
    </Modal>
  );
}

function RegenerateCodesModal({ open, onClose, onDone }) {
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) { setCode(''); setCodes(null); setSaved(false); setError(null); }
  }, [open]);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) { setError('Enter the 6-digit code from your app.'); return; }
    setLoading(true); setError(null);
    try {
      const { data } = await API.post('/auth/2fa/backup-codes', { code: value });
      setCodes(Array.isArray(data?.backupCodes) ? data.backupCodes : []);
      onDone();
    } catch (err) {
      setCode('');
      setError(errorCode(err) === 'INVALID_CODE' ? "That code isn't right." : errorMessage(err, "Couldn't create new backup codes."));
    } finally {
      setLoading(false);
    }
  };

  const mustConfirm = Boolean(codes?.length) && !saved;

  return (
    <Modal
      open={open}
      onClose={mustConfirm ? undefined : onClose}
      title="New backup codes"
      description={codes ? undefined : 'Your old backup codes stop working as soon as new ones are created.'}
      footer={codes ? (
        <Button onClick={onClose} disabled={mustConfirm}>Done</Button>
      ) : (
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={loading} onClick={() => submit()}>Create new codes</Button>
        </>
      )}
    >
      {codes ? (
        <BackupCodesPanel codes={codes} confirmed={saved} onConfirmChange={setSaved} />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
          {error && <Alert variant="error">{error}</Alert>}
          <p className="text-sm text-ink-muted">Enter a code from your authenticator app to confirm.</p>
          <OtpInput value={code} onChange={setCode} onComplete={submit} autoFocus disabled={loading} invalid={Boolean(error)} label="Code from your authenticator app" />
        </form>
      )}
    </Modal>
  );
}

function MethodRow({ icon, title, description, badge, action }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4 sm:flex-row sm:items-center">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-ink-muted">{icon}</span>
      <div className="flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium text-ink">{title}{badge}</p>
        <p className="mt-0.5 text-sm text-ink-muted">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default function TwoFactorCard() {
  const { user, refresh } = useAuth();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null); // 'setup' | 'disable' | 'regenerate'
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data } = await API.get('/auth/2fa/status');
      setStatus(data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load your two-step verification settings."));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const afterChange = (message) => {
    load();
    refresh(); // the cached user carries twoFactor.method
    if (message) setNotice(message);
  };

  const totp = status?.method === 'totp';
  const remaining = status?.backupCodesRemaining;

  return (
    <Card>
      <CardHeader
        icon={<Fingerprint size={18} aria-hidden="true" />}
        title="Two-step verification"
        subtitle="Every sign-in needs your password and a one-time code."
        action={status && <Badge variant="success">On</Badge>}
      />

      {notice && <Alert variant="success" className="mb-4" onClose={() => setNotice(null)}>{notice}</Alert>}
      {error && (
        <Alert variant="error" className="mb-4">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {error}
            <Button size="sm" variant="outline" onClick={load} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Retry</Button>
          </span>
        </Alert>
      )}

      {!status && !error && <div className="flex justify-center py-6 text-brand-600"><Spinner label="Loading" /></div>}

      {status && !totp && (
        <div className="space-y-3">
          <MethodRow
            icon={<Mail size={18} aria-hidden="true" />}
            title="Email code"
            badge={<Badge variant="brand">Current method</Badge>}
            description="A 6-digit code is emailed to you each time you sign in. It expires after 5 minutes."
          />
          <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 shadow-card">
              <Smartphone size={18} aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                Authenticator app <Badge variant="success">Recommended</Badge>
              </p>
              <p className="mt-0.5 text-sm text-ink-muted">Codes are generated on your phone (RFC 6238 TOTP), work offline and don&apos;t depend on email.</p>
            </div>
            <Button onClick={() => setModal('setup')} className="shrink-0">Set up</Button>
          </div>
          {user?.role === 'admin' && (
            <Alert variant="warning" title="Administrators need an authenticator app">
              Sensitive admin actions, such as key rotation, require a fresh code from an authenticator app.
            </Alert>
          )}
        </div>
      )}

      {status && totp && (
        <div className="space-y-3">
          <MethodRow
            icon={<Smartphone size={18} aria-hidden="true" />}
            title="Authenticator app"
            badge={<Badge variant="success">Current method</Badge>}
            description={status.totpEnabledAt ? `Turned on ${fmtDate(status.totpEnabledAt)}.` : 'Sign in with the 6-digit code from your app.'}
          />
          <MethodRow
            icon={<KeyRound size={18} aria-hidden="true" />}
            title="Backup codes"
            badge={typeof remaining === 'number' && (
              <Badge variant={remaining <= 3 ? 'warning' : 'neutral'}>{remaining} left</Badge>
            )}
            description={typeof remaining === 'number' && remaining <= 3
              ? 'You are running low. Create a new set so you can still sign in if you lose your phone.'
              : 'Single-use codes for when your phone is not available.'}
            action={<Button size="sm" variant="outline" onClick={() => setModal('regenerate')}>Create new codes</Button>}
          />
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setModal('disable')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-accent-700 transition-colors hover:bg-accent-50 hover:text-accent-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
            >
              <ShieldOff size={14} aria-hidden="true" /> Turn off authenticator app
            </button>
          </div>
        </div>
      )}

      <TotpSetupModal
        open={modal === 'setup'}
        onClose={() => setModal(null)}
        onEnabled={() => afterChange('Authenticator app turned on.')}
      />
      <DisableTotpModal
        open={modal === 'disable'}
        onClose={() => setModal(null)}
        onDisabled={() => { setModal(null); afterChange('Authenticator app turned off. Codes will be emailed to you.'); }}
      />
      <RegenerateCodesModal
        open={modal === 'regenerate'}
        onClose={() => setModal(null)}
        onDone={() => afterChange(null)}
      />
    </Card>
  );
}
