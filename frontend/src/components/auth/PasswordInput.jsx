import { forwardRef, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Input } from '../ui';

/** <PasswordInput label="Password" …inputProps />: an Input with a show/hide toggle. */
const PasswordInput = forwardRef(function PasswordInput({ showIcon = true, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      ref={ref}
      type={visible ? 'text' : 'password'}
      leftIcon={showIcon ? <Lock size={16} aria-hidden="true" /> : undefined}
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      rightSlot={(
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="rounded-md p-1.5 text-ink-subtle hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      )}
      {...props}
    />
  );
});

export default PasswordInput;
