// frontend/src/components/DeliveryRejectModal.jsx
import React, { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import API from '../api';
import { Alert, Button, Input, Modal, Textarea } from './ui';

export default function DeliveryRejectModal({ order, onClose, onSuccess }) {
  const [reason, setReason] = useState('');
  const [redeliveryDays, setRedeliveryDays] = useState(3);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!reason.trim()) {
      setError('Please provide a reason for rejection');
      return;
    }

    if (redeliveryDays < 1 || redeliveryDays > 30) {
      setError('Redelivery days must be between 1 and 30');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      await API.post(`/orders/${order._id}/delivery/reject`, {
        reason: reason.trim(),
        redeliveryDays: parseInt(redeliveryDays)
      });
      
      alert(`Delivery rejected. Seller has ${redeliveryDays} days to redeliver.`);
      onSuccess();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to reject delivery');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Reject delivery"
      description={`Order #${order._id.slice(-6)}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Error Message */}
        {error && (
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        )}

        {/* Warning */}
        <Alert variant="warning">
          Rejecting this delivery will send it back to the seller for revision.
          Please provide a clear reason so they can improve their work.
        </Alert>

        {/* Reason */}
        <Textarea
          label="Reason for rejection"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={5}
          placeholder="Please explain what needs to be improved or changed..."
          hint={`${reason.length} characters`}
        />

        {/* Redelivery Days */}
        <Input
          label="Redelivery deadline (days)"
          required
          type="number"
          min="1"
          max="30"
          value={redeliveryDays}
          onChange={(e) => setRedeliveryDays(e.target.value)}
          leftIcon={<CalendarClock size={16} />}
          hint={`Seller will have ${redeliveryDays} days to make revisions and redeliver`}
        />

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={submitting || !reason.trim()}
            loading={submitting}
          >
            {submitting ? 'Rejecting...' : 'Reject Delivery'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
