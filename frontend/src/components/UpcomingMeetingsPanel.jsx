// frontend/src/components/UpcomingMeetingsPanel.jsx
import React, { useState, useEffect } from 'react';
import { CalendarDays, Clock, Video, Phone, ChevronRight, X, Timer } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { getUser } from '../utils/auth';
import { Avatar, Badge, Button, EmptyState, LoadingState } from './ui';

export default function UpcomingMeetingsPanel({ show, onClose }) {
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    if (show) {
      fetchUpcomingMeetings();
    }
  }, [show]);

  const fetchUpcomingMeetings = async () => {
    try {
      setLoading(true);
      const response = await API.get('/meetings/upcoming');
      setMeetings(response.data.meetings || response.data);
    } catch (err) {
      console.error('Error fetching upcoming meetings:', err);
    } finally {
      setLoading(false);
    }
  };

  const canStartMeeting = (meeting) => {
    const now = new Date();
    const meetingDate = new Date(meeting.scheduledDate);
    const tenMinsBefore = new Date(meetingDate.getTime() - 10 * 60 * 1000);
    const oneHourAfter = new Date(meetingDate.getTime() + 60 * 60 * 1000);
    return now >= tenMinsBefore && now <= oneHourAfter && meeting.status === 'accepted';
  };

  const handleMeetingClick = (meeting) => {
    // Navigate to the conversation
    navigate(`/chat/${meeting.conversationId._id}`);
    onClose();
  };

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label="Upcoming meetings">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] motion-safe:animate-fade-in" onClick={onClose} aria-hidden="true" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface-muted shadow-overlay motion-safe:animate-slide-in-panel">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
              <CalendarDays size={20} />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">Upcoming meetings</h2>
              <p className="text-sm text-ink-muted">{meetings.length} scheduled</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
          >
            <X size={20} />
          </button>
        </div>

        {/* Meetings List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 scrollbar-thin">
          {loading ? (
            <LoadingState label="Loading meetings…" />
          ) : meetings.length === 0 ? (
            <EmptyState
              className="py-20"
              icon={<CalendarDays size={26} />}
              title="No upcoming meetings"
              description="Schedule a meeting from any chat conversation and it will show up here."
            />
          ) : (
            meetings.map((meeting) => {
              const meetingDate = new Date(meeting.scheduledDate);
              const otherParticipant = meeting.participants?.find(
                p => p._id !== getUser()?.id
              );
              const startable = canStartMeeting(meeting);

              return (
                <div
                  key={meeting._id}
                  onClick={() => handleMeetingClick(meeting)}
                  className="cursor-pointer rounded-xl border border-line bg-white p-4 shadow-card transition-all hover:border-brand-200 hover:shadow-raised"
                >
                  {/* Meeting Title & Status */}
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 font-semibold leading-snug text-ink">
                      {meeting.title}
                    </h3>
                    {meeting.status === 'accepted' && (
                      <Badge variant="success" dot>Confirmed</Badge>
                    )}
                    {meeting.status === 'pending' && (
                      <Badge variant="warning" dot>Pending</Badge>
                    )}
                  </div>

                  {/* Participant */}
                  <div className="mb-3 flex items-center gap-2">
                    <Avatar
                      src={otherParticipant?.profile?.avatar || `https://ui-avatars.com/api/?name=${otherParticipant?.name}&background=006A4E&color=fff`}
                      name={otherParticipant?.name}
                      size="sm"
                    />
                    <span className="text-sm font-medium text-ink">
                      {otherParticipant?.name || 'Unknown'}
                    </span>
                  </div>

                  {/* Date & Time */}
                  <div className="mb-3 grid grid-cols-1 gap-1.5 text-sm text-ink-muted sm:grid-cols-2">
                    <div className="flex items-center gap-2">
                      <CalendarDays size={14} className="text-brand-600" />
                      <span>
                        {meetingDate.toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-brand-600" />
                      <span>
                        {meetingDate.toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                        {' · '}
                        {meeting.duration} min
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {meeting.meetingType === 'video' ? (
                        <Video size={14} className="text-brand-600" />
                      ) : (
                        <Phone size={14} className="text-brand-600" />
                      )}
                      <span>{meeting.meetingType === 'video' ? 'Video call' : 'Audio call'}</span>
                    </div>
                  </div>

                  {/* Countdown */}
                  <div className="mb-3 flex items-center justify-center gap-1.5 rounded-lg bg-surface-muted px-3 py-2 text-xs font-medium text-ink-muted">
                    <Timer size={13} className="text-ink-subtle" />
                    {formatDistanceToNow(meetingDate, { addSuffix: true })}
                  </div>

                  {/* Start Button */}
                  {startable && (
                    <Button
                      fullWidth
                      size="sm"
                      leftIcon={<Video size={15} />}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMeetingClick(meeting);
                      }}
                    >
                      Start meeting
                    </Button>
                  )}

                  {/* View Button */}
                  {!startable && (
                    <div className="flex items-center justify-center gap-0.5 text-sm font-medium text-brand-700">
                      <span>View in chat</span>
                      <ChevronRight size={16} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
