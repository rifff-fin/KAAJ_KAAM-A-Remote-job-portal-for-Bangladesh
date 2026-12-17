import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ message, type = 'success', duration = 3000, onClose }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const styles = {
    success: { bar: 'bg-brand-600', icon: 'text-brand-600 bg-brand-50', Icon: CheckCircle2 },
    error: { bar: 'bg-accent-500', icon: 'text-accent-600 bg-accent-50', Icon: AlertCircle },
    info: { bar: 'bg-sky-500', icon: 'text-sky-600 bg-sky-50', Icon: Info },
  };
  const s = styles[type] || styles.info;

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className="fixed right-4 top-20 z-[9999] flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 overflow-hidden rounded-xl border border-line bg-white py-3 pl-4 pr-3 shadow-overlay motion-safe:animate-slide-in-right"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${s.bar}`} aria-hidden="true" />
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${s.icon}`}>
        <s.Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 self-center text-sm font-medium text-ink">{message}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="shrink-0 rounded-md p-1 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
