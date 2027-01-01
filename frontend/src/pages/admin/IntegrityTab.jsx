import { FileSearch, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import API from '../../api';
import { Alert, Button, EmptyState, LoadingState } from '../../components/ui';
import { fmtDateTime } from '../common/format';
import { ErrorPanel, Table, useAdminData } from './adminKit';

const INSPECTABLE = ['users', 'jobs', 'gigs', 'feeds', 'messages', 'conversations', 'orders', 'proposals', 'reviews', 'meetings', 'notifications'];

export default function IntegrityTab({ inspect }) {
  const { data, loading, error, reload } = useAdminData(() => API.get('/admin/integrity-alerts'), 'integrity', "Couldn't load integrity alerts.");
  const alerts = data?.alerts || [];

  if (loading && !data) return <LoadingState label="Loading integrity alerts…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-ink-muted">
          Every read recomputes the HMAC tag of each encrypted value. A mismatch means the stored ciphertext, its key id, or its
          location was changed outside the application; the value is not decrypted and an alert is recorded here.
        </p>
        <Button variant="outline" onClick={reload} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Refresh</Button>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}

      {alerts.length === 0 && !error ? (
        <EmptyState
          icon={<ShieldCheck size={24} aria-hidden="true" />}
          title="No integrity violations"
          description="Every ciphertext read so far passed its HMAC check."
        />
      ) : alerts.length > 0 && (
        <>
          <Alert variant="error" title={`${alerts.length} integrity violation${alerts.length === 1 ? '' : 's'} recorded`}>
            Open a document in the Inspector to see which field failed.
          </Alert>
          <Table head={['Time', 'Collection', 'Document', 'Field', 'Reason', '']} minWidth={820}>
            {alerts.map((a) => (
              <tr key={a.seq ?? `${a.at}-${a.docId}-${a.path}`} className="bg-white">
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{fmtDateTime(a.at)}</td>
                <td className="px-3 py-2.5 font-mono text-xs text-ink">{a.collection || '—'}</td>
                <td className="px-3 py-2.5 font-mono text-xs text-ink-muted">{a.docId || '—'}</td>
                <td className="px-3 py-2.5 font-mono text-xs text-ink">{a.path || '—'}</td>
                <td className="px-3 py-2.5 text-ink-muted">
                  <span className="inline-flex items-center gap-1.5"><ShieldAlert size={14} className="text-accent-600" aria-hidden="true" />{a.reason || 'HMAC tag does not match'}</span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  {a.docId && INSPECTABLE.includes(a.collection) && (
                    <Button size="sm" variant="outline" onClick={() => inspect(a.collection, a.docId)} leftIcon={<FileSearch size={14} aria-hidden="true" />}>Inspect</Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
