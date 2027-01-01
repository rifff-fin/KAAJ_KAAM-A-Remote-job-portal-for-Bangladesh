// Key management: every key version grouped by purpose, rotation with a
// confirmation, and live progress of the background re-encryption job.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, RefreshCw, RotateCw } from 'lucide-react';
import API from '../../api';
import { socket } from '../../socket';
import { clearAuthData } from '../../utils/auth';
import { Alert, Badge, Button, Card, CardHeader, LoadingState, Modal } from '../../components/ui';
import { Fingerprint, KeyStatusBadge } from '../common/KeyBits';
import { KEY_PURPOSES, purposeInfo } from '../common/cryptoInfo';
import { fmtDateTime } from '../common/format';
import { ErrorPanel, Table, useAdminData } from './adminKit';
import { adminError, useStepUp } from './stepUp';

const ORDER = ['pii', 'content', 'mac', 'bidx', 'session'];

const ROTATE_NOTES = {
  pii: 'A new secp256k1 key becomes active. The old key becomes decrypt-only while every identity field is re-encrypted, then it is destroyed.',
  content: 'A new RSA-2048 key is generated (this can take a few seconds). The old key becomes decrypt-only while all written content is re-encrypted, then it is destroyed.',
  mac: 'A new HMAC key becomes active. Existing values are re-tagged by the background job.',
  bidx: 'A new blind-index key becomes active. Email indexes and search tokens are recomputed by the background job.',
  session: null,
};

function RotationProgress({ status }) {
  if (!status || (!status.running && !status.finishedAt)) return null;
  const total = status.total || 0;
  const pct = total ? Math.min(100, Math.round((status.processed / total) * 100)) : status.running ? 5 : 100;
  const errors = status.errorCount ?? (Array.isArray(status.errors) ? status.errors.length : 0);
  const info = purposeInfo(status.purpose);

  return (
    <Card className={status.running ? 'border-brand-200' : errors ? 'border-accent-200' : 'border-emerald-200'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-display font-semibold text-ink">
          {status.running ? <Loader2 size={16} className="animate-spin text-brand-600" aria-hidden="true" /> : <RotateCw size={16} className="text-brand-600" aria-hidden="true" />}
          {status.running ? 'Re-encrypting data' : 'Re-encryption finished'} · {info.label}
        </p>
        {status.retiredKid && <span className="font-mono text-xs text-ink-muted">old key {status.retiredKid}</span>}
      </div>

      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Re-encryption progress">
        <div className={`h-full rounded-full transition-all duration-500 ${errors ? 'bg-accent-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-ink-subtle">Documents scanned</dt><dd className="font-medium text-ink tabular-nums">{status.processed ?? 0} / {total || '…'}</dd></div>
        <div><dt className="text-xs text-ink-subtle">Re-encrypted</dt><dd className="font-medium text-ink tabular-nums">{status.updated ?? 0}</dd></div>
        <div><dt className="text-xs text-ink-subtle">Errors</dt><dd className={`font-medium tabular-nums ${errors ? 'text-accent-700' : 'text-ink'}`}>{errors}</dd></div>
        <div><dt className="text-xs text-ink-subtle">Still on old key</dt><dd className="font-medium text-ink tabular-nums">{status.remaining ?? '—'}</dd></div>
      </dl>

      {!status.running && (
        <p className="mt-3 text-sm text-ink-muted">
          {status.destroyed
            ? <>Old key <span className="font-mono text-xs">{status.destroyed}</span> was destroyed: nothing refers to it any more.</>
            : errors ? 'The old key was kept (decrypt-only) because some documents failed. Check the integrity alerts.' : 'Finished.'}
          {status.finishedAt && <span className="text-ink-subtle"> · {fmtDateTime(status.finishedAt)}</span>}
        </p>
      )}
      {errors > 0 && Array.isArray(status.errors) && status.errors.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-accent-800">
          {status.errors.slice(0, 5).map((e, i) => <li key={i} className="font-mono">{[e.model, e.id, e.error].filter(Boolean).join(' · ')}</li>)}
        </ul>
      )}
    </Card>
  );
}

export default function KeysTab() {
  const { run } = useStepUp();
  const { data, loading, error, reload } = useAdminData(() => API.get('/admin/keys'), 'keys', "Couldn't load keys.");
  const [status, setStatus] = useState(null);
  const [confirm, setConfirm] = useState(null); // purpose
  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState(null);
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);
  const wasRunning = useRef(false);

  const poll = useCallback(async () => {
    clearTimeout(timer.current);
    try {
      const { data: s } = await API.get('/admin/keys/rotation-status');
      setStatus(s);
      if (s?.running) {
        wasRunning.current = true;
        timer.current = setTimeout(poll, 2000);
      } else if (wasRunning.current) {
        wasRunning.current = false;
        reload(); // the old key may now be destroyed
      }
    } catch {
      timer.current = setTimeout(poll, 4000);
    }
  }, [reload]);

  useEffect(() => {
    poll();
    return () => clearTimeout(timer.current);
  }, [poll]);

  const rotate = async () => {
    const purpose = confirm;
    setRotating(true); setRotateError(null);
    try {
      const { data: result } = await run(() => API.post('/admin/keys/rotate', { purpose }));
      if (result?.signedOut) {
        // The session key was destroyed: every session, including this one, has ended.
        try { socket.disconnect(); } catch { /* not connected */ }
        clearAuthData();
        window.location.replace('/login?reason=session-key-rotated');
        return;
      }
      setConfirm(null);
      setNotice(`Created ${result?.created?.kid}${result?.retired ? `; ${result.retired} is now decrypt-only while data is re-encrypted` : ''}.`);
      reload();
      wasRunning.current = true;
      poll();
    } catch (err) {
      if (err.response?.status === 409) {
        setConfirm(null);
        setNotice('A re-encryption job is already running.');
        wasRunning.current = true;
        poll();
      } else {
        setRotateError(adminError(err, 'Rotation failed.'));
      }
    } finally {
      setRotating(false);
    }
  };

  const keys = data?.keys || [];
  const groups = [...ORDER, ...new Set(keys.map((k) => k.purpose).filter((p) => !ORDER.includes(p)))]
    .map((purpose) => ({ purpose, keys: keys.filter((k) => k.purpose === purpose) }))
    .filter((g) => g.keys.length);
  const jobRunning = Boolean(status?.running);

  if (loading && !data) return <LoadingState label="Loading keys…" />;

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-ink-muted">
        Every data key is stored wrapped (EC-ElGamal) under the root key, with a record MAC. Rotating a key requires an
        authenticator app and a code entered in the last 10 minutes; each step is written to the audit log.
      </p>

      {notice && <Alert variant="success" onClose={() => setNotice(null)}>{notice}</Alert>}
      {error && <ErrorPanel message={error} onRetry={reload} />}
      <RotationProgress status={status} />

      {groups.map(({ purpose, keys: list }) => {
        const info = KEY_PURPOSES[purpose] || purposeInfo(purpose);
        const active = list.find((k) => k.status === 'active');
        return (
          <Card key={purpose}>
            <CardHeader
              icon={<KeyRound size={18} aria-hidden="true" />}
              title={<span className="flex flex-wrap items-center gap-2">{info.label}<span className="font-mono text-xs font-normal text-ink-subtle">{info.prefix}-N</span></span>}
              subtitle={`${info.algorithm || list[0]?.algorithm} · ${info.protects}`}
              action={(
                <Button
                  size="sm"
                  variant={purpose === 'session' ? 'outline' : 'secondary'}
                  onClick={() => { setRotateError(null); setConfirm(purpose); }}
                  disabled={jobRunning}
                  leftIcon={<RotateCw size={14} aria-hidden="true" />}
                >
                  Rotate
                </Button>
              )}
            />
            <Table head={['Key ID', 'Version', 'Status', 'Fingerprint', 'Created', 'Retired', 'Destroyed']} minWidth={760} className="shadow-none">
              {list.map((k) => (
                <tr key={k.kid} className={k.status === 'destroyed' ? 'bg-surface-muted text-ink-subtle' : 'bg-white'}>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-ink">
                    {k.kid}
                    {k.hasPublicKey && <Badge variant="neutral" className="ml-1.5">public</Badge>}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">v{k.version}</td>
                  <td className="px-3 py-2.5"><KeyStatusBadge status={k.status} /></td>
                  <td className="px-3 py-2.5"><Fingerprint value={k.fingerprint} /></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{fmtDateTime(k.createdAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{k.retiredAt ? fmtDateTime(k.retiredAt) : '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{k.destroyedAt ? fmtDateTime(k.destroyedAt) : '—'}</td>
                </tr>
              ))}
            </Table>
            {!active && <p className="mt-2 text-xs text-accent-700">No active key for this purpose.</p>}
          </Card>
        );
      })}

      <Modal
        open={Boolean(confirm)}
        onClose={() => !rotating && setConfirm(null)}
        title={confirm ? `Rotate the ${purposeInfo(confirm).label.toLowerCase()} key?` : ''}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)} disabled={rotating}>Cancel</Button>
            <Button variant={confirm === 'session' ? 'danger' : 'primary'} loading={rotating} onClick={rotate} leftIcon={<RotateCw size={14} aria-hidden="true" />}>
              {confirm === 'session' ? 'Rotate and sign everyone out' : 'Rotate key'}
            </Button>
          </>
        )}
      >
        <div className="space-y-3 text-sm">
          {rotateError && <Alert variant="error">{rotateError}</Alert>}
          {confirm === 'session' ? (
            <Alert variant="warning" title="This signs out every user, including you">
              The old session key is destroyed immediately, so every session, pending email code and CSRF token stops working.
              You will be taken to the sign-in page.
            </Alert>
          ) : (
            <p className="text-ink-muted">{ROTATE_NOTES[confirm]}</p>
          )}
          <p className="flex items-start gap-2 text-xs text-ink-subtle">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            You may be asked for a fresh authenticator code first.
          </p>
        </div>
      </Modal>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => { reload(); poll(); }} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Refresh</Button>
      </div>
    </div>
  );
}
