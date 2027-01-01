import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Alert, Badge, Button, Modal, Textarea } from './ui';

export default function CancelOrderModal({ order, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm(order._id, reason);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Cancel order"
      description="The seller will be notified about the cancellation."
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Alert variant="error" title="This cannot be undone">
          Canceling this order cannot be undone. The seller will be notified about the cancellation.
        </Alert>

        {/* Order Details */}
        <dl className="divide-y divide-line rounded-xl border border-line bg-surface-muted/60 text-sm">
          <div className="flex items-start justify-between gap-4 px-4 py-2.5">
            <dt className="text-ink-muted">Order ID</dt>
            <dd className="font-mono font-semibold text-ink">{order._id?.slice(-8) || 'N/A'}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-2.5">
            <dt className="text-ink-muted">Status</dt>
            <dd><Badge variant="neutral" className="capitalize">{order.status}</Badge></dd>
          </div>
          {order.gigTitle && (
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-ink-muted">Gig</dt>
              <dd className="text-right font-semibold text-ink">{order.gigTitle}</dd>
            </div>
          )}
        </dl>

        {/* Reason Input */}
        <Textarea
          label="Reason for cancellation (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Please let us know why you're canceling this order..."
          rows={4}
          hint={`${reason.length} characters`}
        />

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Keep Order
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={submitting}
            leftIcon={<AlertTriangle className="h-4 w-4" />}
          >
            {submitting ? 'Canceling...' : 'Cancel Order'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
