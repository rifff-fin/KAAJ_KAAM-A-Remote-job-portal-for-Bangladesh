// Live list of the server's public keys (GET /keys/public): kid, algorithm,
// status and fingerprint. Private halves never leave the server.
import { useEffect, useState } from 'react';
import { KeyRound, RefreshCw } from 'lucide-react';
import API from '../../api';
import { Alert, Button, EmptyState, Spinner } from '../../components/ui';
import { Fingerprint, KeyStatusBadge } from './KeyBits';
import { purposeInfo } from './cryptoInfo';
import { fmtDate } from './format';

export function usePublicKeys() {
  const [state, setState] = useState({ keys: [], loading: true, error: null });

  const load = () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    API.get('/keys/public', { skipAuthRedirect: true })
      .then(({ data }) => setState({ keys: Array.isArray(data?.keys) ? data.keys : [], loading: false, error: null }))
      .catch(() => setState({ keys: [], loading: false, error: "Couldn't load the key list." }));
  };

  useEffect(load, []);
  return { ...state, reload: load };
}

export default function PublicKeyTable({ compact = false }) {
  const { keys, loading, error, reload } = usePublicKeys();

  if (loading) {
    return <div className="flex justify-center py-6 text-brand-600"><Spinner label="Loading keys" /></div>;
  }
  if (error) {
    return (
      <Alert variant="error">
        <span className="flex flex-wrap items-center justify-between gap-2">
          {error}
          <Button size="sm" variant="outline" onClick={reload} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Retry</Button>
        </span>
      </Alert>
    );
  }
  if (!keys.length) {
    return <EmptyState icon={<KeyRound size={24} aria-hidden="true" />} title="No public keys yet" description="The key list will appear once the server's key-management module is initialised." />;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Key ID</th>
            {!compact && <th scope="col" className="px-3 py-2 font-medium">Protects</th>}
            <th scope="col" className="px-3 py-2 font-medium">Algorithm</th>
            <th scope="col" className="px-3 py-2 font-medium">Status</th>
            <th scope="col" className="px-3 py-2 font-medium">Fingerprint</th>
            {!compact && <th scope="col" className="px-3 py-2 font-medium">Created</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {keys.map((k) => (
            <tr key={k.kid} className="bg-white">
              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-ink">{k.kid}</td>
              {!compact && <td className="px-3 py-2.5 text-ink-muted">{purposeInfo(k.purpose).label}</td>}
              <td className="whitespace-nowrap px-3 py-2.5 text-ink-muted">{k.algorithm}</td>
              <td className="px-3 py-2.5"><KeyStatusBadge status={k.status} /></td>
              <td className="px-3 py-2.5"><Fingerprint value={k.fingerprint} /></td>
              {!compact && <td className="whitespace-nowrap px-3 py-2.5 text-ink-muted">{fmtDate(k.createdAt)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
