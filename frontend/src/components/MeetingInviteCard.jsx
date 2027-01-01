// frontend/src/components/MeetingInviteCard.jsx
import React, { useState, useEffect } from 'react';
import { Calendar, Clock, Video, Phone, Check, X, RefreshCw, User, FileText, AlarmClock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import API from '../api';
import { Badge, Button, Input } from './ui';

export default function MeetingInviteCard({ meeting, currentUserId, onUpdate }) {
  const [responding, setResponding] = useState(false);
  const [showProposeTime, setShowProposeTime] = useState(false);
  const [proposedDate, setProposedDate] = useState('');
  const [proposedTime, setProposedTime] = useState('');
  const [reason, setReason] = useState('');

  const isCreator = meeting.createdBy?._id === currentUserId;
  const userResponse = meeting.responses?.find(r => r.userId === currentUserId);
  const hasResponded = !!userResponse;

  // Format date and time
  const meetingDate = new Date(meeting.scheduledDate);
  const formattedDate = meetingDate.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const formattedTime = meetingDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });

  // Check if meeting can be started
  const canStart = () => {
    const now = new Date();
    const tenMinsBefore = new Date(meetingDate.getTime() - 10 * 60 * 1000);
    const oneHourAfter = new Date(meetingDate.getTime() + 60 * 60 * 1000);
    return now >= tenMinsBefore && now <= oneHourAfter && meeting.status === 'accepted';
  };

  // Countdown timer
  const [timeUntil, setTimeUntil] = useState('');
  
  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const diff = meetingDate - now;
      
      if (diff < 0) {
        setTimeUntil('Meeting time passed');
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

      if (days > 0) {
        setTimeUntil(`in ${days} day${days > 1 ? 's' : ''}`);
      } else if (hours > 0) {
        setTimeUntil(`in ${hours} hour${hours > 1 ? 's' : ''}`);
      } else if (minutes > 0) {
        setTimeUntil(`in ${minutes} minute${minutes > 1 ? 's' : ''}`);
      } else {
        setTimeUntil('starting soon');
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000); // Update every minute

    return () => clearInterval(interval);
  }, [meetingDate]);

  const handleResponse = async (status) => {
    setResponding(true);
    try {
      const endpoint = status === 'accepted' 
        ? `/meetings/${meeting._id}/accept`
        : `/meetings/${meeting._id}/decline`;

      const response = await API.put(endpoint, status === 'declined' ? { reason } : {});
      
      if (onUpdate) {
        onUpdate(response.data);
      }
    } catch (err) {
      console.error('Error responding to meeting:', err);
      alert('Failed to respond to meeting');
    } finally {
      setResponding(false);
    }
  };

  const handleProposeNewTime = async () => {
    if (!proposedDate || !proposedTime) {
      alert('Please select a date and time');
      return;
    }

    setResponding(true);
    try {
      const proposedDateTime = new Date(`${proposedDate}T${proposedTime}`);
      
      const response = await API.put(`/meetings/${meeting._id}/propose-time`, {
        proposedTime: proposedDateTime.toISOString(),
        reason: reason || 'Proposed new time'
      });

      if (onUpdate) {
        onUpdate(response.data);
      }
      setShowProposeTime(false);
    } catch (err) {
      console.error('Error proposing new time:', err);
      alert('Failed to propose new time');
    } finally {
      setResponding(false);
    }
  };

  const getStatusBadge = () => {
    switch (meeting.status) {
      case 'pending':
        return <Badge variant="warning" dot>Pending</Badge>;
      case 'accepted':
        return <Badge variant="success" dot>Accepted</Badge>;
      case 'declined':
        return <Badge variant="danger" dot>Declined</Badge>;
      case 'completed':
        return <Badge variant="info" dot>Completed</Badge>;
      case 'cancelled':
        return <Badge variant="neutral" dot>Cancelled</Badge>;
      default:
        return null;
    }
  };

  return (
    <div className="my-3 rounded-xl border border-line bg-white p-4 shadow-card">
      {/* Header */}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
            <Calendar size={19} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-display font-semibold text-ink">{meeting.title}</h3>
            <p className="text-xs text-ink-subtle">
              by {meeting.createdBy?.name || 'Unknown'}
            </p>
          </div>
        </div>
        {getStatusBadge()}
      </div>

      {/* Meeting Details */}
      <div className="mb-4 grid gap-2 rounded-lg bg-surface-muted/70 p-3 text-sm text-ink-muted sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="shrink-0 text-brand-600" />
          <span>{formattedDate}</span>
        </div>
        <div className="flex items-center gap-2">
          <Clock size={15} className="shrink-0 text-brand-600" />
          <span>{formattedTime} • {meeting.duration} minutes</span>
        </div>
        <div className="flex items-center gap-2">
          {meeting.meetingType === 'video' ? (
            <Video size={15} className="shrink-0 text-brand-600" />
          ) : (
            <Phone size={15} className="shrink-0 text-brand-600" />
          )}
          <span>{meeting.meetingType === 'video' ? 'Video Call' : 'Audio Call'}</span>
        </div>
        {meeting.agenda && (
          <div className="flex items-start gap-2 sm:col-span-2">
            <FileText size={15} className="mt-0.5 shrink-0 text-brand-600" />
            <span className="flex-1 text-ink">{meeting.agenda}</span>
          </div>
        )}
      </div>

      {/* Countdown */}
      {meeting.status === 'accepted' && meetingDate > new Date() && (
        <div className="mb-4 flex items-center justify-center gap-2 rounded-lg border border-brand-100 bg-brand-50 p-2.5 text-sm font-medium text-brand-800">
          <AlarmClock size={15} /> Starts {timeUntil}
        </div>
      )}

      {/* Responses Summary */}
      {meeting.responses && meeting.responses.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-xs font-medium text-ink-subtle">Responses</p>
          <div className="flex flex-wrap gap-2">
            {meeting.responses.map((response, idx) => {
              const participant = meeting.participants?.find(p => p._id === response.userId);
              return (
                <div key={idx} className="flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs text-ink">
                  <User size={12} className="text-ink-subtle" />
                  <span>{participant?.name || 'Unknown'}</span>
                  {response.status === 'accepted' && <Check size={12} className="text-emerald-600" />}
                  {response.status === 'declined' && <X size={12} className="text-accent-600" />}
                  {response.status === 'tentative' && <RefreshCw size={12} className="text-amber-600" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      {!hasResponded && !isCreator && meeting.status === 'pending' && (
        <div className="space-y-2">
          {!showProposeTime ? (
            <>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => handleResponse('accepted')}
                  disabled={responding}
                  leftIcon={<Check size={16} />}
                >
                  Accept
                </Button>
                <Button
                  className="flex-1"
                  variant="danger-outline"
                  onClick={() => handleResponse('declined')}
                  disabled={responding}
                  leftIcon={<X size={16} />}
                >
                  Decline
                </Button>
              </div>
              <Button
                fullWidth
                variant="ghost"
                onClick={() => setShowProposeTime(true)}
                disabled={responding}
                leftIcon={<RefreshCw size={16} />}
              >
                Propose New Time
              </Button>
            </>
          ) : (
            <div className="space-y-3 rounded-lg border border-line bg-surface-muted/60 p-3">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  aria-label="Proposed date"
                  value={proposedDate}
                  onChange={(e) => setProposedDate(e.target.value)}
                />
                <Input
                  type="time"
                  aria-label="Proposed time"
                  value={proposedTime}
                  onChange={(e) => setProposedTime(e.target.value)}
                />
              </div>
              <Input
                type="text"
                aria-label="Reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (optional)"
              />
              <div className="flex gap-2">
                <Button className="flex-1" variant="outline" size="sm" onClick={() => setShowProposeTime(false)}>
                  Cancel
                </Button>
                <Button className="flex-1" size="sm" onClick={handleProposeNewTime} disabled={responding}>
                  Propose
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Start Meeting Button */}
      {canStart() && hasResponded && userResponse?.status === 'accepted' && (
        <Button fullWidth size="lg" leftIcon={<Video size={18} />}>
          Start Meeting
        </Button>
      )}

      {/* Already Responded */}
      {hasResponded && (
        <p className="mt-3 rounded-lg bg-surface-muted p-2.5 text-center text-sm text-ink-muted">
          You {userResponse.status} this meeting
        </p>
      )}
    </div>
  );
}
