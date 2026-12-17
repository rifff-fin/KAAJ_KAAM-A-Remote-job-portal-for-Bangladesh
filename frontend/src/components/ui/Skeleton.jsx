import { cn } from './cn';

/** <Skeleton className="h-4 w-32" /> — a neutral loading placeholder block. */
export default function Skeleton({ className = '', rounded = 'md' }) {
  const r = { sm: 'rounded', md: 'rounded-md', lg: 'rounded-lg', xl: 'rounded-xl', full: 'rounded-full' }[rounded] || 'rounded-md';
  return <div aria-hidden="true" className={cn('animate-pulse bg-surface-sunken', r, className)} />;
}

/** <SkeletonCard lines={3} media /> — card-shaped placeholder for lists and grids. */
export function SkeletonCard({ lines = 3, media = false, className = '' }) {
  return (
    <div aria-hidden="true" className={cn('overflow-hidden rounded-xl border border-line bg-white shadow-card', className)}>
      {media && <div className="aspect-[16/10] w-full animate-pulse bg-surface-sunken" />}
      <div className="space-y-3 p-5">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 animate-pulse rounded-full bg-surface-sunken" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/2 animate-pulse rounded bg-surface-sunken" />
            <div className="h-2.5 w-1/3 animate-pulse rounded bg-surface-sunken" />
          </div>
        </div>
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className={cn('h-3 animate-pulse rounded bg-surface-sunken', i === lines - 1 ? 'w-2/3' : 'w-full')} />
        ))}
      </div>
    </div>
  );
}
