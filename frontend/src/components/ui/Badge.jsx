import { cn } from './cn';

const VARIANTS = {
  neutral: 'bg-surface-sunken text-ink-muted ring-line',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-accent-50 text-accent-700 ring-accent-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
};

const DOTS = {
  neutral: 'bg-ink-subtle',
  brand: 'bg-brand-500',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-accent-500',
  info: 'bg-sky-500',
};

/**
 * <Badge variant="neutral|brand|success|warning|danger|info" icon={<Lock size={12}/>}>Encrypted</Badge>
 * Optional (added): dot — shows a small status dot before the label; size="sm|md".
 */
export default function Badge({ variant = 'neutral', icon = null, dot = false, size = 'sm', className = '', children }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-medium ring-1 ring-inset',
        size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-xs',
        VARIANTS[variant] || VARIANTS.neutral, className
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[variant] || DOTS.neutral)} aria-hidden="true" />}
      {icon}
      {children}
    </span>
  );
}
