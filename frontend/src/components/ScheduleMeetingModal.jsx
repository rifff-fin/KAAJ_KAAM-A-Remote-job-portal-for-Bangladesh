// frontend/src/components/ScheduleMeetingModal.jsx
import React, { useState } from 'react';
import { Calendar, Clock, Video, Phone, Send } from 'lucide-react';
import API from '../api';
import { Alert, Button, Input, Modal, Select, Textarea, cn } from './ui';

export default function ScheduleMeetingModal({ conversationId, orderId, onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    title: '',
    agenda: '',
    scheduledDate: '',
    scheduledTime: '',
    duration: 30,
    meetingType: 'video'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Combine date and time
      const scheduledDateTime = new Date(`${formData.scheduledDate}T${formData.scheduledTime}`);
      
      // Validate future date
      if (scheduledDateTime <= new Date()) {
        setError('Meeting must be scheduled in the future');
        setLoading(false);
        return;
      }

      const response = await API.post(`/meetings/conversations/${conversationId}/meetings`, {
        title: formData.title,
        agenda: formData.agenda,
        scheduledDate: scheduledDateTime.toISOString(),
        duration: parseInt(formData.duration),
        meetingType: formData.meetingType,
        ...(orderId && { orderId })
      });

      if (onSuccess) {
        onSuccess(response.data);
      }
      onClose();
    } catch (err) {
      console.error('Error scheduling meeting:', err);
      setError(err.response?.data?.message || 'Failed to schedule meeting');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  // Get minimum date/time (current date + 1 hour)
  const getMinDateTime = () => {
    const now = new Date();
    now.setHours(now.getHours() + 1);
    return {
      date: now.toISOString().split('T')[0],
      time: now.toTimeString().slice(0, 5)
    };
  };

  const minDateTime = getMinDateTime();

  return (
    <Modal
      open
      onClose={onClose}
      title="Schedule meeting"
      description="Both participants get an invite they can accept or reschedule."
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <Alert variant="error">{error}</Alert>}

        {/* Title */}
        <Input
          label="Meeting title"
          required
          type="text"
          name="title"
          value={formData.title}
          onChange={handleChange}
          placeholder="e.g., Project Kick-off Meeting"
        />

        {/* Date and Time */}
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Date"
            required
            type="date"
            name="scheduledDate"
            value={formData.scheduledDate}
            onChange={handleChange}
            min={minDateTime.date}
            leftIcon={<Calendar size={16} />}
          />
          <Input
            label="Time"
            required
            type="time"
            name="scheduledTime"
            value={formData.scheduledTime}
            onChange={handleChange}
            leftIcon={<Clock size={16} />}
          />
        </div>

        {/* Duration */}
        <Select
          label="Duration"
          required
          name="duration"
          value={formData.duration}
          onChange={handleChange}
        >
          <option value={15}>15 minutes</option>
          <option value={30}>30 minutes</option>
          <option value={45}>45 minutes</option>
          <option value={60}>1 hour</option>
          <option value={90}>1.5 hours</option>
          <option value={120}>2 hours</option>
        </Select>

        {/* Meeting Type */}
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-ink">
            Meeting type<span className="ml-0.5 text-accent-600">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {[
              { key: 'audio', label: 'Audio Call', Icon: Phone },
              { key: 'video', label: 'Video Call', Icon: Video },
            ].map(({ key, label, Icon }) => {
              const selected = formData.meetingType === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFormData({ ...formData, meetingType: key })}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    selected
                      ? 'border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-500'
                      : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink'
                  )}
                >
                  <Icon size={18} />
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Agenda */}
        <Textarea
          label="Agenda (optional)"
          name="agenda"
          value={formData.agenda}
          onChange={handleChange}
          placeholder="What would you like to discuss?"
          rows={3}
          className="resize-none"
        />

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading} loading={loading} leftIcon={<Send size={16} />}>
            {loading ? 'Scheduling...' : 'Send Invite'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
