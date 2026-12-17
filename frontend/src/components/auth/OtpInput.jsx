import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { cn } from '../ui';

/**
 * Six one-digit boxes with auto-advance, backspace navigation and paste support.
 * <OtpInput value={code} onChange={setCode} onComplete={submit} autoFocus invalid={!!error} />
 * `value` is a string of digits; onComplete fires when all boxes are filled.
 */
const OtpInput = forwardRef(function OtpInput(
  { value = '', onChange, onComplete, length = 6, disabled = false, autoFocus = false, invalid = false,
    label = 'Verification code', className = '' },
  ref
) {
  const inputs = useRef([]);
  // Latest value, also between renders (focus moves synchronously after each keystroke).
  const current = useRef(value);
  current.current = value;

  const focusAt = (i) => {
    const el = inputs.current[Math.max(0, Math.min(length - 1, i))];
    if (el) { el.focus(); el.select(); }
  };

  useImperativeHandle(ref, () => ({ focus: () => focusAt(Math.min(current.current.length, length - 1)) }));

  useEffect(() => {
    if (autoFocus) focusAt(0);
  }, [autoFocus]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next, focusIndex) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    const previous = current.current;
    current.current = clean;
    onChange(clean);
    if (focusIndex !== undefined) focusAt(focusIndex);
    if (clean.length === length && clean !== previous) onComplete?.(clean);
  };

  /** Writes `digits` starting at box `index` (typing, autofill or paste). */
  const writeAt = (index, digits) => {
    const value = current.current;
    const start = Math.min(index, value.length); // no gaps: fill the first empty box
    const next = (value.slice(0, start) + digits + value.slice(start + digits.length)).slice(0, length);
    commit(next, Math.min(start + digits.length, length - 1));
  };

  const removeAt = (index) => {
    const value = current.current;
    if (index < 0 || index >= value.length) return;
    commit(value.slice(0, index) + value.slice(index + 1), index);
  };

  const onKeyDown = (i) => (e) => {
    const value = current.current;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      writeAt(i, e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      if (value[i]) removeAt(i);
      else if (i > 0) { removeAt(i - 1); focusAt(i - 1); }
    } else if (e.key === 'Delete') {
      e.preventDefault();
      removeAt(i);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault(); focusAt(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault(); focusAt(Math.min(i + 1, value.length));
    } else if (e.key === 'Home') {
      e.preventDefault(); focusAt(0);
    } else if (e.key === 'End') {
      e.preventDefault(); focusAt(value.length);
    } else if (e.key.length === 1) {
      e.preventDefault(); // block letters and symbols
    }
  };

  // Mobile keyboards and one-time-code autofill don't always send key events.
  const onInput = (i) => (e) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) { removeAt(i); return; }
    const old = current.current[i];
    if (raw.length === 2 && old) writeAt(i, raw[0] === old ? raw[1] : raw[0]);
    else writeAt(raw.length >= length ? 0 : i, raw);
  };

  const onPaste = (i) => (e) => {
    const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
    e.preventDefault();
    if (digits) writeAt(digits.length >= length ? 0 : i, digits.slice(0, length));
  };

  return (
    <div role="group" aria-label={label} className={cn('flex justify-center gap-2 sm:gap-2.5', className)}>
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => { inputs.current[i] = el; }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          value={value[i] || ''}
          onKeyDown={onKeyDown(i)}
          onChange={onInput(i)}
          onPaste={onPaste(i)}
          onFocus={(e) => {
            if (i > current.current.length) focusAt(current.current.length);
            else e.target.select();
          }}
          className={cn(
            'h-12 w-10 rounded-lg border bg-white text-center font-mono text-xl font-semibold text-ink sm:h-14 sm:w-12 sm:text-2xl',
            'transition-colors focus:outline-none focus:ring-2 disabled:bg-surface-sunken disabled:text-ink-subtle',
            invalid ? 'border-accent-400 focus:border-accent-500 focus:ring-accent-100'
                    : value[i] ? 'border-brand-400 focus:border-brand-500 focus:ring-brand-100'
                               : 'border-line-strong focus:border-brand-500 focus:ring-brand-100'
          )}
        />
      ))}
    </div>
  );
});

export default OtpInput;
