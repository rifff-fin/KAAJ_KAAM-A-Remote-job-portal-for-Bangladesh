import { useEffect, useState } from 'react';
import { Ban, FileSearch, LogOut, Search, ShieldCheck, Smartphone, Mail, UserCheck, Users } from 'lucide-react';
import API from '../../api';
import { getUser } from '../../utils/auth';
import { Alert, Avatar, Badge, Button, EmptyState, Input, LoadingState, Modal, Select, Textarea } from '../../components/ui';
import { fmtDate, fmtRelative } from '../common/format';
import { ErrorPanel, Pagination, Table, useAdminData } from './adminKit';
import { adminError, useStepUp } from './stepUp';

const ROLE_BADGE = { buyer: ['info', 'Client'], seller: ['brand', 'Freelancer'], admin: ['warning', 'Admin'] };

/** Suspend / unsuspend / revoke-sessions confirmation, shared by the Users and Reports tabs. */
export function UserActionModal({ action, onClose, onDone }) {
  const { run } = useStepUp();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setReason(action?.reason || '');
    setError(null);
  }, [action]);

  if (!action) return null;
  const { type, user } = action;

  const copy = {
    suspend: {
      title: `Suspend ${user.name}?`,
      description: 'They are signed out everywhere at once and cannot sign in until unsuspended.',
      button: 'Suspend user',
      variant: 'danger',
    },
    unsuspend: {
      title: `Unsuspend ${user.name}?`,
      description: 'They will be able to sign in again.',
      button: 'Unsuspend',
      variant: 'primary',
    },
    revoke: {
      title: `Sign ${user.name} out everywhere?`,
      description: 'Every active session for this user ends immediately. Their account stays active.',
      button: 'Revoke sessions',
      variant: 'danger',
    },
  }[type];

  const confirm = async () => {
    if (type === 'suspend' && reason.trim().length < 3) { setError('Give a reason (at least 3 characters).'); return; }
    setLoading(true); setError(null);
    try {
      const url = {
        suspend: `/admin/users/${user.id}/suspend`,
        unsuspend: `/admin/users/${user.id}/unsuspend`,
        revoke: `/admin/users/${user.id}/revoke-sessions`,
      }[type];
      const { data } = await run(() => API.post(url, type === 'suspend' ? { reason: reason.trim() } : {}));
      onDone(type, data);
    } catch (err) {
      setError(adminError(err, 'The action failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={copy.title}
      description={copy.description}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={copy.variant} loading={loading} onClick={confirm}>{copy.button}</Button>
        </>
      )}
    >
      {error && <Alert variant="error" className="mb-3">{error}</Alert>}
      {type === 'suspend' ? (
        <Textarea
          label="Reason"
          required
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Repeated spam reports"
          hint="Recorded in the audit log."
        />
      ) : (
        <p className="text-sm text-ink-muted">This is recorded in the audit log.</p>
      )}
    </Modal>
  );
}

export default function UsersTab({ initialStatus = '', inspect }) {
  const me = getUser();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setQuery(q.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const key = JSON.stringify({ query, role, status, page });
  const { data, loading, error, reload } = useAdminData(
    () => API.get('/admin/users', { params: { q: query || undefined, role: role || undefined, status: status || undefined, page } }),
    key,
    "Couldn't load users."
  );

  const users = data?.users || [];

  const done = (type, result) => {
    const name = action?.user?.name;
    setAction(null);
    setNotice({
      suspend: `${name} was suspended and signed out.`,
      unsuspend: `${name} can sign in again.`,
      revoke: `Ended ${result?.revoked ?? 'all'} session${result?.revoked === 1 ? '' : 's'} for ${name}.`,
    }[type]);
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr,auto,auto]">
        <Input
          aria-label="Search users"
          placeholder="Search by name word or exact email"
          leftIcon={<Search size={16} aria-hidden="true" />}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          hint="Names are encrypted: search uses HMAC word tokens, emails their blind index."
        />
        <Select aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}
          options={[{ value: '', label: 'All roles' }, { value: 'buyer', label: 'Clients' }, { value: 'seller', label: 'Freelancers' }, { value: 'admin', label: 'Admins' }]} />
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          options={[{ value: '', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} />
      </div>

      {notice && <Alert variant="success" onClose={() => setNotice(null)}>{notice}</Alert>}
      {error && <ErrorPanel message={error} onRetry={reload} />}

      {loading && !data ? <LoadingState label="Loading users…" /> : users.length === 0 ? (
        <EmptyState icon={<Users size={24} aria-hidden="true" />} title="No users found" description="Try another search or filter." />
      ) : (
        <Table head={['User', 'Role', '2-step', 'Status', 'Joined', { label: 'Actions', className: 'text-right' }]} minWidth={860}>
          {users.map((u) => {
            const [rv, rl] = ROLE_BADGE[u.role] || ['neutral', u.role];
            const isMe = me?.id === u.id;
            return (
              <tr key={u.id} className={u.isSuspended ? 'bg-accent-50/40' : 'bg-white'}>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{u.name}{isMe && <span className="ml-1 text-xs text-ink-subtle">(you)</span>}</p>
                      <p className="truncate text-xs text-ink-muted">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3"><Badge variant={rv}>{rl}</Badge></td>
                <td className="px-3 py-3">
                  {u.twoFactor?.method === 'totp'
                    ? <Badge variant="success" icon={<Smartphone size={11} aria-hidden="true" />}>App</Badge>
                    : <Badge variant="neutral" icon={<Mail size={11} aria-hidden="true" />}>Email</Badge>}
                </td>
                <td className="px-3 py-3">
                  {u.isSuspended ? (
                    <span title={u.suspensionReason || ''}><Badge variant="danger" icon={<Ban size={11} aria-hidden="true" />}>Suspended</Badge></span>
                  ) : (
                    <Badge variant="success" icon={<ShieldCheck size={11} aria-hidden="true" />}>Active</Badge>
                  )}
                  {u.reportCount > 0 && <Badge variant="warning" className="ml-1">{u.reportCount} report{u.reportCount === 1 ? '' : 's'}</Badge>}
                  {u.isSuspended && u.suspensionReason && <p className="mt-1 max-w-[220px] truncate text-xs text-ink-muted">{u.suspensionReason}</p>}
                </td>
                <td className="px-3 py-3 text-xs text-ink-muted">
                  {fmtDate(u.createdAt)}
                  {u.lastLogin && <span className="block text-ink-subtle">Last sign-in {fmtRelative(u.lastLogin)}</span>}
                </td>
                <td className="px-3 py-3">
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => inspect('users', u.id)} leftIcon={<FileSearch size={14} aria-hidden="true" />}>Inspect</Button>
                    {!isMe && (
                      <Button size="sm" variant="outline" onClick={() => setAction({ type: 'revoke', user: u })} leftIcon={<LogOut size={14} aria-hidden="true" />}>Sign out</Button>
                    )}
                    {!isMe && u.role !== 'admin' && (u.isSuspended ? (
                      <Button size="sm" variant="secondary" onClick={() => setAction({ type: 'unsuspend', user: u })} leftIcon={<UserCheck size={14} aria-hidden="true" />}>Unsuspend</Button>
                    ) : (
                      <Button size="sm" variant="danger" onClick={() => setAction({ type: 'suspend', user: u })} leftIcon={<Ban size={14} aria-hidden="true" />}>Suspend</Button>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} noun="users" />}

      <UserActionModal action={action} onClose={() => setAction(null)} onDone={done} />
    </div>
  );
}
