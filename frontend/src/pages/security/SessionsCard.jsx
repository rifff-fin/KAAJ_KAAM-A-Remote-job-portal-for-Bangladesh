// Active sessions: every signed-in device, revoke one, or sign out everywhere.
// Sessions are server-side; revoking one invalidates its cookie immediately.
import { useCallback, useEffect, useState } from 'react';
import { LogOut, Monitor, MonitorSmartphone, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import API from '../../api';
import { socket } from '../../socket';
import { clearAuthData, getSessionTimeout } from '../../utils/auth';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Modal, Spinner } from '../../components/ui';
import { errorMessage } from '../../components/auth/errors';
import { fmtDateTime, fmtRelative, fmtTimeLimits } from '../common/format';

/** A rough, dependency-free reading of a user-agent string. */
export function describeUserAgent(ua = '') {
  const s = String(ua);
  const browser =
    /Edg\//.test(s) ? 'Edge'
      : /OPR\/|Opera/.test(s) ? 'Opera'
        : /SamsungBrowser/.test(s) ? 'Samsung Internet'
          : /Firefox\/|FxiOS/.test(s) ? 'Firefox'
            : /Chrome\/|CriOS/.test(s) ? 'Chrome'
              : /Safari\//.test(s) ? 'Safari'
                : /curl|PostmanRuntime|axios|node/i.test(s) ? 'API client'
                  : 'Unknown browser';
  const os =
    /Windows/.test(s) ? 'Windows'
      : /iPhone|iPad|iPod/.test(s) ? 'iOS'
        : /Android/.test(s) ? 'Android'
          : /CrOS/.test(s) ? 'ChromeOS'
            : /Mac OS X|Macintosh/.test(s) ? 'macOS'
              : /Linux/.test(s) ? 'Linux'
                : null;
  const type = /iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s)) ? 'tablet'
    : /Mobi|iPhone|Android/.test(s) ? 'mobile'
      : s ? 'desktop' : 'unknown';
  return { browser, os, type, label: os ? `${browser} on ${os}` : browser };
}

const DEVICE_ICONS = { mobile: Smartphone, tablet: Tablet, desktop: Monitor, unknown: MonitorSmartphone };

export default function SessionsCard() {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState(null);
  const [revoking, setRevoking] = useState(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data } = await API.get('/auth/sessions');
      const list = Array.isArray(data?.sessions) ? data.sessions : [];
      list.sort((a, b) => (b.current - a.current) || (new Date(b.lastSeenAt) - new Date(a.lastSeenAt)));
      setSessions(list);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load your sessions."));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const revoke = async (session) => {
    setRevoking(session.id);
    setNotice(null);
    try {
      await API.delete(`/auth/sessions/${encodeURIComponent(session.id)}`);
      setSessions((list) => list.filter((s) => s.id !== session.id));
      setNotice(`Signed out ${describeUserAgent(session.userAgent).label}.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't sign out that session."));
    } finally {
      setRevoking(null);
    }
  };

  const signOutEverywhere = async () => {
    setSigningOutAll(true);
    try {
      await API.post('/auth/logout-all', null, { skipAuthRedirect: true });
    } catch {
      // Even if the request failed, forget the local session below.
    }
    try { socket.disconnect(); } catch { /* not connected */ }
    clearAuthData();
    // A full navigation also drops every bit of in-memory state.
    window.location.replace('/login?reason=signed-out-everywhere');
  };

  const others = sessions?.filter((s) => !s.current).length || 0;

  return (
    <Card>
      <CardHeader
        icon={<MonitorSmartphone size={18} aria-hidden="true" />}
        title="Active sessions"
        subtitle={`Devices signed in to your account. Sessions end after ${fmtTimeLimits(getSessionTimeout())}.`}
        action={(
          <Button size="sm" variant="ghost" onClick={load} aria-label="Refresh sessions" leftIcon={<RefreshCw size={14} aria-hidden="true" />}>
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        )}
      />

      {notice && <Alert variant="success" className="mb-4" onClose={() => setNotice(null)}>{notice}</Alert>}
      {error && <Alert variant="error" className="mb-4" onClose={() => setError(null)}>{error}</Alert>}

      {!sessions && !error && <div className="flex justify-center py-6 text-brand-600"><Spinner label="Loading sessions" /></div>}

      {sessions && sessions.length === 0 && (
        <EmptyState icon={<MonitorSmartphone size={24} aria-hidden="true" />} title="No active sessions" />
      )}

      {sessions && sessions.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {sessions.map((s) => {
            const ua = describeUserAgent(s.userAgent);
            const Icon = DEVICE_ICONS[ua.type];
            return (
              <li key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${s.current ? 'bg-brand-50 text-brand-700' : 'bg-surface-sunken text-ink-muted'}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {ua.label}
                    {s.current && <Badge variant="brand">This device</Badge>}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {s.current ? 'Active now' : `Last active ${fmtRelative(s.lastSeenAt)}`}
                    {s.ip && <> · <span className="font-mono text-xs">{s.ip}</span></>}
                  </p>
                  <p className="text-xs text-ink-subtle">
                    Signed in {fmtDateTime(s.createdAt)}{s.expiresAt && <> · expires {fmtRelative(s.expiresAt)}</>}
                  </p>
                </div>
                {!s.current && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={revoking === s.id}
                    onClick={() => revoke(s)}
                    leftIcon={<LogOut size={14} aria-hidden="true" />}
                    aria-label={`Sign out ${ua.label}`}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-3 rounded-xl bg-surface-muted p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-muted">
          {others > 0 ? `You're signed in on ${others} other device${others === 1 ? '' : 's'}.` : 'Lost a device or saw something you don’t recognise?'}
        </p>
        <Button variant="danger" size="sm" onClick={() => setConfirmAll(true)} leftIcon={<LogOut size={14} aria-hidden="true" />}>
          Sign out of all devices
        </Button>
      </div>

      <Modal
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        size="sm"
        title="Sign out of all devices?"
        description="Every session, including this one, ends immediately. You'll need your password and a code to sign in again."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button>
            <Button variant="danger" loading={signingOutAll} onClick={signOutEverywhere}>Sign out everywhere</Button>
          </>
        )}
      />
    </Card>
  );
}
