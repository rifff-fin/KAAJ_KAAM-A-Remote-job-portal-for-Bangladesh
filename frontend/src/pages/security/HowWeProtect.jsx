// /security: public explainer of the CSE447 security design, for users and for
// the lab demo. Wording follows CSE447_SECURITY_EXPLAINED.md.
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowRight, Cookie, Database, Fingerprint, GraduationCap, KeyRound, Lock, Mail, ScrollText,
  Server, ShieldCheck, Smartphone, Timer, UserCog, Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Badge, Button, Card, cn } from '../../components/ui';
import PublicKeyTable from '../common/PublicKeys';
import { CipherLegend, CipherText } from '../common/KeyBits';
import { fmtTimeLimits } from '../common/format';
import { getSessionTimeout } from '../../utils/auth';

const SECTIONS = [
  { id: 'what', label: 'What is encrypted' },
  { id: 'format', label: 'Stored format' },
  { id: 'etm', label: 'Encrypt-then-MAC' },
  { id: 'keys', label: 'Key management' },
  { id: 'sessions', label: 'Sessions' },
  { id: '2fa', label: '2-step verification' },
  { id: 'rbac', label: 'Access control' },
  { id: 'live', label: 'Live keys' },
];

const DATA_TABLE = [
  {
    data: 'Identity & contact details',
    examples: 'Name, email, phone, location, website, company name',
    alg: 'EC-ElGamal on secp256k1',
    key: 'ecc-pii-N',
    why: 'Short fields read on almost every page: one 30-byte point, one fast scalar multiplication. 128-bit security level.',
  },
  {
    data: 'Authenticator-app secrets',
    examples: 'The TOTP secret behind your 6-digit codes',
    alg: 'EC-ElGamal on secp256k1',
    key: 'ecc-pii-N',
    why: 'Must be recoverable to check codes, so it is encrypted, not hashed. 20 bytes fit in one point.',
  },
  {
    data: 'Everything you write',
    examples: 'Posts and comments, job posts, applications and proposals, gigs, chat messages, reviews, orders, meetings, notifications, profile text',
    alg: 'RSA-2048 with OAEP (SHA-256)',
    key: 'rsa-content-N',
    why: 'Long text: 190 bytes per RSA block (vs 30 per ECC point), about 2.5× cheaper per byte to decrypt.',
  },
  {
    data: 'Integrity of every encrypted value',
    examples: 'Plus the audit-log chain and the key records',
    alg: 'HMAC-SHA256',
    key: 'hmac-mac-N',
    why: 'Any change to stored data is detected before decryption.',
  },
  {
    data: 'Email lookup and keyword search',
    examples: 'Finding your account at login, searching names and titles',
    alg: 'HMAC-SHA256 blind index',
    key: 'hmac-bidx-N',
    why: 'Finds records without decrypting them. Reveals only equality, never the word itself.',
  },
  {
    data: 'Sessions, one-time codes, CSRF tokens',
    examples: 'The database keeps only their HMAC',
    alg: 'HMAC-SHA256',
    key: 'hmac-session-N',
    why: 'We only need to ask "does this match?", so a leaked table holds nothing usable.',
  },
  {
    data: 'Passwords',
    examples: 'Never stored, never decryptable',
    alg: 'PBKDF2-HMAC-SHA256, 310,000 iterations, 16-byte per-user salt',
    key: '—',
    why: 'One-way: the password can be checked but never recovered. The salt defeats precomputed tables.',
  },
];

const DETECTS = [
  ['Change any character of the ciphertext', 'The payload differs, so the tag differs'],
  ['Delete, reorder or duplicate RSA blocks or ECC points', 'The payload differs'],
  ['Exploit malleability (add a point to C₂, multiply an RSA block)', 'The payload differs'],
  ["Copy user A's encrypted phone into user B's record (cut-and-paste)", 'The document id is inside the tag'],
  ['Move a value from one field to another (bio → name)', 'The field path is inside the tag'],
  ['Edit the key id to point at another key', 'The kid is inside the tag'],
  ['Forge a brand-new value', 'Impossible without the MAC key'],
];

const DATA_KEYS = [
  { kid: 'ecc-pii', alg: 'secp256k1', use: 'Identity & contact', tone: 'bg-violet-50 text-violet-800 ring-violet-200' },
  { kid: 'rsa-content', alg: 'RSA-2048', use: 'All written content', tone: 'bg-sky-50 text-sky-800 ring-sky-200' },
  { kid: 'hmac-mac', alg: '32-byte key', use: 'Integrity tags', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  { kid: 'hmac-bidx', alg: '32-byte key', use: 'Blind indexes', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  { kid: 'hmac-session', alg: '32-byte key', use: 'Sessions, OTPs, CSRF', tone: 'bg-rose-50 text-rose-800 ring-rose-200' },
];

const COMPROMISE = [
  ['The database only', 'No', 'Data keys are stored wrapped; the root key is not in the database.'],
  ['The root key only', 'No', 'There is nothing to decrypt without the database.'],
  ['Both', 'Yes', 'Rotate the root key and data keys at once; this is why they are kept apart.'],
  ['The running server', 'Yes', 'A limit of any server-side encryption design.'],
];

const RBAC = [
  ['Read public jobs, gigs, feed, profiles', true, true, true],
  ['Create a job post', true, false, false],
  ['Create a gig', false, true, false],
  ['Post, comment and chat', true, true, true],
  ['Edit or delete your own content', true, true, true],
  ['Wallet: deposit, pay, withdraw', true, true, false],
  ['Manage users, reports, audit log', false, false, true],
  ['View and rotate keys, Encryption Inspector', false, false, true],
];

const TEAM = [
  { id: '23301678', name: 'Afia Tasnim' },
  { id: '22201598', name: 'Mobushir Ahmed' },
  { id: '22201979', name: 'Abdullah Al Rifat' },
];

const EXAMPLE = 'kk1.ecg.ecc-pii-1.Ah3kQm9xV2pL7tR4cN8sW1yB6dF0gJ5hK3zQp9Zw.T1xA7vK2mQ9rLw';

function Section({ id, eyebrow, title, intro, children }) {
  return (
    <section id={id} className="scroll-mt-24 py-10 sm:py-14">
      {eyebrow && <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">{eyebrow}</p>}
      <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h2>
      {intro && <p className="mt-2 max-w-3xl text-sm text-ink-muted sm:text-base">{intro}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function FeatureCard({ icon, title, children }) {
  return (
    <Card padding="sm" className="h-full">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
        <div>
          <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
          <div className="mt-1 text-sm text-ink-muted">{children}</div>
        </div>
      </div>
    </Card>
  );
}

function KeyHierarchy() {
  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-8">
      <div className="mx-auto max-w-md rounded-xl bg-gradient-to-br from-brand-700 to-brand-900 p-4 text-center text-white shadow-raised">
        <p className="flex items-center justify-center gap-2 font-mono text-sm font-semibold">
          <KeyRound size={16} aria-hidden="true" /> KMS_ROOT_KEY
        </p>
        <p className="mt-1 text-xs text-brand-100">secp256k1 private key · server environment only · never in MongoDB or git</p>
      </div>

      <div className="flex flex-col items-center py-3 text-center" aria-hidden="true">
        <span className="h-5 w-px bg-line-strong" />
        <span className="rounded-full bg-surface-sunken px-3 py-1 text-xs font-medium text-ink-muted">EC-ElGamal wraps (encrypts) every data key</span>
        <span className="h-5 w-px bg-line-strong" />
      </div>

      {/* Horizontal connector on wide screens */}
      <div className="relative hidden lg:block" aria-hidden="true">
        <span className="absolute left-[10%] right-[10%] top-0 h-px bg-line-strong" />
        <div className="grid grid-cols-5">
          {DATA_KEYS.map((k) => <span key={k.kid} className="mx-auto h-4 w-px bg-line-strong" />)}
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {DATA_KEYS.map((k) => (
          <li key={k.kid} className={cn('rounded-xl p-3 text-center ring-1 ring-inset', k.tone)}>
            <p className="font-mono text-sm font-semibold">{k.kid}-vN</p>
            <p className="mt-0.5 text-xs opacity-80">{k.alg}</p>
            <p className="mt-1.5 text-xs font-medium">{k.use}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-center text-xs text-ink-subtle">
        Envelope encryption built only from asymmetric primitives: data keys protect the data, the root key protects the data keys.
        Each key record also carries a MAC, so nobody can swap in their own public key.
      </p>
    </div>
  );
}

function Lifecycle() {
  const stages = [
    { name: 'Active', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200', text: 'Encrypts all new data.' },
    { name: 'Decrypt-only', tone: 'bg-amber-50 text-amber-800 ring-amber-200', text: 'After a rotation: still decrypts old data while a background job re-encrypts every value carrying its kid.' },
    { name: 'Destroyed', tone: 'bg-surface-sunken text-ink-muted ring-line', text: 'Once nothing refers to it, the wrapped secret is deleted.' },
  ];
  return (
    <ol className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
      {stages.map((s, i) => (
        <li key={s.name} className="contents">
          <div className={cn('flex-1 rounded-xl p-4 ring-1 ring-inset', s.tone)}>
            <p className="font-display text-sm font-semibold">{s.name}</p>
            <p className="mt-1 text-xs opacity-90">{s.text}</p>
          </div>
          {i < stages.length - 1 && (
            <span className="flex justify-center text-ink-subtle" aria-hidden="true">
              <ArrowDown size={18} className="md:hidden" />
              <ArrowRight size={18} className="hidden md:block" />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

const Tick = ({ on }) => (
  on
    ? <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700" aria-label="Allowed">✓</span>
    : <span className="text-ink-subtle" aria-label="Not allowed">—</span>
);

export default function HowWeProtect() {
  const { user } = useAuth();

  return (
    <main className="bg-surface-muted">
      {/* Hero */}
      <div className="border-b border-line bg-gradient-to-br from-brand-50 via-white to-surface-muted">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <Badge variant="brand" icon={<ShieldCheck size={12} aria-hidden="true" />}>Security</Badge>
          <h1 className="mt-3 max-w-3xl font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            How KAAJ KAAM protects your data
          </h1>
          <p className="mt-3 max-w-2xl text-base text-ink-muted">
            Your identity details and everything you write are encrypted before they reach our database, and every
            encrypted value carries an integrity tag. The cryptography (RSA, elliptic curves, SHA-256, HMAC, PBKDF2) was
            implemented from scratch for CSE447.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Badge variant="neutral">EC-ElGamal · secp256k1</Badge>
            <Badge variant="neutral">RSA-2048 · OAEP</Badge>
            <Badge variant="neutral">HMAC-SHA256</Badge>
            <Badge variant="neutral">PBKDF2 · 310,000 iterations</Badge>
            <Badge variant="neutral">TOTP (RFC 6238)</Badge>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {user ? (
              <Button as={Link} to="/settings/security" leftIcon={<Lock size={16} aria-hidden="true" />}>Your security settings</Button>
            ) : (
              <Button as={Link} to="/signup" rightIcon={<ArrowRight size={16} aria-hidden="true" />}>Create a protected account</Button>
            )}
            <Button as="a" href="#live" variant="outline">See the live keys</Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <nav aria-label="On this page" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line py-3">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="whitespace-nowrap rounded-full px-3 py-1 text-sm text-ink-muted hover:bg-white hover:text-ink">
              {s.label}
            </a>
          ))}
        </nav>

        <Section
          id="what"
          eyebrow="Encryption at rest"
          title="What is encrypted, and with what"
          intro="Who you are is protected with elliptic-curve cryptography; what you write is protected with RSA. Two different asymmetric algorithms, with separate keys, so a break of one doesn't expose the other."
        >
          <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Data</th>
                  <th scope="col" className="px-4 py-3 font-medium">Algorithm</th>
                  <th scope="col" className="px-4 py-3 font-medium">Key</th>
                  <th scope="col" className="px-4 py-3 font-medium">Why</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {DATA_TABLE.map((r) => (
                  <tr key={r.data} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{r.data}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{r.examples}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">{r.alg}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-muted">{r.key}</td>
                    <td className="px-4 py-3 text-ink-muted">{r.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">
            Left in plain text on purpose, because the site must filter, sort or count on them: ids and references, roles,
            statuses, timestamps, prices, categories, ratings, public skill tags and media links.
          </p>
        </Section>

        <Section
          id="format"
          eyebrow="Storage"
          title="What an encrypted value looks like"
          intro="Every protected field is stored as one string. It names the algorithm and the key that encrypted it, so keys can be rotated, and ends with an integrity tag."
        >
          <Card>
            <p className="font-mono text-sm text-ink">kk1.&lt;alg&gt;.&lt;kid&gt;.&lt;ciphertext&gt;.&lt;tag&gt;</p>
            <div className="mt-4 rounded-lg bg-surface-muted p-4">
              <CipherText value={EXAMPLE} full className="text-sm" />
            </div>
            <CipherLegend className="mt-3" />
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
              {[
                ['kk1', 'Format version'],
                ['ecg / rsa', 'EC-ElGamal or RSA-OAEP'],
                ['ecc-pii-1', 'Key id (needed for rotation)'],
                ['ciphertext', 'base64url; RSA blocks or ECC points'],
                ['tag', 'HMAC-SHA256, base64url'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-lg border border-line p-3">
                  <dt className="font-mono text-xs font-semibold text-ink">{t}</dt>
                  <dd className="mt-0.5 text-xs text-ink-muted">{d}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 rounded-lg border border-line bg-white p-3 font-mono text-xs leading-relaxed text-ink-muted">
              tag = HMAC-SHA256(macKey, &quot;kk1&quot; ‖ alg ‖ kid ‖ collection ‖ documentId ‖ fieldPath ‖ ciphertext)
              <span className="mt-1 block font-sans text-ink-subtle">Each part is length-prefixed, so different splits can never produce the same input.</span>
            </p>
          </Card>
        </Section>

        <Section
          id="etm"
          eyebrow="Integrity"
          title="Encrypt-then-MAC: tampering is detected"
          intro="The tag covers the ciphertext and where it lives. On every read the server checks the tag first, in constant time, and only then decrypts."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="font-display text-sm font-semibold text-ink">Saving</h3>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
                <li>The validated plain value arrives from the controller.</li>
                <li>It is encrypted with the active key for its class (ECC or RSA).</li>
                <li>The HMAC tag is computed over the ciphertext and its location.</li>
                <li><span className="font-mono text-xs">kk1.alg.kid.ciphertext.tag</span> is stored.</li>
              </ol>
            </Card>
            <Card>
              <h3 className="font-display text-sm font-semibold text-ink">Reading</h3>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
                <li>The string is parsed; the tag is recomputed from where the value actually sits.</li>
                <li>If it doesn&apos;t match: stop, don&apos;t decrypt, record an integrity alert.</li>
                <li>Only then is it decrypted with the key named by <span className="font-mono text-xs">kid</span>.</li>
              </ol>
              <p className="mt-3 text-xs text-ink-subtle">
                A tampered ciphertext never reaches the RSA or ECC decryption code, which closes off padding-oracle-style attacks.
              </p>
            </Card>
          </div>
          <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white shadow-card">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Attack</th>
                  <th scope="col" className="px-4 py-3 font-medium">Detected because</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {DETECTS.map(([a, b]) => (
                  <tr key={a}>
                    <td className="px-4 py-2.5 text-ink">{a}</td>
                    <td className="px-4 py-2.5 text-ink-muted">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          id="keys"
          eyebrow="Key management"
          title="One root key, five data keys"
          intro="A key-management module generates, stores, distributes, rotates and destroys keys. Private keys are unwrapped into server memory only, for at most 10 minutes, and are never logged or sent."
        >
          <KeyHierarchy />
          <h3 className="mt-8 font-display text-base font-semibold text-ink">Key lifecycle</h3>
          <p className="mt-1 text-sm text-ink-muted">Admins rotate keys from the admin console, after a fresh authenticator code. Every step goes into the audit log.</p>
          <div className="mt-4"><Lifecycle /></div>
          <p className="mt-3 text-xs text-ink-subtle">
            Session keys skip the decrypt-only stage: rotating one ends every session at once. Rotating the root key only
            re-wraps the few key records, with no data re-encryption.
          </p>

          <h3 className="mt-8 font-display text-base font-semibold text-ink">What a breach would expose</h3>
          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-white shadow-card">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">An attacker has</th>
                  <th scope="col" className="px-4 py-3 font-medium">Can read data?</th>
                  <th scope="col" className="px-4 py-3 font-medium">Why</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {COMPROMISE.map(([who, can, why]) => (
                  <tr key={who}>
                    <td className="px-4 py-2.5 font-medium text-ink">{who}</td>
                    <td className="px-4 py-2.5"><Badge variant={can === 'No' ? 'success' : 'danger'}>{can}</Badge></td>
                    <td className="px-4 py-2.5 text-ink-muted">{why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          id="sessions"
          eyebrow="Sessions"
          title="Server-side sessions, not tokens in the browser"
          intro="After you sign in, the server creates a session and gives your browser a random 32-byte token in a cookie that page scripts cannot read."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FeatureCard icon={<Cookie size={18} aria-hidden="true" />} title="HttpOnly · Secure · SameSite=Strict">
              JavaScript can&apos;t read the cookie (no XSS theft), it only travels over HTTPS, and other sites can&apos;t send it.
            </FeatureCard>
            <FeatureCard icon={<ShieldCheck size={18} aria-hidden="true" />} title="CSRF token">
              Every change (POST, PUT, PATCH, DELETE) must also carry an <span className="font-mono text-xs">X-CSRF-Token</span> header, an HMAC of the session kept only in memory.
            </FeatureCard>
            <FeatureCard icon={<Timer size={18} aria-hidden="true" />} title="Timeouts">
              A session ends after {fmtTimeLimits(getSessionTimeout())}.
            </FeatureCard>
            <FeatureCard icon={<Database size={18} aria-hidden="true" />} title="Only a hash is stored">
              The database keeps HMAC(sessionKey, token), so a leaked sessions table can&apos;t be replayed.
            </FeatureCard>
            <FeatureCard icon={<KeyRound size={18} aria-hidden="true" />} title="No session fixation">
              A brand-new token is issued at sign-in, and other sessions end when you change your password.
            </FeatureCard>
            <FeatureCard icon={<Server size={18} aria-hidden="true" />} title="Real sign-out">
              Logging out revokes the session on the server. You can sign out other devices or all of them; admins can force a sign-out, and suspension ends every session.
            </FeatureCard>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">
            Live chat connects with a 60-second, single-use ticket obtained through your session; the server decides who you are,
            never the browser.
          </p>
        </Section>

        <Section
          id="2fa"
          eyebrow="Authentication"
          title="Two-step verification on every sign-in"
          intro="Something you know (your password) plus something you have (your inbox or your phone). No session exists until the second step succeeds."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <FeatureCard icon={<Mail size={18} aria-hidden="true" />} title="Email code (default)">
              6 random digits, valid 5 minutes, at most 5 attempts, single use. Only an HMAC of the code is stored. Five guesses out of a
              million codes is a 0.0005% chance.
            </FeatureCard>
            <FeatureCard icon={<Smartphone size={18} aria-hidden="true" />} title="Authenticator app (TOTP, RFC 6238)">
              Codes from HMAC-SHA1 over 30-second time steps, accepted ±1 step for clock drift, and never twice. The shared secret
              is stored EC-ElGamal-encrypted. 10 single-use backup codes are stored hashed.
            </FeatureCard>
            <FeatureCard icon={<UserCog size={18} aria-hidden="true" />} title="Step-up for admins">
              Admins must use an authenticator app. Rotating keys or opening the Encryption Inspector requires a code entered in the last 10 minutes.
            </FeatureCard>
            <FeatureCard icon={<Fingerprint size={18} aria-hidden="true" />} title="Brute-force defences">
              Rate limits, a temporary lock after repeated failures, one generic “Invalid email or password” message, and the
              password hash runs even for unknown emails so timing reveals nothing.
            </FeatureCard>
          </div>
        </Section>

        <Section
          id="rbac"
          eyebrow="Authorization"
          title="Role-based access control and a tamper-evident audit log"
          intro="Every request is checked against the permissions of your role, reloaded from the database each time, so a suspension or role change applies immediately."
        >
          <div className="grid gap-4 lg:grid-cols-[3fr,2fr]">
            <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-card">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-subtle">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Permission</th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">Client</th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">Freelancer</th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {RBAC.map(([p, b, s, a]) => (
                    <tr key={p}>
                      <td className="px-4 py-2.5 text-ink">{p}</td>
                      <td className="px-3 py-2.5 text-center"><Tick on={b} /></td>
                      <td className="px-3 py-2.5 text-center"><Tick on={s} /></td>
                      <td className="px-3 py-2.5 text-center"><Tick on={a} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-4">
              <FeatureCard icon={<Users size={18} aria-hidden="true" />} title="Least privilege">
                Admins can&apos;t move money (separation of duties) and can&apos;t sign up: they are created from the server command line.
                A user acting as admin gets 403; editing someone else&apos;s post fails the ownership check.
              </FeatureCard>
              <FeatureCard icon={<ScrollText size={18} aria-hidden="true" />} title="Hash-chained audit log">
                Each entry stores HMAC(macKey, previous tag ‖ entry). Editing or deleting any entry breaks every tag after it, and the
                admin console shows the chain as broken.
              </FeatureCard>
            </div>
          </div>
        </Section>

        <Section
          id="live"
          eyebrow="Key distribution"
          title="The keys protecting the site right now"
          intro="Fetched live from the server. Public keys and fingerprints are safe to publish; private halves and HMAC keys never leave the key manager."
        >
          <PublicKeyTable />
          <p className="mt-4 rounded-lg border border-line bg-white p-3 text-xs text-ink-muted">
            <span className="font-semibold text-ink">An honest limit:</span> the server decrypts data to show it to you, so this design
            protects data at rest (a stolen database or backup), not a compromised running server.
          </p>
        </Section>

        <section className="pb-14">
          <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <GraduationCap size={24} aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="font-display font-semibold text-ink">CSE447 Cryptography &amp; Cryptanalysis · BRAC University</p>
              <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                {TEAM.map((m) => (
                  <li key={m.id}><span className="font-mono text-xs text-ink-subtle">{m.id}</span> {m.name}</li>
                ))}
              </ul>
            </div>
          </Card>
        </section>
      </div>
    </main>
  );
}
