import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { Button } from '../../components/ui';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-surface-muted px-4 py-16">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Compass size={30} aria-hidden="true" />
        </div>
        <p className="font-mono text-sm font-medium text-ink-subtle">404 · Not found</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">This page doesn't exist</h1>
        <p className="mt-3 text-sm text-ink-muted">The link may be broken, or the page may have moved.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button as={Link} to="/" leftIcon={<Home size={16} aria-hidden="true" />}>Back to home</Button>
          <Button as={Link} to="/gigs" variant="outline">Browse gigs</Button>
        </div>
      </div>
    </main>
  );
}
