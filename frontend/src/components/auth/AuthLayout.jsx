import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Badge, Card, cn } from '../ui';
import logo from '../../assets/kajkamlogo.jpg';

/** Centered auth card on a soft brand background, with the logo and a 2FA badge. */
export default function AuthLayout({ children, footer, wide = false }) {
  return (
    <main className="relative flex min-h-[calc(100vh-4rem)] items-start justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-surface-muted to-white px-4 py-10 sm:items-center sm:py-16">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand-100/60 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -right-24 h-80 w-80 rounded-full bg-brand-200/40 blur-3xl" />

      <div className={cn('relative w-full', wide ? 'max-w-xl' : 'max-w-md')}>
        <div className="mb-6 flex flex-col items-center text-center">
          <Link to="/" className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            <img src={logo} alt="" className="h-10 w-10 rounded-xl object-cover shadow-card" />
            <span className="font-display text-xl font-bold tracking-tight text-ink">KAAJ KAAM</span>
          </Link>
          <Badge variant="brand" icon={<ShieldCheck size={12} aria-hidden="true" />} className="mt-3">
            Protected by 2-step verification
          </Badge>
        </div>

        <Card padding="lg" className="shadow-raised">{children}</Card>

        {footer && <div className="mt-6 text-center text-sm text-ink-muted">{footer}</div>}
      </div>
    </main>
  );
}
