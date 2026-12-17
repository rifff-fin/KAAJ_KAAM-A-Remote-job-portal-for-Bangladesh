// Small display pieces for keys and ciphertexts, shared by the security pages
// and the admin console.
import { Badge, cn } from '../../components/ui';
import CopyButton from './CopyButton';
import { KEY_STATUS } from './cryptoInfo';

export function KeyStatusBadge({ status }) {
  const s = KEY_STATUS[status] || { variant: 'neutral', label: status || 'unknown' };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

/** A hex fingerprint shown in groups of 4, shortened, with the full value in a tooltip and a copy button. */
export function Fingerprint({ value, chars = 16, className = '' }) {
  if (!value) return <span className="text-ink-subtle">—</span>;
  const shown = value.slice(0, chars).match(/.{1,4}/g).join(' ');
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <span className="font-mono text-xs text-ink-muted" title={value}>
        {shown}{value.length > chars ? ' …' : ''}
      </span>
      <CopyButton value={value} label="Copy fingerprint" />
    </span>
  );
}

const SEGMENTS = [
  { key: 'version', label: 'format', className: 'text-ink-subtle' },
  { key: 'alg', label: 'algorithm', className: 'text-violet-700' },
  { key: 'kid', label: 'key id', className: 'text-sky-700' },
  { key: 'payload', label: 'ciphertext', className: 'text-ink' },
  { key: 'tag', label: 'HMAC tag', className: 'text-amber-700' },
];

export const CIPHER_SEGMENTS = SEGMENTS;

/** Splits "kk1.<alg>.<kid>.<payload>.<tag>"; returns null for anything else. */
export function parseStored(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split('.');
  if (parts.length !== 5 || parts[0] !== 'kk1') return null;
  const [version, alg, kid, payload, tag] = parts;
  return { version, alg, kid, payload, tag };
}

const shorten = (s, head, tail) => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);

/** Colour-coded stored value. `full` shows the whole ciphertext; otherwise it is shortened. */
export function CipherText({ value, full = false, className = '' }) {
  const parsed = parseStored(value);
  if (!parsed) {
    return <code className={cn('break-all font-mono text-xs text-ink-muted', className)}>{String(value ?? '')}</code>;
  }
  return (
    <code className={cn('break-all font-mono text-xs leading-relaxed', className)}>
      {SEGMENTS.map((seg, i) => {
        let text = parsed[seg.key];
        if (!full && seg.key === 'payload') text = shorten(text, 28, 10);
        if (!full && seg.key === 'tag') text = shorten(text, 10, 6);
        return (
          <span key={seg.key}>
            {i > 0 && <span className="text-ink-subtle">.</span>}
            <span className={seg.className}>{text}</span>
          </span>
        );
      })}
    </code>
  );
}

/** Legend for CipherText colours. */
export function CipherLegend({ className = '' }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs', className)}>
      {SEGMENTS.map((seg) => (
        <li key={seg.key} className="inline-flex items-center gap-1.5">
          <span className={cn('font-mono font-semibold', seg.className)}>■</span>
          <span className="text-ink-muted">{seg.label}</span>
        </li>
      ))}
    </ul>
  );
}
