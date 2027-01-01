// "How your data is protected": the algorithm mapping and the live public keys.
import { Link } from 'react-router-dom';
import { ArrowRight, Lock } from 'lucide-react';
import { Badge, Card, CardHeader } from '../../components/ui';
import PublicKeyTable from '../common/PublicKeys';
import { PROTECTION_MAP } from '../common/cryptoInfo';

export default function DataProtectionCard() {
  return (
    <Card>
      <CardHeader
        icon={<Lock size={18} aria-hidden="true" />}
        title="How your data is protected"
        subtitle="Your details are encrypted before they reach the database, with algorithms implemented from scratch."
        action={(
          <Link to="/security" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800">
            Learn more <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      />

      <ul className="grid gap-3 sm:grid-cols-2">
        {PROTECTION_MAP.map((row) => (
          <li key={row.what} className="rounded-xl border border-line p-4">
            <p className="font-medium text-ink">{row.what}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{row.detail}</p>
            <Badge variant={row.tone} className="mt-2">{row.how}</Badge>
          </li>
        ))}
      </ul>

      <h4 className="mb-2 mt-6 text-sm font-semibold text-ink">Keys in use right now</h4>
      <PublicKeyTable compact />
      <p className="mt-2 text-xs text-ink-subtle">
        Private keys and HMAC keys never leave the server. Each is stored wrapped (encrypted) under a root key that is kept
        outside the database.
      </p>
    </Card>
  );
}
