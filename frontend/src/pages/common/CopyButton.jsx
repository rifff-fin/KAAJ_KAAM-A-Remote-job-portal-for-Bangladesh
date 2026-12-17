import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../components/ui';

/** Small icon button that copies `value` to the clipboard. */
export default function CopyButton({ value, label = 'Copy', className = '', children }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      /* clipboard blocked (e.g. insecure context): nothing to do */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md p-1 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        className
      )}
    >
      {copied ? <Check size={14} className="text-brand-600" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {children}
    </button>
  );
}
