import { Link } from 'react-router-dom';
import { ShieldAlert, Home } from 'lucide-react';
import { Button } from '../../components/ui';

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-surface-muted px-4 py-16">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-50 text-accent-600">
          <ShieldAlert size={30} aria-hidden="true" />
        </div>
        <p className="font-mono text-sm font-medium text-ink-subtle">403 · Forbidden</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">You don't have access to this page</h1>
        <p className="mt-3 text-sm text-ink-muted">
          Your account's role doesn't include this permission. If you think this is a mistake, contact an administrator.
        </p>
        <Button as={Link} to="/" className="mt-6" leftIcon={<Home size={16} aria-hidden="true" />}>
          Back to home
        </Button>
      </div>
    </main>
  );
}
