import { cn } from './cn';

const TONES = {
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  warning: 'bg-amber-50 text-amber-700 ring-amber-100',
  info: 'bg-sky-50 text-sky-700 ring-sky-100',
  accent: 'bg-accent-50 text-accent-700 ring-accent-100',
  neutral: 'bg-surface-sunken text-ink-muted ring-line',
};

/**
 * <StatTile label="Total earned" value="৳12,500" icon={<Wallet size={18}/>} hint="Last 30 days"
 *           tone="brand|success|warning|info|accent|neutral" onClick={fn} />
 */
export default function StatTile({ label, value, icon, hint, tone = 'brand', onClick, className = '' }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-4 rounded-xl border border-line bg-white p-5 text-left shadow-card',
        onClick && 'transition-shadow hover:shadow-raised focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        className
      )}
    >
      {icon && (
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', TONES[tone] || TONES.brand)}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink-muted">{label}</span>
        <span className="mt-1 block truncate font-display text-2xl font-bold tracking-tight text-ink tabular-nums">{value}</span>
        {hint && <span className="mt-1 block text-xs text-ink-subtle">{hint}</span>}
      </span>
    </Comp>
  );
}
