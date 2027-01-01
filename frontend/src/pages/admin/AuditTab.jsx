import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, RefreshCw, ScrollText, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import API from '../../api';
import { Alert, Badge, Button, EmptyState, Input, LoadingState, cn } from '../../components/ui';
import { fmtDateTime } from '../common/format';
import { ErrorPanel, Pagination, Table, useAdminData } from './adminKit';

const COMMON_ACTIONS = ['auth.*', 'auth.login', 'auth.step_up', 'admin.*', 'admin.inspect', 'kms.*', 'integrity.violation'];

function ChainStatus({ chain }) {
  if (!chain) return null;
  if (chain.valid) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white"><ShieldCheck size={22} aria-hidden="true" /></span>
        <div className="flex-1">
          <p className="font-display font-semibold text-emerald-900">Hash chain verified ({chain.checked?.toLocaleString('en-US')} entries)</p>
          <p className="text-sm text-emerald-800">Every entry&apos;s HMAC links to the one before it. Editing or deleting any entry would break the chain.</p>
        </div>
        <Badge variant="success" icon={<Link2 size={11} aria-hidden="true" />}>Intact</Badge>
      </div>
    );
  }
  return (
    <Alert variant="error" title={`Hash chain broken at entry #${chain.brokenAt}`}>
      {chain.reason ? `${chain.reason[0].toUpperCase()}${chain.reason.slice(1)}. ` : ''}
      An audit entry was modified, deleted or reordered. {chain.checked} entries before it verified.
    </Alert>
  );
}

const OUTCOME = { success: ['success', 'Success'], failure: ['danger', 'Failure'] };

export default function AuditTab() {
  const [page, setPage] = useState(1);
  const [actionInput, setActionInput] = useState('');
  const [action, setAction] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setAction(actionInput.trim()); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [actionInput]);

  const { data, loading, error, reload } = useAdminData(
    () => API.get('/admin/audit', { params: { page, action: action || undefined } }),
    `${page}|${action}`,
    "Couldn't load the audit log."
  );
  const entries = data?.entries || [];
  const brokenAt = data?.chain && !data.chain.valid ? data.chain.brokenAt : null;

  return (
    <div className="space-y-4">
      {data?.chain && <ChainStatus chain={data.chain} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Input
          wrapperClassName="flex-1"
          aria-label="Filter by action"
          placeholder="Filter by action, e.g. auth.login or kms.*"
          leftIcon={<Search size={16} aria-hidden="true" />}
          value={actionInput}
          onChange={(e) => setActionInput(e.target.value)}
          list="audit-actions"
        />
        <datalist id="audit-actions">
          {COMMON_ACTIONS.map((a) => <option key={a} value={a} />)}
        </datalist>
        <Button variant="outline" onClick={reload} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Refresh</Button>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}

      {loading && !data ? <LoadingState label="Verifying the chain and loading entries…" /> : entries.length === 0 ? (
        <EmptyState icon={<ScrollText size={24} aria-hidden="true" />} title="No entries" description={action ? 'No entries match this action.' : 'Nothing has been logged yet.'} />
      ) : (
        <Table head={['#', 'Time', 'Actor', 'Action', 'Target', 'IP', 'Outcome', '']} minWidth={900}>
          {entries.map((e) => {
            const [ov, ol] = OUTCOME[e.outcome] || ['neutral', e.outcome || '—'];
            const expanded = open === e.seq;
            const broken = brokenAt !== null && e.seq === brokenAt;
            const hasDetails = (e.details && Object.keys(e.details).length > 0) || e.hash;
            return (
              <Fragment key={e.seq}>
                <tr className={cn(broken ? 'bg-accent-50' : 'bg-white', 'align-top')}>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-ink-muted">
                    {broken && <ShieldAlert size={12} className="mr-1 inline text-accent-600" aria-label="Chain broken here" />}
                    {e.seq}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{fmtDateTime(e.at)}</td>
                  <td className="px-3 py-2.5">
                    {e.actor ? <span className="text-ink">{e.actor.name}</span> : <span className="text-ink-subtle">System / anonymous</span>}
                    {e.actorRole && <span className="block text-xs text-ink-subtle">{e.actorRole}</span>}
                  </td>
                  <td className="px-3 py-2.5"><code className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-xs text-ink">{e.action}</code></td>
                  <td className="max-w-[200px] truncate px-3 py-2.5 font-mono text-xs text-ink-muted" title={e.target || ''}>{e.target || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-ink-muted">{e.ip || '—'}</td>
                  <td className="px-3 py-2.5"><Badge variant={ov}>{ol}</Badge></td>
                  <td className="px-3 py-2.5 text-right">
                    {hasDetails && (
                      <button
                        type="button"
                        onClick={() => setOpen(expanded ? null : e.seq)}
                        aria-expanded={expanded}
                        aria-label={expanded ? 'Hide details' : 'Show details'}
                        className="rounded p-1 text-ink-subtle hover:bg-surface-sunken hover:text-ink"
                      >
                        {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                      </button>
                    )}
                  </td>
                </tr>
                {expanded && (
                  <tr className="bg-surface-muted">
                    <td colSpan={8} className="px-3 py-3">
                      {e.details && Object.keys(e.details).length > 0 && (
                        <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-white p-3 font-mono text-xs text-ink">{JSON.stringify(e.details, null, 2)}</pre>
                      )}
                      {e.hash && (
                        <p className="mt-2 break-all font-mono text-xs text-ink-muted"><span className="font-sans font-medium text-ink">Chain hash:</span> {e.hash}</p>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </Table>
      )}

      {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} noun="entries" />}
    </div>
  );
}
