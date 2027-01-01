// Encryption Inspector: a document exactly as MongoDB stores it, next to what
// the server decrypts, with the HMAC check of every field. The main demo screen.
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight, Binary, Database, Eye, EyeOff, FileSearch, Hash, Lock, ShieldAlert, ShieldCheck, Unlock,
} from 'lucide-react';
import API from '../../api';
import { Alert, Badge, Button, Card, EmptyState, Input, LoadingState, Select, cn } from '../../components/ui';
import CopyButton from '../common/CopyButton';
import { CipherLegend, CipherText } from '../common/KeyBits';
import { adminError, useStepUp } from './stepUp';

export const INSPECTABLE = ['users', 'jobs', 'gigs', 'feeds', 'messages', 'conversations', 'orders', 'proposals', 'reviews', 'meetings', 'notifications'];
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const ALG_BADGE = {
  ecg: { label: 'EC-ElGamal · secp256k1', className: 'bg-violet-50 text-violet-800 ring-violet-200', unit: 'point' },
  rsa: { label: 'RSA-2048 · OAEP', className: 'bg-sky-50 text-sky-800 ring-sky-200', unit: 'block' },
};

function IntegrityBadge({ integrity }) {
  if (integrity === 'ok') return <Badge variant="success" icon={<ShieldCheck size={12} aria-hidden="true" />}>HMAC verified</Badge>;
  if (integrity === 'failed') return <Badge variant="danger" icon={<ShieldAlert size={12} aria-hidden="true" />}>Tampered · not decrypted</Badge>;
  return <Badge variant="neutral">Not encrypted</Badge>;
}

const showValue = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function FieldRow({ field, full }) {
  const [expanded, setExpanded] = useState(false);
  const alg = ALG_BADGE[field.alg];
  const failed = field.integrity === 'failed';
  const stored = showValue(field.stored);
  const long = stored.length > 110;
  const showFull = full || expanded;

  return (
    <li className={cn('overflow-hidden rounded-xl border bg-white shadow-card', failed ? 'border-accent-300 ring-1 ring-accent-200' : 'border-line')}>
      <div className={cn('flex flex-wrap items-center gap-2 border-b px-4 py-2.5', failed ? 'border-accent-200 bg-accent-50' : 'border-line bg-surface-muted')}>
        <code className="font-mono text-sm font-semibold text-ink">{field.path}</code>
        {alg && <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', alg.className)}>{field.algorithm || alg.label}</span>}
        {field.kid && <Badge variant="neutral" icon={<Hash size={11} aria-hidden="true" />}>{field.kid}</Badge>}
        {field.ciphertextBytes ? (
          <span className="text-xs text-ink-subtle">
            {field.ciphertextBytes} B ciphertext{field.blocks ? ` · ${field.blocks} ${alg?.unit || 'block'}${field.blocks === 1 ? '' : 's'}` : ''}
          </span>
        ) : null}
        <span className="ml-auto"><IntegrityBadge integrity={field.integrity} /></span>
      </div>

      <div className="grid md:grid-cols-[1fr,auto,1fr]">
        <div className="min-w-0 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <Lock size={12} aria-hidden="true" /> Stored in MongoDB
          </p>
          <div className="flex items-start gap-2 rounded-lg bg-surface-muted p-3">
            <div className="min-w-0 flex-1">
              {field.encrypted
                ? <CipherText value={stored} full={showFull} />
                : <code className="break-all font-mono text-xs text-ink">{showFull || !long ? stored : `${stored.slice(0, 110)}…`}</code>}
            </div>
            <CopyButton value={stored} label="Copy stored value" />
          </div>
          {long && !full && (
            <button type="button" onClick={() => setExpanded((e) => !e)} className="mt-1.5 text-xs font-medium text-brand-700 hover:text-brand-800">
              {expanded ? 'Show less' : `Show all ${stored.length.toLocaleString('en-US')} characters`}
            </button>
          )}
        </div>

        <div className="hidden items-center justify-center px-1 text-ink-subtle md:flex" aria-hidden="true">
          <ArrowRight size={18} />
        </div>

        <div className="min-w-0 border-t border-line p-4 md:border-l md:border-t-0">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <Unlock size={12} aria-hidden="true" /> {field.encrypted ? 'Decrypted by the server' : 'Value'}
          </p>
          {failed ? (
            <div className="rounded-lg border border-accent-200 bg-accent-50 p-3 text-sm text-accent-900">
              <p className="flex items-center gap-1.5 font-semibold"><ShieldAlert size={14} aria-hidden="true" /> Integrity check failed</p>
              <p className="mt-1 text-accent-800">{field.reason || 'HMAC tag does not match'}. The value was not decrypted.</p>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words rounded-lg border border-emerald-100 bg-emerald-50/50 p-3 text-sm text-ink">
              {field.plaintext === null || field.plaintext === undefined || field.plaintext === ''
                ? <span className="italic text-ink-subtle">(empty)</span>
                : showValue(field.plaintext)}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

function Summary({ result }) {
  const fields = result.fields || [];
  const enc = fields.filter((f) => f.encrypted);
  const ok = enc.filter((f) => f.integrity === 'ok').length;
  const failed = enc.filter((f) => f.integrity === 'failed').length;
  const ecc = enc.filter((f) => f.alg === 'ecg').length;
  const rsa = enc.filter((f) => f.alg === 'rsa').length;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[
        { label: 'Encrypted fields', value: enc.length, icon: <Lock size={16} aria-hidden="true" />, tone: 'bg-brand-50 text-brand-700' },
        { label: 'EC-ElGamal / RSA', value: `${ecc} / ${rsa}`, icon: <Binary size={16} aria-hidden="true" />, tone: 'bg-violet-50 text-violet-700' },
        { label: 'HMAC verified', value: ok, icon: <ShieldCheck size={16} aria-hidden="true" />, tone: 'bg-emerald-50 text-emerald-700' },
        { label: 'Tampered', value: failed, icon: <ShieldAlert size={16} aria-hidden="true" />, tone: failed ? 'bg-accent-50 text-accent-700' : 'bg-surface-sunken text-ink-subtle' },
      ].map((s) => (
        <div key={s.label} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 shadow-card">
          <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', s.tone)}>{s.icon}</span>
          <span>
            <span className="block text-xs text-ink-muted">{s.label}</span>
            <span className="block font-display text-lg font-bold tabular-nums text-ink">{s.value}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export default function InspectorTab({ initialCollection, initialId, onInspect }) {
  const { run } = useStepUp();
  const [collection, setCollection] = useState(INSPECTABLE.includes(initialCollection) ? initialCollection : 'users');
  const [id, setId] = useState(initialId || '');
  const [idError, setIdError] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [full, setFull] = useState(false);
  const [onlyEncrypted, setOnlyEncrypted] = useState(false);

  const inspect = useCallback(async (col, docId) => {
    setLoading(true); setError(null);
    try {
      const { data } = await run(() => API.get(`/admin/inspector/${encodeURIComponent(col)}/${encodeURIComponent(docId)}`));
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(adminError(err, "Couldn't inspect this document."));
    } finally {
      setLoading(false);
    }
  }, [run]);

  // Deep links (?tab=inspector&collection=…&id=…) from the other tabs.
  useEffect(() => {
    if (initialCollection && INSPECTABLE.includes(initialCollection)) setCollection(initialCollection);
    if (initialId) {
      setId(initialId);
      if (OBJECT_ID.test(initialId) && INSPECTABLE.includes(initialCollection)) inspect(initialCollection, initialId);
    }
  }, [initialCollection, initialId, inspect]);

  const submit = (e) => {
    e.preventDefault();
    const docId = id.trim();
    if (!OBJECT_ID.test(docId)) { setIdError('A document id is 24 hexadecimal characters.'); return; }
    setIdError(null);
    if (onInspect) onInspect(collection, docId); // updates the URL, which triggers the load above
    else inspect(collection, docId);
    if (collection === initialCollection && docId === initialId) inspect(collection, docId); // same URL: reload
  };

  const fields = (result?.fields || []).filter((f) => !onlyEncrypted || f.encrypted);
  const indexes = result?.indexes || {};

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <div className="flex-1">
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
              <FileSearch size={18} className="text-brand-600" aria-hidden="true" /> Encryption Inspector
            </h3>
            <p className="mt-1 max-w-2xl text-sm text-ink-muted">
              Reads the raw document straight from MongoDB (no automatic decryption), then verifies each field&apos;s HMAC tag
              and decrypts it only if the tag matches. Opening a document is recorded in the audit log.
            </p>
          </div>
        </div>
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[200px,1fr,auto] sm:items-start" noValidate>
          <Select
            aria-label="Collection"
            value={collection}
            onChange={(e) => setCollection(e.target.value)}
            options={INSPECTABLE.map((c) => ({ value: c, label: c }))}
            className="font-mono"
          />
          <Input
            aria-label="Document id"
            placeholder="Document _id, e.g. 676193e5c1a2b3c4d5e6f701"
            leftIcon={<Database size={16} aria-hidden="true" />}
            value={id}
            onChange={(e) => { setId(e.target.value); if (idError) setIdError(null); }}
            error={idError}
            className="font-mono"
            spellCheck={false}
            autoComplete="off"
          />
          <Button type="submit" loading={loading} leftIcon={<FileSearch size={16} aria-hidden="true" />}>Inspect</Button>
        </form>
        <p className="mt-2 text-xs text-ink-subtle">Tip: use Inspect on the Users, Reports or Integrity tabs to open a document directly.</p>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}
      {loading && !result && <LoadingState label="Reading the stored document and verifying tags…" />}

      {!result && !loading && !error && (
        <EmptyState
          icon={<FileSearch size={24} aria-hidden="true" />}
          title="Choose a document to inspect"
          description="Pick a collection and paste a document id to compare the stored ciphertext with the decrypted value."
        />
      )}

      {result && (
        <div className={cn('space-y-4', loading && 'opacity-60')}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand" icon={<Database size={12} aria-hidden="true" />}>{result.collection}</Badge>
            <code className="font-mono text-sm text-ink">{result.id}</code>
            <CopyButton value={result.id} label="Copy document id" />
          </div>

          <Summary result={result} />

          <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
            <CipherLegend />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setOnlyEncrypted((v) => !v)} aria-pressed={onlyEncrypted}>
                {onlyEncrypted ? 'Show all fields' : 'Encrypted only'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setFull((v) => !v)} aria-pressed={full}
                leftIcon={full ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}>
                {full ? 'Shorten ciphertext' : 'Full ciphertext'}
              </Button>
            </div>
          </div>

          {fields.length === 0 ? (
            <EmptyState icon={<Lock size={24} aria-hidden="true" />} title="No protected fields in this document" />
          ) : (
            <ul className="space-y-3">
              {fields.map((f) => <FieldRow key={f.path} field={f} full={full} />)}
            </ul>
          )}

          {(indexes.emailIndex || indexes.searchTokens) && (
            <Card padding="sm">
              <h4 className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
                <Hash size={16} className="text-emerald-700" aria-hidden="true" /> Blind indexes (HMAC-SHA256)
              </h4>
              <p className="mt-1 text-xs text-ink-muted">
                Keyed fingerprints stored next to the ciphertext so login and search work without decrypting. They reveal only equality.
              </p>
              <dl className="mt-3 space-y-2 text-sm">
                {indexes.emailIndex && (
                  <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                    <dt className="w-32 shrink-0 font-mono text-xs text-ink-subtle">emailIndex</dt>
                    <dd className="break-all font-mono text-xs text-ink">{indexes.emailIndex}</dd>
                  </div>
                )}
                {indexes.searchTokens && (
                  <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                    <dt className="w-32 shrink-0 font-mono text-xs text-ink-subtle">searchTokens</dt>
                    <dd className="text-xs text-ink">
                      {indexes.searchTokens.count} token{indexes.searchTokens.count === 1 ? '' : 's'}
                      {indexes.searchTokens.sample?.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {indexes.searchTokens.sample.map((t) => <code key={t} className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono">{t}</code>)}
                          {indexes.searchTokens.count > indexes.searchTokens.sample.length && <span className="text-ink-subtle">…</span>}
                        </span>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </Card>
          )}

          <Alert variant="info" title="Try the tamper demo">
            Change one character of a stored value in MongoDB Compass, or copy another user&apos;s ciphertext into this document,
            then inspect again: the HMAC check fails, the value is not decrypted, and an integrity alert is logged.
          </Alert>
        </div>
      )}
    </div>
  );
}
