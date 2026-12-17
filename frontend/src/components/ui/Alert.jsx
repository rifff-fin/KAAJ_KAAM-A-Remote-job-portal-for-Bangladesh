import { Info, CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-react';
import { cn } from './cn';

const VARIANTS = {
  info: { box: 'border-sky-200 bg-sky-50 text-sky-900', Icon: Info, icon: 'text-sky-600' },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-900', Icon: CheckCircle2, icon: 'text-emerald-600' },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-900', Icon: AlertTriangle, icon: 'text-amber-600' },
  error: { box: 'border-accent-200 bg-accent-50 text-accent-900', Icon: XCircle, icon: 'text-accent-600' },
};

/** <Alert variant="info|success|warning|error" title="…" onClose={fn}>message</Alert> */
export default function Alert({ variant = 'info', title, onClose, className = '', children }) {
  const v = VARIANTS[variant] || VARIANTS.info;
  return (
    <div role={variant === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-3.5 text-sm', v.box, className)}>
      <v.Icon size={18} className={cn('mt-0.5 shrink-0', v.icon)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'break-words leading-relaxed')}>{children}</div>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 self-start rounded p-0.5 opacity-60 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
