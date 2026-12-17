import { cn } from './cn';

/** <Card padding="md|sm|lg|none" interactive>…</Card> */
export function Card({ as: Component = 'div', padding = 'md', interactive = false, className = '', children, ...rest }) {
  const pad = { none: '', sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-6 sm:p-8' }[padding];
  return (
    <Component
      className={cn(
        'rounded-xl border border-line bg-white shadow-card',
        interactive && 'transition-shadow hover:shadow-raised',
        pad, className
      )}
      {...rest}
    >
      {children}
    </Component>
  );
}

/** <CardHeader title="Sessions" subtitle="Devices signed in" action={<Button …/>} icon={<Shield/>} /> */
export function CardHeader({ title, subtitle, action, icon, className = '' }) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-4', className)}>
      <div className="flex items-start gap-3">
        {icon && <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>}
        <div>
          <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default Card;
