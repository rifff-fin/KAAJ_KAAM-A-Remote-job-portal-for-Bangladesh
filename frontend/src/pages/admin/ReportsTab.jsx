import { useState } from 'react';
import { Ban, FileSearch, Flag, UserCheck } from 'lucide-react';
import API from '../../api';
import { Alert, Avatar, Badge, Button, Card, EmptyState, LoadingState } from '../../components/ui';
import { fmtDateTime } from '../common/format';
import { ErrorPanel, useAdminData } from './adminKit';
import { UserActionModal } from './UsersTab';

export default function ReportsTab({ inspect }) {
  const { data, loading, error, reload } = useAdminData(() => API.get('/admin/reports'), 'reports', "Couldn't load reports.");
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState(null);
  const reports = data?.reports || [];

  const done = (type) => {
    const name = action?.user?.name;
    setAction(null);
    setNotice(type === 'suspend' ? `${name} was suspended and signed out.` : `${name} can sign in again.`);
    reload();
  };

  if (loading && !data) return <LoadingState label="Loading reports…" />;

  return (
    <div className="space-y-4">
      {notice && <Alert variant="success" onClose={() => setNotice(null)}>{notice}</Alert>}
      {error && <ErrorPanel message={error} onRetry={reload} />}

      {reports.length === 0 && !error ? (
        <EmptyState icon={<Flag size={24} aria-hidden="true" />} title="No reported users" description="Reports filed by users will appear here." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {reports.map((r) => {
            const user = { id: r.userId, name: r.name, role: r.role };
            return (
              <Card key={r.userId} padding="sm">
                <div className="flex flex-wrap items-start gap-3">
                  <Avatar name={r.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{r.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge variant="warning" icon={<Flag size={11} aria-hidden="true" />}>{r.reportCount} report{r.reportCount === 1 ? '' : 's'}</Badge>
                      {r.isSuspended ? <Badge variant="danger">Suspended</Badge> : <Badge variant="success">Active</Badge>}
                      {r.role && <Badge variant="neutral">{r.role === 'seller' ? 'Freelancer' : r.role === 'buyer' ? 'Client' : r.role}</Badge>}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => inspect('users', r.userId)} leftIcon={<FileSearch size={14} aria-hidden="true" />}>Inspect</Button>
                    {r.role !== 'admin' && (r.isSuspended ? (
                      <Button size="sm" variant="secondary" onClick={() => setAction({ type: 'unsuspend', user })} leftIcon={<UserCheck size={14} aria-hidden="true" />}>Unsuspend</Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setAction({ type: 'suspend', user, reason: `Reported ${r.reportCount}×: ${r.reasons?.[0]?.reason || ''}`.slice(0, 200) })}
                        leftIcon={<Ban size={14} aria-hidden="true" />}
                      >
                        Suspend
                      </Button>
                    ))}
                  </div>
                </div>
                <ul className="mt-4 space-y-2 border-t border-line pt-3">
                  {(r.reasons || []).map((reason, i) => (
                    <li key={i} className="rounded-lg bg-surface-muted p-2.5 text-sm">
                      <p className="text-ink">{reason.reason || <span className="italic text-ink-subtle">No reason given</span>}</p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {reason.reportedBy?.name ? `by ${reason.reportedBy.name}` : 'by a deleted user'} · {fmtDateTime(reason.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <UserActionModal action={action} onClose={() => setAction(null)} onDone={done} />
    </div>
  );
}
