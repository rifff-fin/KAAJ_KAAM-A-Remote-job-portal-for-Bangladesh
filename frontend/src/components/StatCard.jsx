import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from './ui';

// Maps the legacy colour prop onto the design tokens so every dashboard reads as one system.
const TONES = {
  blue: 'bg-brand-50 text-brand-700 ring-brand-100',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  purple: 'bg-sky-50 text-sky-700 ring-sky-100',
  orange: 'bg-amber-50 text-amber-700 ring-amber-100',
  pink: 'bg-accent-50 text-accent-700 ring-accent-100',
  indigo: 'bg-surface-sunken text-ink-muted ring-line',
  teal: 'bg-teal-50 text-teal-700 ring-teal-100',
};

export default function StatCard({ icon: Icon, label, value, trend, color = 'blue' }) {
  return (
    <div className="rounded-xl border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-raised">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', TONES[color] || TONES.blue)}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="truncate font-display text-2xl font-bold tracking-tight text-ink tabular-nums">{value}</p>
        {trend && (
          <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', trend > 0 ? 'text-emerald-700' : 'text-accent-700')}>
            {trend > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {trend > 0 ? '+' : ''}{trend}%
          </span>
        )}
      </div>
    </div>
  );
}
