import { cn } from './cn';

const WIDTHS = { sm: 'max-w-3xl', md: 'max-w-5xl', lg: 'max-w-7xl', full: 'max-w-none' };

/**
 * Standard page shell: muted page background + centred container with the house padding.
 * <Page size="sm|md|lg|full">…</Page>       (renders <main>)
 * <Container size="lg" className="py-8">…</Container>
 */
export function Container({ size = 'lg', className = '', children, as: Comp = 'div' }) {
  return <Comp className={cn('mx-auto w-full px-4 sm:px-6 lg:px-8', WIDTHS[size] || WIDTHS.lg, className)}>{children}</Comp>;
}

export function Page({ size = 'lg', className = '', children }) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-surface-muted">
      <Container size={size} className={cn('py-8', className)}>{children}</Container>
    </main>
  );
}

export default Container;
