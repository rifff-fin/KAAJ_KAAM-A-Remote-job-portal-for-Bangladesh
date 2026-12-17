import { Check, X } from 'lucide-react';
import { cn } from '../ui';
import { passwordChecks, passwordStrength } from './passwordPolicy';

const BAR_COLORS = ['bg-line', 'bg-accent-500', 'bg-amber-500', 'bg-brand-400', 'bg-brand-600'];
const LABEL_COLORS = ['text-ink-subtle', 'text-accent-700', 'text-amber-700', 'text-brand-600', 'text-brand-700'];

/** Live policy checklist + a 4-step strength meter for a new password. */
export default function PasswordChecklist({ password, email, name, className = '' }) {
  const checks = passwordChecks(password, { email, name });
  const { score, label } = passwordStrength(password);

  return (
    <div className={cn('rounded-lg border border-line bg-surface-muted p-3', className)}>
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={cn('h-1.5 flex-1 rounded-full transition-colors', i <= score ? BAR_COLORS[score] : 'bg-line')} />
          ))}
        </div>
        <span className={cn('w-14 text-right text-xs font-medium', LABEL_COLORS[score])} aria-live="polite">
          {label ? <><span className="sr-only">Password strength: </span>{label}</> : null}
        </span>
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2" aria-label="Password requirements">
        {checks.map((c) => (
          <li key={c.id} className={cn('flex items-center gap-1.5 text-xs', c.ok ? 'text-brand-700' : 'text-ink-muted')}>
            {c.ok
              ? <Check size={14} className="shrink-0" aria-hidden="true" />
              : <X size={14} className="shrink-0 text-ink-subtle" aria-hidden="true" />}
            <span>{c.label}</span>
            <span className="sr-only">{c.ok ? '(met)' : '(not met)'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
