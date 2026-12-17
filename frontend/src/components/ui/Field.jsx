import { forwardRef, useId } from 'react';
import { cn } from './cn';

const control = (error) => cn(
  'block w-full rounded-lg border bg-white px-3 text-sm text-ink placeholder:text-ink-subtle',
  'transition-colors focus:outline-none focus:ring-2',
  error ? 'border-accent-400 focus:border-accent-500 focus:ring-accent-100'
        : 'border-line-strong focus:border-brand-500 focus:ring-brand-100',
  'disabled:bg-surface-sunken disabled:text-ink-subtle'
);

function Wrapper({ id, label, hint, error, required, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {label}{required && <span className="ml-0.5 text-accent-600">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-accent-700">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

/** <Input label="Email" error="…" hint="…" leftIcon={<Mail size={16} />} {...inputProps} /> */
export const Input = forwardRef(function Input(
  { label, hint, error, leftIcon, rightSlot, className = '', wrapperClassName = '', id, required, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrapper id={fieldId} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <div className="relative">
        {leftIcon && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-subtle">{leftIcon}</span>}
        <input
          ref={ref}
          id={fieldId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
          className={cn(control(error), 'h-10', leftIcon && 'pl-9', rightSlot && 'pr-10', className)}
          {...rest}
        />
        {rightSlot && <span className="absolute inset-y-0 right-2 flex items-center">{rightSlot}</span>}
      </div>
    </Wrapper>
  );
});

/** <Textarea label="Bio" rows={4} … /> */
export const Textarea = forwardRef(function Textarea(
  { label, hint, error, className = '', wrapperClassName = '', id, required, rows = 4, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrapper id={fieldId} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        className={cn(control(error), 'py-2', className)}
        {...rest}
      />
    </Wrapper>
  );
});

/** <Select label="Role" options={[{ value: 'buyer', label: 'Client' }]} … /> (or pass <option> children) */
export const Select = forwardRef(function Select(
  { label, hint, error, options, children, className = '', wrapperClassName = '', id, required, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrapper id={fieldId} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <select
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        className={cn(control(error), 'h-10 pr-8', className)}
        {...rest}
      >
        {options ? options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>) : children}
      </select>
    </Wrapper>
  );
});
