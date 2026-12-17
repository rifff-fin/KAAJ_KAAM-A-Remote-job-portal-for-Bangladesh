import Spinner from './Spinner';
import { cn } from './cn';

/** <LoadingState label="Loading jobs…" /> — centred spinner with a caption, for page or panel loads. */
export default function LoadingState({ label = 'Loading…', className = '', size = 'lg' }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-16 text-center', className)} role="status">
      <Spinner size={size} className="text-brand-600" label={label} />
      <p className="text-sm text-ink-muted">{label}</p>
    </div>
  );
}
