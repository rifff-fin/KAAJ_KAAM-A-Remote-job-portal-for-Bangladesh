// /settings/security: two-step verification, sessions, password, data protection.
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';
import TwoFactorCard from './TwoFactorCard';
import SessionsCard from './SessionsCard';
import ChangePasswordCard from './ChangePasswordCard';
import DataProtectionCard from './DataProtectionCard';

export default function SecuritySettings() {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-surface-muted px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link to="/settings" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
          <ArrowLeft size={16} aria-hidden="true" /> Settings
        </Link>
        <PageHeader
          eyebrow="Account security"
          title="Security"
          subtitle="Manage how you sign in, where you're signed in, and see how your data is encrypted."
          actions={(
            <Button as={Link} to="/security" variant="outline" leftIcon={<ShieldCheck size={16} aria-hidden="true" />}>
              How we protect your data
            </Button>
          )}
        />
        <div className="space-y-6">
          <TwoFactorCard />
          <SessionsCard />
          <ChangePasswordCard />
          <DataProtectionCard />
        </div>
      </div>
    </main>
  );
}
