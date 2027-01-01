// Small building blocks shared by the admin tabs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Alert, Button, cn } from '../../components/ui';
import { adminError, useStepUp } from './stepUp';

/**
 * Loads `loader()` (an API call) through the step-up wrapper whenever `key` changes.
 * Stale responses from earlier keys are ignored.
 */
export function useAdminData(loader, key, fallback = "Couldn't load this data.") {
  const { run } = useStepUp();
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const latest = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const load = useCallback(async () => {
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { data } = await run(() => loaderRef.current());
      if (id === latest.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (id === latest.current) setState((s) => ({ data: s.data, loading: false, error: adminError(err, fallback) }));
    }
  }, [run, fallback]);

  useEffect(() => { load(); }, [load, key]);

  return { ...state, reload: load, setData: (fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })) };
}

export function ErrorPanel({ message, onRetry, className = '' }) {
  return (
    <Alert variant="error" className={className}>
      <span className="flex flex-wrap items-center justify-between gap-2">
        {message}
        {onRetry && <Button size="sm" variant="outline" onClick={onRetry} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>Retry</Button>}
      </span>
    </Alert>
  );
}

export function Pagination({ page, pages, total, onChange, noun = 'items' }) {
  if (!pages || pages <= 1) {
    return typeof total === 'number' ? <p className="mt-3 text-xs text-ink-subtle">{total} {noun}</p> : null;
  }
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-ink-muted">Page {page} of {pages} · {total} {noun}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)} leftIcon={<ChevronLeft size={14} aria-hidden="true" />}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onChange(page + 1)} rightIcon={<ChevronRight size={14} aria-hidden="true" />}>Next</Button>
      </div>
    </div>
  );
}

/** A horizontally scrollable table shell with consistent header styles. */
export function Table({ head, children, minWidth = 720, className = '' }) {
  return (
    <div className={cn('overflow-x-auto rounded-xl border border-line bg-white shadow-card', className)}>
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={cn('px-3 py-2.5 font-medium', h.className)}>{h.label ?? h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
