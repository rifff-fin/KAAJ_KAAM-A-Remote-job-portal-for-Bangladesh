import { useEffect, useState } from 'react';
import { cn } from './cn';

const SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
  '2xl': 'h-24 w-24 text-2xl',
  '3xl': 'h-32 w-32 text-3xl',
};

const DOT = { xs: 'h-2 w-2', sm: 'h-2.5 w-2.5', md: 'h-3 w-3', lg: 'h-3 w-3', xl: 'h-3.5 w-3.5', '2xl': 'h-4 w-4', '3xl': 'h-5 w-5' };

const initialsOf = (name = '') =>
  String(name).trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

/**
 * <Avatar src={url} name="Afia Tasnim" size="xs|sm|md|lg|xl|2xl|3xl" status="online|offline" />
 * Falls back to initials when there is no image or it fails to load.
 */
export default function Avatar({ src, name, alt, size = 'md', status, square = false, className = '', imgClassName = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const shape = square ? 'rounded-xl' : 'rounded-full';
  const label = alt ?? name ?? '';

  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={label}
          onError={() => setFailed(true)}
          className={cn('bg-surface-sunken object-cover ring-1 ring-black/5', shape, SIZES[size] || SIZES.md, imgClassName)}
        />
      ) : (
        <span
          role="img"
          aria-label={label || 'User'}
          className={cn(
            'inline-flex select-none items-center justify-center bg-brand-100 font-semibold text-brand-800 ring-1 ring-inset ring-brand-200/60',
            shape, SIZES[size] || SIZES.md, imgClassName
          )}
        >
          {initialsOf(name)}
        </span>
      )}
      {status && (
        <span
          className={cn(
            'absolute bottom-0 right-0 block rounded-full ring-2 ring-white',
            status === 'online' ? 'bg-emerald-500' : 'bg-line-strong',
            DOT[size] || DOT.md
          )}
          aria-label={status === 'online' ? 'Online' : 'Offline'}
        />
      )}
    </span>
  );
}
