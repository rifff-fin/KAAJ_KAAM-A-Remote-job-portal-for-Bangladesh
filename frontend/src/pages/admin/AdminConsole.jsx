// /admin: the admin console (RequireRole admin; the server checks RBAC again on
// every request). The active tab lives in ?tab= so it survives reloads and links.
import { Link, useSearchParams } from 'react-router-dom';
import { FileSearch, Flag, KeyRound, LayoutDashboard, ScrollText, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Alert, Badge, Button, PageHeader, Tabs } from '../../components/ui';
import { StepUpProvider, useStepUp } from './stepUp';
import OverviewTab from './OverviewTab';
import UsersTab from './UsersTab';
import ReportsTab from './ReportsTab';
import AuditTab from './AuditTab';
import IntegrityTab from './IntegrityTab';
import KeysTab from './KeysTab';
import InspectorTab from './InspectorTab';

const TABS = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={16} aria-hidden="true" /> },
  { id: 'users', label: 'Users', icon: <Users size={16} aria-hidden="true" /> },
  { id: 'reports', label: 'Reports', icon: <Flag size={16} aria-hidden="true" /> },
  { id: 'audit', label: 'Audit log', icon: <ScrollText size={16} aria-hidden="true" /> },
  { id: 'integrity', label: 'Integrity alerts', icon: <ShieldAlert size={16} aria-hidden="true" /> },
  { id: 'keys', label: 'Keys', icon: <KeyRound size={16} aria-hidden="true" /> },
  { id: 'inspector', label: 'Inspector', icon: <FileSearch size={16} aria-hidden="true" /> },
];

function TotpRequiredNotice() {
  const { totpRequired, clearTotpRequired } = useStepUp();
  if (!totpRequired) return null;
  return (
    <Alert variant="warning" title="Authenticator app required" onClose={clearTotpRequired} className="mb-6">
      <span className="flex flex-wrap items-center justify-between gap-3">
        <span>This action needs an authenticator app. Turn one on in Security settings, then try again.</span>
        <Button as={Link} to="/settings/security" size="sm" variant="outline">Open Security settings</Button>
      </span>
    </Alert>
  );
}

function Console() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab = TABS.some((t) => t.id === requested) ? requested : 'overview';

  const goTo = (id, extra = {}) => {
    const next = id === 'overview' ? {} : { tab: id };
    Object.entries(extra).forEach(([k, v]) => { if (v) next[k] = v; });
    setParams(next);
  };
  const inspect = (collection, id) => goTo('inspector', { collection, id });

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-surface-muted px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <PageHeader
          eyebrow="Administration"
          title="Admin console"
          subtitle="Users, reports, the tamper-evident audit log, key management and the Encryption Inspector."
          actions={(
            <Badge variant={user?.twoFactor?.method === 'totp' ? 'success' : 'warning'} icon={<ShieldCheck size={12} aria-hidden="true" />}>
              {user?.name} · {user?.twoFactor?.method === 'totp' ? 'Authenticator app' : 'Email codes'}
            </Badge>
          )}
        />

        {user?.twoFactor?.method !== 'totp' && (
          <Alert variant="info" className="mb-6" title="Tip">
            Key rotation requires an authenticator app. <Link to="/settings/security" className="font-medium underline">Set one up</Link> before the demo.
          </Alert>
        )}

        <TotpRequiredNotice />

        <Tabs tabs={TABS} active={tab} onChange={(id) => goTo(id)} />

        <div className="mt-6" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
          {tab === 'overview' && <OverviewTab goTo={goTo} />}
          {tab === 'users' && <UsersTab initialStatus={params.get('status') || ''} inspect={inspect} />}
          {tab === 'reports' && <ReportsTab inspect={inspect} />}
          {tab === 'audit' && <AuditTab />}
          {tab === 'integrity' && <IntegrityTab inspect={inspect} />}
          {tab === 'keys' && <KeysTab />}
          {tab === 'inspector' && (
            <InspectorTab initialCollection={params.get('collection') || ''} initialId={params.get('id') || ''} onInspect={inspect} />
          )}
        </div>
      </div>
    </main>
  );
}

export default function AdminConsole() {
  return (
    <StepUpProvider>
      <Console />
    </StepUpProvider>
  );
}
