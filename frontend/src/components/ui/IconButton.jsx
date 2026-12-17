import { forwardRef } from 'react';
import { cn } from './cn';

const VARIANTS = {
  ghost: 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
  outline: 'border border-line bg-white text-ink-muted shadow-sm hover:bg-surface-muted hover:text-ink',
  subtle: 'bg-surface-sunken text-ink-muted hover:bg-line hover:text-ink',
  brand: 'bg-brand-600 text-white hover:bg-brand-700',
  danger: 'text-accent-600 hover:bg-accent-50 hover:text-accent-700',
  inverse: 'bg-white/10 text-white hover:bg-white/20',
};
const SIZES = { sm: 'h-8 w-8', md: 'h-10 w-10', lg: 'h-12 w-12' };

/**
 * Square icon-only button with an accessible label and an optional count badge.
 * <IconButton label="Notifications" badge={3} variant="ghost|outline|subtle|brand|danger|inverse" size="sm|md|lg" onClick={fn}><Bell size={20}/></IconButton>
 */
const IconButton = forwardRef(function IconButton(
  { label, badge, badgeTone = 'accent', variant = 'ghost', size = 'md', active = false, className = '', children, type = 'button', ...rest },
  ref
) {
  const showBadge = badge !== undefined && badge !== null && badge !== false && badge !== 0;
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-lg transition-colors duration-150',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant] || VARIANTS.ghost, SIZES[size] || SIZES.md,
        active && 'bg-surface-sunken text-ink',
        className
      )}
      {...rest}
    >
      {children}
      {showBadge && (
        <span
          className={cn(
            'absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white tabular-nums',
            badgeTone === 'brand' ? 'bg-brand-600' : 'bg-accent-500'
          )}
        >
          {typeof badge === 'number' && badge > 9 ? '9+' : badge}
        </span>
      )}
    </button>
  );
});

export default IconButton;
