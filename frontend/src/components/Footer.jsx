import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, GraduationCap } from 'lucide-react';
import { AUTH_CHANGE_EVENT, getUser } from '../utils/auth';
import logo from '../assets/kajkamlogo.jpg';

// Site footer with the CSE447 project credits.
const GROUP = [
  { id: '23301678', name: 'Afia Tasnim' },
  { id: '22201598', name: 'Mobushir Ahmed' },
  { id: '22201979', name: 'Abdullah Al Rifat' },
];

const linkClass = 'text-sm text-ink-muted transition-colors hover:text-brand-700';

export default function Footer() {
  const [user, setUser] = useState(getUser());

  useEffect(() => {
    const onAuth = () => setUser(getUser());
    window.addEventListener(AUTH_CHANGE_EVENT, onAuth);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuth);
  }, []);

  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.4fr]">
          {/* Brand */}
          <div className="max-w-sm">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <img src={logo} alt="" className="h-9 w-9 rounded-lg object-contain ring-1 ring-line" />
              <span className="font-display text-lg font-extrabold tracking-tight text-ink">
                KAAJ<span className="text-brand-600"> KAAM</span>
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Remote work for Bangladesh, with your data encrypted at rest.
            </p>
            <Link
              to="/security"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 transition-colors hover:bg-brand-100"
            >
              <ShieldCheck size={16} aria-hidden="true" /> How we protect your data
            </Link>
          </div>

          {/* For clients */}
          <nav aria-label="For clients">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">For clients</h2>
            <ul className="mt-4 space-y-2.5">
              <li><Link to={user ? '/post-job' : '/login'} className={linkClass}>Post a job</Link></li>
              <li><Link to="/gigs" className={linkClass}>Browse freelancers</Link></li>
              <li><a href="/#how-it-works" className={linkClass}>How it works</a></li>
            </ul>
          </nav>

          {/* For freelancers */}
          <nav aria-label="For freelancers">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">For freelancers</h2>
            <ul className="mt-4 space-y-2.5">
              <li><Link to={user ? '/jobs' : '/login'} className={linkClass}>Find jobs</Link></li>
              {user?.role === 'seller' && (
                <li><Link to="/create-gig" className={linkClass}>Create a gig</Link></li>
              )}
              {!user && (
                <li><Link to="/login" className={linkClass}>Create a gig</Link></li>
              )}
              <li><Link to="/feed" className={linkClass}>Community feed</Link></li>
              <li><Link to="/security" className={linkClass}>Trust &amp; safety</Link></li>
            </ul>
          </nav>

          {/* Credits */}
          <div className="rounded-xl border border-line bg-surface-muted p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <GraduationCap size={16} className="text-brand-600" aria-hidden="true" />
              CSE447 Cryptography &amp; Cryptanalysis · BRAC University
            </p>
            <ul className="mt-3 space-y-1.5">
              {GROUP.map((m) => (
                <li key={m.id} className="flex items-baseline gap-2 text-sm text-ink-muted">
                  <span className="font-mono text-xs text-ink-subtle">{m.id}</span>
                  <span>{m.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line py-6 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} KAAJ KAAM · Made in Bangladesh</p>
          <p className="inline-flex items-center gap-1.5">
            <Lock size={12} aria-hidden="true" />
            Profiles, posts and messages are stored encrypted with RSA-OAEP and EC-ElGamal.
          </p>
        </div>
      </div>
    </footer>
  );
}
