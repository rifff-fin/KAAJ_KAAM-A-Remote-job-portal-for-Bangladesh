import React, { useState } from 'react';
import { Send, Wallet, CalendarDays, Lock } from 'lucide-react';
import API from '../api';
import Toast from './Toast';
import { Badge, Button, Input, Modal, Textarea } from './ui';

export default function ApplyJobModal({ job, onClose, onSuccess }) {
  const [proposal, setProposal] = useState('');
  const [proposedBudget, setProposedBudget] = useState(job?.budget || '');
  const [deliveryDays, setDeliveryDays] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!proposal.trim()) {
      setToast({ message: 'Please write a proposal', type: 'error' });
      return;
    }

    if (!proposedBudget || proposedBudget <= 0) {
      setToast({ message: 'Please enter a valid budget', type: 'error' });
      return;
    }

    if (!deliveryDays || deliveryDays <= 0) {
      setToast({ message: 'Please enter valid delivery days', type: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      await API.post(`/jobs/${job._id}/interest`, {
        message: proposal,
        proposedBudget: parseFloat(proposedBudget),
        deliveryDays: parseInt(deliveryDays)
      });
      
      setToast({ message: 'Application submitted successfully!', type: 'success' });
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 2000);
    } catch (err) {
      console.error('Error submitting application:', err);
      setToast({ message: err.response?.data?.message || 'Failed to submit application', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <Modal open onClose={onClose} title="Apply for job" size="lg">
        {/* Job Details */}
        <div className="-mx-5 -mt-5 mb-5 border-b border-line bg-surface-muted px-5 py-4 sm:-mx-6 sm:px-6">
          <h3 className="font-display text-lg font-semibold text-ink">{job?.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted line-clamp-3">{job?.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge variant="brand" size="md" icon={<Wallet size={12} />}>Budget: ৳{job?.budget}</Badge>
            <Badge variant="neutral" size="md" icon={<CalendarDays size={12} />}>Deadline: {new Date(job?.deadline).toLocaleDateString()}</Badge>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Proposal */}
          <Textarea
            label="Cover letter / proposal"
            required
            value={proposal}
            onChange={(e) => setProposal(e.target.value)}
            placeholder="Explain why you're the best fit for this job..."
            rows={6}
            className="resize-none"
            hint={`${proposal.length} characters`}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Proposed Budget */}
            <Input
              label="Your proposed budget (৳)"
              required
              type="number"
              value={proposedBudget}
              onChange={(e) => setProposedBudget(e.target.value)}
              placeholder="Enter your budget"
              min="1"
              step="0.01"
              hint={`Client's budget: ৳${job?.budget}`}
            />

            {/* Delivery Days */}
            <Input
              label="Delivery time (days)"
              required
              type="number"
              value={deliveryDays}
              onChange={(e) => setDeliveryDays(e.target.value)}
              placeholder="Number of days to complete"
              min="1"
            />
          </div>

          <p className="flex items-center gap-2 text-xs text-ink-muted">
            <Lock size={13} className="shrink-0 text-brand-600" />
            Your proposal is encrypted before it is stored.
          </p>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} leftIcon={<Send size={16} />}>
              {submitting ? 'Submitting...' : 'Submit Application'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
