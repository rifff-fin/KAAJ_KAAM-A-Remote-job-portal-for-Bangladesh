import React from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Button, Modal, cn } from './ui';

export default function ConfirmationModal({ title, message, onConfirm, onCancel, isDangerous = false }) {
  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={isDangerous ? 'danger' : 'primary'} onClick={onConfirm}>
            Confirm
          </Button>
        </>
      }
    >
      <div className="flex gap-4">
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-1 ring-inset',
            isDangerous ? 'bg-accent-50 text-accent-600 ring-accent-100' : 'bg-brand-50 text-brand-700 ring-brand-100'
          )}
        >
          {isDangerous ? <AlertTriangle className="h-5 w-5" /> : <HelpCircle className="h-5 w-5" />}
        </span>
        <p className="min-w-0 pt-2.5 text-sm leading-relaxed text-ink-muted">{message}</p>
      </div>
    </Modal>
  );
}
