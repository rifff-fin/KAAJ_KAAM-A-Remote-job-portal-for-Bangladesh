import React, { useState } from 'react';
import { Upload, Link as LinkIcon, FileText, Send } from 'lucide-react';
import API from '../api';
import { Alert, Button, Input, Modal, Textarea } from './ui';

function DeliveryModal({ order, onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    description: '',
    notes: '',
    link: '',
    files: []
  });
  const [loading, setLoading] = useState(false);
  const [previewFiles, setPreviewFiles] = useState([]);

  const handleFileChange = (e) => {
    const selectedFiles = Array.from(e.target.files);
    setFormData({ ...formData, files: selectedFiles });
    
    // Create preview URLs
    const previews = selectedFiles.map(file => ({
      name: file.name,
      size: (file.size / 1024).toFixed(2) + ' KB',
      type: file.type
    }));
    setPreviewFiles(previews);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const data = new FormData();
      data.append('description', formData.description);
      data.append('notes', formData.notes);
      data.append('link', formData.link);
      
      formData.files.forEach(file => {
        data.append('files', file);
      });

      await API.post(`/orders/${order._id}/deliver`, data, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      alert('Order delivered successfully! The client will be notified to review your work.');
      onSuccess();
      onClose();
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to deliver order';
      alert(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Deliver order" description={order.title} size="lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Description */}
        <Textarea
          label="Work description"
          required
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          rows={5}
          placeholder="Describe what you have completed, key deliverables, etc..."
          hint="Provide a detailed overview of your completed work"
        />

        {/* Additional Notes */}
        <Textarea
          label="Additional notes (optional)"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          rows={3}
          placeholder="Any additional information, instructions, or comments for the client..."
        />

        {/* Link to Work */}
        <Input
          label="Link to work (optional)"
          type="url"
          value={formData.link}
          onChange={(e) => setFormData({ ...formData, link: e.target.value })}
          placeholder="https://example.com/your-work"
          leftIcon={<LinkIcon size={16} />}
          hint="Share a link to your completed work (GitHub, Google Drive, etc.)"
        />

        {/* File Upload */}
        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-ink">Upload files (optional)</span>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong bg-surface-muted/60 px-4 py-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-700 shadow-card ring-1 ring-line">
              <Upload size={18} />
            </span>
            <span className="text-sm font-medium text-ink">Click to choose files</span>
            <span className="text-xs text-ink-subtle">Images, PDF, DOC, ZIP or RAR</span>
            <input
              type="file"
              multiple
              onChange={handleFileChange}
              className="sr-only"
              accept="image/*,.pdf,.doc,.docx,.zip,.rar"
            />
          </label>
          <p className="text-xs text-ink-subtle">Upload relevant files, documents, or images</p>

          {/* File Previews */}
          {previewFiles.length > 0 && (
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {previewFiles.map((file, index) => (
                <li key={index} className="flex items-center gap-3 px-3 py-2">
                  <FileText className="h-4 w-4 shrink-0 text-ink-subtle" />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{file.name}</span>
                  <span className="text-xs text-ink-subtle tabular-nums">{file.size}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Info Box */}
        <Alert variant="info" title="What happens next">
          After delivery, the client will be asked to review your work and can optionally leave a tip.
          Your payment (90% of order amount) will be released after successful review.
        </Alert>

        {/* Buttons */}
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={loading || !formData.description}
            loading={loading}
            leftIcon={<Send className="h-4 w-4" />}
          >
            {loading ? 'Delivering...' : 'Deliver Order'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default DeliveryModal;
