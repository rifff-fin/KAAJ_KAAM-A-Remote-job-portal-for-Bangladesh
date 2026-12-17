import { Lock } from 'lucide-react';
import Badge from './Badge';

/**
 * Small trust marker for data that is stored encrypted at rest.
 * <EncryptedBadge /> or <EncryptedBadge label="Encrypted at rest" />
 */
export default function EncryptedBadge({ label = 'Encrypted', title = 'Stored encrypted at rest and integrity-protected with an HMAC', className = '' }) {
  return (
    <span title={title} className="inline-flex">
      <Badge variant="brand" icon={<Lock size={11} aria-hidden="true" />} className={className}>
        {label}
      </Badge>
    </span>
  );
}
