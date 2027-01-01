import {
  Activity, Ban, Briefcase, FileSearch, KeyRound, Laptop, MessageSquare, MonitorSmartphone, Package,
  ScrollText, ShieldAlert, ShieldCheck, UserCog, Users, ChevronRight,
} from 'lucide-react';
import API from '../../api';
import { LoadingState, StatTile } from '../../components/ui';
import { fmtNumber } from '../common/format';
import { ErrorPanel, useAdminData } from './adminKit';

function Group({ title, children }) {
  return (
    <section>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-subtle">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  );
}

export default function OverviewTab({ goTo }) {
  const { data, loading, error, reload } = useAdminData(() => API.get('/admin/stats'), 'stats', "Couldn't load the statistics.");

  if (loading && !data) return <LoadingState label="Loading statistics…" />;
  if (error && !data) return <ErrorPanel message={error} onRetry={reload} />;

  const { users = {}, content = {}, sessions = {}, integrity = {}, keys = {} } = data || {};
  const alerts = integrity.alerts24h || 0;

  return (
    <div className="space-y-8">
      {error && <ErrorPanel message={error} onRetry={reload} />}

      <Group title="Users">
        <StatTile label="Total users" value={fmtNumber(users.total)} icon={<Users size={18} aria-hidden="true" />} onClick={() => goTo('users')} />
        <StatTile label="Clients / Freelancers" value={`${fmtNumber(users.buyers)} / ${fmtNumber(users.sellers)}`} icon={<Laptop size={18} aria-hidden="true" />} tone="info" />
        <StatTile label="Admins" value={fmtNumber(users.admins)} icon={<UserCog size={18} aria-hidden="true" />} tone="neutral" />
        <StatTile label="Suspended" value={fmtNumber(users.suspended)} icon={<Ban size={18} aria-hidden="true" />} tone={users.suspended ? 'warning' : 'neutral'} onClick={() => goTo('users', { status: 'suspended' })} />
      </Group>

      <Group title="Content (encrypted at rest)">
        <StatTile label="Job posts" value={fmtNumber(content.jobs)} icon={<Briefcase size={18} aria-hidden="true" />} tone="info" />
        <StatTile label="Gigs" value={fmtNumber(content.gigs)} icon={<Package size={18} aria-hidden="true" />} tone="info" />
        <StatTile label="Feed posts" value={fmtNumber(content.posts)} icon={<MessageSquare size={18} aria-hidden="true" />} tone="info" />
        <StatTile label="Orders" value={fmtNumber(content.orders)} icon={<Activity size={18} aria-hidden="true" />} tone="info" />
      </Group>

      <Group title="Security">
        <StatTile label="Active sessions" value={fmtNumber(sessions.active)} icon={<MonitorSmartphone size={18} aria-hidden="true" />} />
        <StatTile
          label="Integrity alerts (24 h)"
          value={fmtNumber(alerts)}
          icon={alerts ? <ShieldAlert size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
          tone={alerts ? 'accent' : 'success'}
          hint={alerts ? 'Tampered ciphertext detected' : 'Every HMAC tag verified'}
          onClick={() => goTo('integrity')}
        />
        <StatTile
          label="Keys: active / decrypt-only"
          value={`${fmtNumber(keys.active)} / ${fmtNumber(keys.decryptOnly)}`}
          icon={<KeyRound size={18} aria-hidden="true" />}
          tone="warning"
          hint={`${fmtNumber(keys.destroyed || 0)} destroyed`}
          onClick={() => goTo('keys')}
        />
        <StatTile label="Audit log" value="View" icon={<ScrollText size={18} aria-hidden="true" />} tone="neutral" hint="Hash-chained, tamper-evident" onClick={() => goTo('audit')} />
      </Group>

      <button
        type="button"
        onClick={() => goTo('inspector')}
        className="flex w-full items-center gap-4 rounded-xl border border-brand-200 bg-gradient-to-r from-brand-50 to-white p-5 text-left transition-shadow hover:shadow-raised focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white"><FileSearch size={20} aria-hidden="true" /></span>
        <span className="flex-1">
          <span className="block font-display font-semibold text-ink">Encryption Inspector</span>
          <span className="block text-sm text-ink-muted">See any document as MongoDB stores it, next to the decrypted value and its HMAC check.</span>
        </span>
        <ChevronRight size={18} className="text-brand-700" aria-hidden="true" />
      </button>
    </div>
  );
}
