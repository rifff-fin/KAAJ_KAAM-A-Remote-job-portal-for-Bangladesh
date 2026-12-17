import { forwardRef } from 'react';
import Spinner from './Spinner';
import { cn } from './cn';

const VARIANTS = {
  primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800',
  secondary: 'bg-brand-50 text-brand-700 hover:bg-brand-100 active:bg-brand-200',
  outline: 'border border-line-strong bg-white text-ink shadow-sm hover:border-ink-subtle hover:bg-surface-muted active:bg-surface-sunken',
  ghost: 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
  danger: 'bg-accent-600 text-white shadow-sm hover:bg-accent-700 active:bg-accent-800 focus-visible:ring-accent-500',
  // Added variants (the five above are the original contract).
  'danger-outline': 'border border-accent-200 bg-white text-accent-700 hover:bg-accent-50 active:bg-accent-100 focus-visible:ring-accent-500',
  inverse: 'bg-white text-brand-800 shadow-sm hover:bg-brand-50 active:bg-brand-100 focus-visible:ring-white focus-visible:ring-offset-brand-800',
  link: 'h-auto px-0 text-brand-700 underline-offset-4 hover:text-brand-800 hover:underline',
};

const SIZES = {
  xs: 'h-7 px-2.5 text-xs gap-1',
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
};

/**
 * <Button variant="primary|secondary|outline|ghost|danger" size="sm|md|lg"
 *         loading leftIcon={<Icon size={16} />} rightIcon fullWidth as={Link} to="/x">
 * Extra variants: danger-outline, inverse (on dark/brand backgrounds), link. Extra size: xs.
 */
const Button = forwardRef(function Button(
  { as: Component = 'button', variant = 'primary', size = 'md', loading = false, leftIcon = null,
    rightIcon = null, fullWidth = false, disabled, className = '', children, type, ...rest },
  ref
) {
  const isButton = Component === 'button';
  return (
    <Component
      ref={ref}
      type={isButton ? type || 'button' : type}
      disabled={isButton ? disabled || loading : undefined}
      aria-disabled={!isButton && disabled ? true : undefined}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap rounded-lg font-medium transition-colors duration-150',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant] || VARIANTS.primary, SIZES[size] || SIZES.md,
        variant === 'link' && 'h-auto px-0',
        fullWidth && 'w-full', className
      )}
      {...rest}
    >
      {loading ? <Spinner size="sm" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </Component>
  );
});

export default Button;
