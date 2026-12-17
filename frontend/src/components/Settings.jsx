// frontend/src/components/Settings.jsx
// Account settings: a link to the security page and the email-notification preference.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, Check, ChevronRight, KeyRound, Mail, Monitor, Save, ShieldCheck, Smartphone } from 'lucide-react';
import API from '../api';
import { useAuth } from '../context/AuthContext';
import { Alert, Badge, Button, Card, CardHeader, PageHeader, Spinner, cn } from './ui';

const NOTIFICATION_TYPES = [
  'Order updates and status changes',
  'Payment confirmations',
  'Delivery notifications',
  'New messages and chat notifications',
  'Review notifications',
  'Job application updates',
];

function SecurityLinkCard({ method }) {
  const totp = method === 'totp';
  return (
    <Card padding="none" className="overflow-hidden">
      <Link
        to="/settings/security"
        className="group flex flex-col gap-5 bg-gradient-to-br from-brand-700 to-brand-900 p-5 text-white transition-colors hover:from-brand-600 hover:to-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 sm:flex-row sm:items-center sm:p-6"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <ShieldCheck size={26} aria-hidden="true" />
        </span>
        <span className="flex-1">
          <span className="block font-display text-lg font-semibold">Security &amp; sign-in</span>
          <span className="mt-1 block text-sm text-brand-100">
            Two-step verification, active sessions, password, and how your data is encrypted.
          </span>
          <span className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
              {totp ? <Smartphone size={12} aria-hidden="true" /> : <Mail size={12} aria-hidden="true" />}
              2-step: {totp ? 'Authenticator app' : 'Email code'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
              <Monitor size={12} aria-hidden="true" /> Sessions
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
              <KeyRound size={12} aria-hidden="true" /> Password
            </span>
          </span>
        </span>
        <span className="inline-flex items-center gap-1 self-start rounded-lg bg-white px-3 py-2 text-sm font-medium text-brand-800 sm:self-center">
          Open <ChevronRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </Link>
    </Card>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [saved, setSaved] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let alive = true;
    API.get('/settings')
      .then(({ data }) => { if (alive) setEmailNotifications(Boolean(data.emailNotifications)); })
      .catch((err) => {
        if (!alive) return;
        console.error('Error fetching settings:', err.message);
        setMessage({ variant: 'error', text: 'Failed to load settings.' });
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const toggle = () => {
    setEmailNotifications((v) => !v);
    setSaved(false);
    setMessage(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await API.put('/settings/email-notifications', { emailNotifications });
      setSaved(true);
      setMessage({ variant: 'success', text: 'Settings saved.' });
    } catch (err) {
      console.error('Error saving settings:', err.message);
      setMessage({ variant: 'error', text: err.response?.data?.message || 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-surface-muted px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <PageHeader eyebrow="Account" title="Settings" subtitle="Manage your security and notification preferences." />

        <div className="space-y-6">
          <SecurityLinkCard method={user?.twoFactor?.method} />

          <Card>
            <CardHeader
              icon={<Bell size={18} aria-hidden="true" />}
              title="Email notifications"
              subtitle="Receive email updates for important events."
            />

            {loading ? (
              <div className="flex justify-center py-8 text-brand-600"><Spinner label="Loading settings" /></div>
            ) : (
              <>
                {message && (
                  <Alert variant={message.variant} onClose={() => setMessage(null)} className="mb-4">{message.text}</Alert>
                )}

                <div className="rounded-xl border border-line bg-surface-muted p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className={cn('flex h-10 w-10 items-center justify-center rounded-full', emailNotifications ? 'bg-brand-100 text-brand-700' : 'bg-surface-sunken text-ink-subtle')}>
                        {emailNotifications ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
                      </span>
                      <div>
                        <p id="email-notif-label" className="font-medium text-ink">Send me email notifications</p>
                        <p className="text-sm text-ink-muted">{emailNotifications ? 'On' : 'Off'}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={emailNotifications}
                      aria-labelledby="email-notif-label"
                      onClick={toggle}
                      className={cn(
                        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
                        emailNotifications ? 'bg-brand-600' : 'bg-line-strong'
                      )}
                    >
                      <span className={cn('inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform', emailNotifications ? 'translate-x-6' : 'translate-x-1')} />
                    </button>
                  </div>

                  {emailNotifications && (
                    <ul className="mt-4 grid gap-2 border-t border-line pt-4 text-sm text-ink-muted sm:grid-cols-2">
                      {NOTIFICATION_TYPES.map((t) => (
                        <li key={t} className="flex items-center gap-2">
                          <Check size={14} className="shrink-0 text-brand-600" aria-hidden="true" /> {t}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-5 flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                  <p className="text-xs text-ink-subtle">Emails go to your registered address.</p>
                  <div className="flex items-center gap-3">
                    {!saved && <Badge variant="warning">Unsaved changes</Badge>}
                    <Button onClick={handleSave} loading={saving} leftIcon={<Save size={16} aria-hidden="true" />}>
                      Save settings
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
