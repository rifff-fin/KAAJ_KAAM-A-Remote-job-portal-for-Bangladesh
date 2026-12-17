import { cn } from './cn';

/** <Tabs tabs={[{ id: 'users', label: 'Users', icon: <Users size={16}/>, count: 3 }]} active="users" onChange={setTab} /> */
export default function Tabs({ tabs, active, onChange, className = '' }) {
  return (
    <div className={cn('-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1', className)} role="tablist">
      {tabs.map((t) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(t.id)}
            className={cn(
              '-mb-px inline-flex items-center gap-2 whitespace-nowrap rounded-t-md border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
              selected ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-muted hover:border-line-strong hover:text-ink'
            )}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && t.count !== null && (
              <span className={cn('rounded-full px-1.5 py-px text-xs tabular-nums', selected ? 'bg-brand-100 text-brand-700' : 'bg-surface-sunken text-ink-muted')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
