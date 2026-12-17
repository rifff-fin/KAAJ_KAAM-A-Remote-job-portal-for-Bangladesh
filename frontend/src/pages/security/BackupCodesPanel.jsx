// Shows freshly issued backup codes once, with copy and download, and an
// "I saved them" confirmation the parent requires before closing.
import { Download } from 'lucide-react';
import { Alert, Button } from '../../components/ui';
import CopyButton from '../common/CopyButton';

const downloadText = (codes) => {
  const body = [
    'KAAJ KAAM: two-step verification backup codes',
    `Generated ${new Date().toISOString()}`,
    '',
    'Each code can be used once, instead of an authenticator code.',
    'Keep them somewhere safe and private.',
    '',
    ...codes.map((c, i) => `${String(i + 1).padStart(2, ' ')}. ${c}`),
    '',
  ].join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kaajkaam-backup-codes.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

export default function BackupCodesPanel({ codes, confirmed, onConfirmChange }) {
  return (
    <div className="space-y-4">
      <Alert variant="warning" title="Save these codes now">
        They won&apos;t be shown again. Each code works once if you lose access to your authenticator app.
      </Alert>

      <ol className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-muted p-4 sm:grid-cols-2" aria-label="Backup codes">
        {codes.map((c, i) => (
          <li key={c} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 font-mono text-sm tracking-wider text-ink shadow-card">
            <span className="w-5 text-right text-xs text-ink-subtle">{i + 1}.</span>
            {c}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <span className="inline-flex">
          <CopyButton value={codes.join('\n')} label="Copy all codes" className="h-8 rounded-lg border border-line-strong bg-white px-3 text-sm font-medium text-ink">
            Copy all
          </CopyButton>
        </span>
        <Button size="sm" variant="outline" onClick={() => downloadText(codes)} leftIcon={<Download size={14} aria-hidden="true" />}>
          Download .txt
        </Button>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line p-3 text-sm text-ink hover:bg-surface-muted">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => onConfirmChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
        />
        I saved these backup codes somewhere safe.
      </label>
    </div>
  );
}
