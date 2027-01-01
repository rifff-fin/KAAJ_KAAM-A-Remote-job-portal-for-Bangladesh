// frontend/src/components/ChatWindow.jsx
import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { socket } from '../socket';
import API from '../api';
import { Phone, Video, PhoneIncoming, PhoneOutgoing, PhoneMissed, Mail, MapPin, Star, Briefcase, X, Info, FileText, Presentation, FileSpreadsheet, Table, Archive, Download, Image, Video as VideoIcon, File, Calendar, MessageSquare, Plus, Send, Paperclip, ArrowLeft, Lock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import VideoCallModal from './VideoCallModal';
import ScheduleMeetingModal from './ScheduleMeetingModal';
import MeetingInviteCard from './MeetingInviteCard';
import { getUser } from '../utils/auth';
import { Avatar, Badge, Button, EmptyState, EncryptedBadge, IconButton, LoadingState, cn } from './ui';

export default function ChatWindow() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const fileInputRef = useRef(null);
  const [isTyping, setIsTyping] = useState(false);
  const [otherUserOnline, setOtherUserOnline] = useState(false);
  const [showCallModal, setShowCallModal] = useState(false);
  const [callType, setCallType] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [showScheduleMeeting, setShowScheduleMeeting] = useState(false);
  const [activeTab, setActiveTab] = useState('messages'); // 'messages' or 'meetings'
  const [meetings, setMeetings] = useState([]);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const processedCallsRef = useRef(new Set());

  const user = getUser();

  // Handle incoming call from navigation state
  useEffect(() => {
    if (location.state?.incomingCall) {
      const callData = location.state.incomingCall;
      setIncomingCall(callData);
      setCallType(callData.callType);
      setShowCallModal(true);
      // Clear the state
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  /* Fetch conversation and meetings */
  useEffect(() => {
    if (!user || !user.id) {
      console.error('No user found, redirecting to login');
      navigate('/login');
      return;
    }

    const fetchData = async () => {
      try {
        setLoading(true);

        const [convRes, msgRes, meetingsRes] = await Promise.all([
          API.get(`/chat/conversations/${conversationId}`),
          API.get(`/chat/conversations/${conversationId}/messages?limit=50`),
          API.get(`/meetings/conversations/${conversationId}/meetings`)
        ]);


        setConversation(convRes.data);
        setMessages(msgRes.data.messages || []);
        setMeetings(meetingsRes.data.meetings || meetingsRes.data || []);

        await API.put(`/chat/conversations/${conversationId}/read`);
      } catch (err) {
        console.error('Error loading conversation:', err);
        console.error('Error response:', err.response);
        const errorMessage = err.response?.data?.message || err.message || 'Failed to load conversation';
        alert('Failed to load conversation: ' + errorMessage);
        
        // If unauthorized, redirect to login
        if (err.response?.status === 401) {
          navigate('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [conversationId, navigate]);

  /* Socket */
  useEffect(() => {
    if (!conversationId || !user?.id) return;

    socket.connect();
    socket.emit('join_conversation', conversationId);

    const handleReceiveMessage = (msg) => {
      // Only add message if it's for this conversation
      if (msg.conversationId === conversationId) {
        setMessages(prev => [...prev, msg]);
      }
    };

    const handleMeetingInvite = (data) => {
      if (data.meeting) {
        setMeetings(prev => [...prev, data.meeting]);
      }
    };

    const handleMeetingUpdate = (data) => {
      setMeetings(prev => prev.map(m => m._id === data._id ? data : m));
    };

    socket.on('receive_message', handleReceiveMessage);
    socket.on('user_online', () => setOtherUserOnline(true));
    socket.on('user_offline', () => setOtherUserOnline(false));
    socket.on('user_typing', () => setIsTyping(true));
    socket.on('user_stop_typing', () => setIsTyping(false));
    socket.on('call:incoming', handleIncomingCall);
    socket.on('meeting:invite', handleMeetingInvite);
    socket.on('meeting:accepted', handleMeetingUpdate);
    socket.on('meeting:declined', handleMeetingUpdate);
    socket.on('meeting:cancelled', handleMeetingUpdate);

    return () => {
      socket.emit('leave_conversation', conversationId);
      socket.off('receive_message', handleReceiveMessage);
      socket.off('user_online');
      socket.off('user_offline');
      socket.off('user_typing');
      socket.off('user_stop_typing');
      socket.off('call:incoming');
      socket.off('meeting:invite');
      socket.off('meeting:accepted');
      socket.off('meeting:declined');
      socket.off('meeting:cancelled');
    };
  }, [conversationId, user?.id]);

  /* Scroll */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  /* Typing */
  const handleTyping = (e) => {
    setMessageText(e.target.value);
    socket.emit('typing', conversationId);

    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(
      () => socket.emit('stop_typing', conversationId),
      1000
    );
  };

  const handleIncomingCall = (data) => {
    const callId = `${data.from}_${data.conversationId}_${Date.now()}`;
    
    // Prevent duplicate calls
    if (processedCallsRef.current.has(callId)) {
      return;
    }
    
    processedCallsRef.current.add(callId);
    
    setIncomingCall(data);
    setCallType(data.callType);
    setShowCallModal(true);
  };

  const initiateCall = (type) => {
    setCallType(type);
    setShowCallModal(true);
    setIncomingCall(null);
  };

  /* Send */
  const sendMessage = async () => {
    if (!messageText.trim() && attachments.length === 0) return;

    setSending(true);
    try {
      const formData = new FormData();
      formData.append('text', messageText.trim() || '');
      
      attachments.forEach(file => {
        formData.append('attachments', file);
      });

      const response = await API.post(`/chat/conversations/${conversationId}/messages`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setMessageText('');
      setAttachments([]);
    } catch (err) {
      console.error('Error sending message:', err);
      console.error('Error details:', err.response?.data);
      alert(`Failed to send message: ${err.response?.data?.message || err.message}`);
    } finally {
      setSending(false);
    }
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    setAttachments(prev => [...prev, ...files].slice(0, 5)); // Max 5 files
  };

  const removeAttachment = (index) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  if (loading) {
    return (
      <main className="flex h-[calc(100vh-4rem)] items-center justify-center bg-surface-muted">
        <LoadingState label="Loading conversation..." />
      </main>
    );
  }

  if (!conversation) {
    return (
      <main className="flex h-[calc(100vh-4rem)] items-center justify-center bg-surface-muted px-4">
        <EmptyState
          icon={<MessageSquare size={26} />}
          title="Conversation not found"
          description="It may have been removed, or you may not be a participant."
          action={
            <Button onClick={() => navigate('/messages')} leftIcon={<ArrowLeft size={16} />}>
              Back to Messages
            </Button>
          }
        />
      </main>
    );
  }

  const otherUser = conversation.participants?.find(p => {
    return p._id && p._id.toString() !== user.id?.toString();
  });

  // Helper function to get file icon
  const getFileIcon = (fileType, size = 20) => {
    const iconProps = { size, className: "flex-shrink-0" };
    
    switch (fileType) {
      case 'pdf':
        return <FileText {...iconProps} className="text-red-500" />;
      case 'doc':
        return <FileText {...iconProps} className="text-blue-600" />;
      case 'ppt':
        return <Presentation {...iconProps} className="text-orange-500" />;
      case 'xls':
        return <FileSpreadsheet {...iconProps} className="text-green-600" />;
      case 'txt':
        return <FileText {...iconProps} className="text-gray-600" />;
      case 'csv':
        return <Table {...iconProps} className="text-green-500" />;
      case 'zip':
        return <Archive {...iconProps} className="text-purple-500" />;
      case 'image':
        return <Image {...iconProps} className="text-blue-500" />;
      case 'video':
        return <VideoIcon {...iconProps} className="text-pink-500" />;
      default:
        return <File {...iconProps} className="text-gray-500" />;
    }
  };

  // Format file size
  const formatFileSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  // Get all media and documents from messages
  const allAttachments = messages.reduce((acc, msg) => {
    if (msg.attachments && msg.attachments.length > 0) {
      return [...acc, ...msg.attachments.map(att => ({ ...att, messageId: msg._id, timestamp: msg.createdAt }))];
    }
    return acc;
  }, []);

  const mediaItems = allAttachments.filter(att => att.type === 'image' || att.type === 'video');
  const documentItems = allAttachments.filter(att => att.type !== 'image' && att.type !== 'video');

  if (!otherUser) {
    return (
      <main className="flex h-[calc(100vh-4rem)] items-center justify-center bg-surface-muted px-4">
        <EmptyState
          icon={<MessageSquare size={26} />}
          title="Invalid conversation"
          description="We could not find the other participant in this conversation."
          action={
            <Button onClick={() => navigate('/messages')} leftIcon={<ArrowLeft size={16} />}>
              Back to Messages
            </Button>
          }
        />
      </main>
    );
  }

  const activeMeetingCount = meetings.filter(m => ['pending', 'accepted'].includes(m.status)).length;
  const panelClass = 'absolute inset-y-0 right-0 z-20 flex w-full max-w-sm flex-col border-l border-line bg-white shadow-overlay motion-safe:animate-slide-in-panel lg:static lg:z-auto lg:w-80 lg:shadow-none lg:animate-none';

  return (
    <main className="relative flex h-[calc(100vh-4rem)] overflow-hidden bg-surface-muted">
      {/* Main Chat Area */}
      <div className="flex min-w-0 flex-1 flex-col">

      {/* Header */}
      <div className="flex flex-col border-b border-line bg-white">
        {/* Top Row - User Info & Actions */}
        <div className="flex items-center justify-between gap-2 px-3 py-3 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <IconButton label="Back to messages" size="sm" className="sm:hidden" onClick={() => navigate('/messages')}>
              <ArrowLeft size={18} />
            </IconButton>
            <button
              onClick={() => navigate(`/profile/${otherUser?._id}`)}
              className="shrink-0 rounded-full transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              title="View profile"
            >
              <Avatar
                src={otherUser?.profile?.avatar}
                name={otherUser?.name}
                alt={otherUser?.name}
                size="lg"
                status={otherUserOnline ? 'online' : 'offline'}
              />
            </button>
            <div className="min-w-0 flex-1">
              <button
                onClick={() => navigate(`/profile/${otherUser?._id}`)}
                className="block truncate text-left font-semibold text-ink transition-colors hover:text-brand-700"
                title="View profile"
              >
                {otherUser?.name}
              </button>
              <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
                <span className={otherUserOnline ? 'text-emerald-600' : ''}>{otherUserOnline ? 'Online' : 'Offline'}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1"><Lock size={11} /> Encrypted at rest</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <IconButton label="Schedule Meeting" title="Schedule Meeting" onClick={() => setShowScheduleMeeting(true)} className="hidden sm:inline-flex">
              <Calendar size={19} />
            </IconButton>
            <IconButton label="Voice Call" title="Voice Call" onClick={() => initiateCall('audio')}>
              <Phone size={19} />
            </IconButton>
            <IconButton label="Video Call" title="Video Call" onClick={() => initiateCall('video')}>
              <Video size={19} />
            </IconButton>
            <IconButton
              label="Contact Info"
              title="Contact Info"
              active={showContactInfo}
              onClick={() => setShowContactInfo(!showContactInfo)}
            >
              <Info size={19} />
            </IconButton>
            <IconButton
              label="Media & Documents"
              title="Media & Documents"
              active={showMediaPanel}
              onClick={() => setShowMediaPanel(!showMediaPanel)}
            >
              <Image size={19} />
            </IconButton>
            <IconButton label="Close chat" onClick={() => navigate('/messages')} className="hidden sm:inline-flex">
              <X size={20} />
            </IconButton>
          </div>
        </div>

        {/* Tabs Row */}
        <div className="flex border-t border-line" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'messages'}
            onClick={() => setActiveTab('messages')}
            className={cn(
              'relative flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
              activeTab === 'messages' ? 'text-brand-700' : 'text-ink-muted hover:text-ink'
            )}
          >
            <MessageSquare size={16} />
            Messages
            {activeTab === 'messages' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand-600" />
            )}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'meetings'}
            onClick={() => setActiveTab('meetings')}
            className={cn(
              'relative flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
              activeTab === 'meetings' ? 'text-brand-700' : 'text-ink-muted hover:text-ink'
            )}
          >
            <Calendar size={16} />
            Meetings
            {activeMeetingCount > 0 && (
              <span className="rounded-full bg-brand-600 px-1.5 py-px text-xs text-white tabular-nums">
                {activeMeetingCount}
              </span>
            )}
            {activeTab === 'meetings' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand-600" />
            )}
          </button>
        </div>
      </div>

      {/* Content Area - Messages or Meetings */}
      <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto px-3 py-5 sm:px-5">
        {activeTab === 'messages' ? (
          <>
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
                  <MessageSquare size={24} />
                </span>
                <p className="text-sm text-ink-muted">No messages yet. Start the conversation!</p>
              </div>
            )}

            {messages.map((msg, i) => {
          const mine = msg.sender?._id?.toString() === user.id?.toString();
          
          // Render call message
          if (msg.messageType === 'call') {
            const isInitiator = msg.callInfo?.initiatedBy?.toString() === user.id?.toString();
            const callDuration = msg.callInfo?.duration || 0;
            const formatCallDuration = (seconds) => {
              const mins = Math.floor(seconds / 60);
              const secs = seconds % 60;
              return `${mins}:${secs.toString().padStart(2, '0')}`;
            };
            
            return (
              <div key={msg._id || i} className="my-3 flex justify-center">
                <div className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-1.5 text-sm text-ink-muted shadow-card">
                  {msg.callInfo?.status === 'completed' ? (
                    isInitiator ? (
                      <PhoneOutgoing size={15} className="text-emerald-600" />
                    ) : (
                      <PhoneIncoming size={15} className="text-brand-600" />
                    )
                  ) : (
                    <PhoneMissed size={15} className="text-accent-600" />
                  )}
                  {msg.callInfo?.callType === 'video' ? (
                    <Video size={15} className="text-ink-subtle" />
                  ) : (
                    <Phone size={15} className="text-ink-subtle" />
                  )}
                  <span>
                    {msg.callInfo?.status === 'completed' 
                      ? `${msg.callInfo?.callType === 'video' ? 'Video' : 'Voice'} call · ${formatCallDuration(callDuration)}`
                      : msg.callInfo?.status === 'declined'
                      ? `${isInitiator ? 'Declined' : 'Missed'} call`
                      : 'Call ended'}
                  </span>
                  <span className="text-xs text-ink-subtle">
                    {msg.createdAt && formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                  </span>
                </div>
              </div>
            );
          }
          
          // Render text message
          return (
            <div
              key={msg._id || i}
              className={cn('flex items-end gap-2 motion-safe:animate-fade-in', mine ? 'justify-end' : 'justify-start')}
            >
              {!mine && (
                <button
                  onClick={() => navigate(`/profile/${msg.sender?._id}`)}
                  className="mb-5 shrink-0 rounded-full transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <Avatar
                    src={msg.sender?.profile?.avatar}
                    name={msg.sender?.name || 'User'}
                    alt={msg.sender?.name || 'User'}
                    size="sm"
                  />
                </button>
              )}
              <div className={cn('flex max-w-[78%] flex-col sm:max-w-[60%]', mine ? 'items-end' : 'items-start')}>
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="mb-1.5 space-y-2">
                    {msg.attachments.map((att, idx) => (
                      <div key={idx}>
                        {att.type === 'image' ? (
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block overflow-hidden rounded-xl ring-1 ring-line transition-opacity hover:opacity-90"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-64 max-w-[16rem] object-cover sm:max-w-xs"
                            />
                          </a>
                        ) : att.type === 'video' ? (
                          <video
                            src={att.url}
                            controls
                            className="max-h-64 max-w-[16rem] rounded-xl sm:max-w-xs"
                          />
                        ) : (
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(
                              'group flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-opacity hover:opacity-90',
                              mine ? 'bg-brand-600 text-white' : 'border border-line bg-white text-ink'
                            )}
                          >
                            {getFileIcon(att.type, 18)}
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{att.name}</p>
                              {att.size && <p className={cn('text-xs', mine ? 'text-brand-100' : 'text-ink-subtle')}>{formatFileSize(att.size)}</p>}
                            </div>
                            <Download size={16} className="opacity-0 transition-opacity group-hover:opacity-100" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {msg.text && (
                  <p
                    className={cn(
                      'whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-left text-sm leading-relaxed',
                      mine
                        ? 'rounded-br-md bg-brand-600 text-white'
                        : 'rounded-bl-md border border-line bg-white text-ink shadow-card'
                    )}
                  >
                    {msg.text}
                  </p>
                )}
                <span className="mt-1 px-1 text-[11px] text-ink-subtle">
                  {msg.createdAt && formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                </span>
              </div>
            </div>
              );
            })}

            {isTyping && (
              <div className="flex items-center gap-2" aria-label={`${otherUser?.name || 'User'} is typing`}>
                <div className="flex gap-1 rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3 shadow-card">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle delay-150" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle delay-300" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {/* Schedule Meeting Button */}
            <Button
              onClick={() => setShowScheduleMeeting(true)}
              fullWidth
              size="lg"
              leftIcon={<Plus size={18} />}
            >
              Schedule New Meeting
            </Button>

            {/* Meetings List */}
            {meetings.length === 0 ? (
              <EmptyState
                icon={<Calendar size={26} />}
                title="No meetings scheduled"
                description="Schedule your first meeting to discuss project details"
              />
            ) : (
              <div className="space-y-3">
                {meetings
                  .sort((a, b) => new Date(b.scheduledDate) - new Date(a.scheduledDate))
                  .map(meeting => (
                    <MeetingInviteCard
                      key={meeting._id}
                      meeting={meeting}
                      currentUserId={user.id}
                      onUpdate={(updatedMeeting) => {
                        setMeetings(prev => prev.map(m => m._id === updatedMeeting._id ? updatedMeeting : m));
                      }}
                    />
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-line bg-white px-3 py-3 sm:px-5">
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((file, idx) => (
              <div key={idx} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted py-1 pl-2.5 pr-1 text-xs text-ink">
                <Paperclip size={12} className="text-ink-subtle" />
                <span className="max-w-[120px] truncate">{file.name}</span>
                <button
                  onClick={() => removeAttachment(idx)}
                  aria-label={`Remove ${file.name}`}
                  className="rounded p-0.5 text-ink-subtle transition-colors hover:bg-accent-50 hover:text-accent-700"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
            onChange={handleFileSelect}
            className="hidden"
          />
          <IconButton
            label="Attach files"
            variant="subtle"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
            className="rounded-full"
          >
            <Paperclip size={18} />
          </IconButton>
          <input
            value={messageText}
            onChange={handleTyping}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
            placeholder="Type a message..."
            aria-label="Message"
            className="h-10 min-w-0 flex-1 rounded-full border border-line-strong bg-surface-muted px-4 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
            disabled={sending}
          />
          <button
            onClick={sendMessage}
            disabled={(!messageText.trim() && attachments.length === 0) || sending}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm transition-colors hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-line-strong"
          >
            <Send size={17} />
          </button>
        </div>
      </div>

        {/* Video/Audio Call Modal */}
        {showCallModal && (
          <VideoCallModal
            conversationId={conversationId}
            otherUser={otherUser}
            isIncoming={!!incomingCall}
            incomingOffer={incomingCall?.offer}
            callType={callType}
            onClose={() => {
              setShowCallModal(false);
              setIncomingCall(null);
              setCallType(null);
            }}
          />
        )}

        {/* Schedule Meeting Modal */}
        {showScheduleMeeting && (
          <ScheduleMeetingModal
            conversationId={conversationId}
            orderId={conversation?.orderId}
            onClose={() => setShowScheduleMeeting(false)}
            onSuccess={(meeting) => {
              setMeetings(prev => [...prev, meeting]);
              setActiveTab('meetings');
            }}
          />
        )}
      </div>

      {/* Media & Documents Panel */}
      {showMediaPanel && (
        <aside className={panelClass} aria-label="Media and documents">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h3 className="font-display text-base font-semibold text-ink">Media & Documents</h3>
            <IconButton label="Close panel" size="sm" onClick={() => setShowMediaPanel(false)}>
              <X size={18} />
            </IconButton>
          </div>

          <div className="scrollbar-thin flex-1 overflow-y-auto p-5">
            {/* Media Section */}
            {mediaItems.length > 0 && (
              <div className="mb-6">
                <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <Image size={14} />
                  Media ({mediaItems.length})
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {mediaItems.map((item, idx) => (
                    <a
                      key={idx}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="aspect-square overflow-hidden rounded-lg bg-surface-sunken ring-1 ring-line transition-opacity hover:opacity-80"
                    >
                      {item.type === 'image' ? (
                        <img src={item.url} alt={item.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <VideoIcon size={22} className="text-ink-subtle" />
                        </div>
                      )}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Documents Section */}
            {documentItems.length > 0 && (
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <File size={14} />
                  Documents ({documentItems.length})
                </h4>
                <div className="space-y-2">
                  {documentItems.map((item, idx) => (
                    <a
                      key={idx}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-3 rounded-lg border border-line p-3 transition-colors hover:bg-surface-muted"
                    >
                      {getFileIcon(item.type, 20)}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                        <p className="text-xs text-ink-subtle">{formatFileSize(item.size)}</p>
                      </div>
                      <Download size={16} className="text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {mediaItems.length === 0 && documentItems.length === 0 && (
              <EmptyState
                icon={<Image size={24} />}
                title="No media or documents yet"
              />
            )}
          </div>
        </aside>
      )}

      {/* Contact Info Sidebar */}
      {showContactInfo && otherUser && !showMediaPanel && (
        <aside className={panelClass} aria-label="Contact info">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h3 className="font-display text-base font-semibold text-ink">Contact Info</h3>
            <IconButton label="Close panel" size="sm" onClick={() => setShowContactInfo(false)}>
              <X size={18} />
            </IconButton>
          </div>

          <div className="scrollbar-thin flex-1 overflow-y-auto p-5">
            {/* Profile Picture */}
            <div className="mb-6 text-center">
              <button
                onClick={() => navigate(`/profile/${otherUser._id}`)}
                className="mx-auto mb-3 block rounded-full transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <Avatar
                  src={otherUser?.profile?.avatar}
                  name={otherUser?.name}
                  alt={otherUser?.name}
                  size="2xl"
                  className="ring-4 ring-surface-muted"
                />
              </button>
              <button
                onClick={() => navigate(`/profile/${otherUser._id}`)}
                className="font-display text-lg font-semibold text-ink transition-colors hover:text-brand-700"
              >
                {otherUser?.name}
              </button>
              {otherUser?.profile?.bio && (
                <p className="mt-2 text-sm text-ink-muted">{otherUser.profile.bio}</p>
              )}
            </div>

            {/* Contact Details */}
            <div className="space-y-4">
              {otherUser?.email && (
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-subtle">Email</p>
                    <p className="break-all text-sm text-ink">{otherUser.email}</p>
                  </div>
                </div>
              )}

              {otherUser?.profile?.location && (
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
                  <div>
                    <p className="text-xs font-medium text-ink-subtle">Location</p>
                    <p className="text-sm text-ink">{otherUser.profile.location}</p>
                  </div>
                </div>
              )}

              {otherUser?.rating?.average > 0 && (
                <div className="flex items-start gap-3">
                  <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                  <div>
                    <p className="text-xs font-medium text-ink-subtle">Rating</p>
                    <p className="text-sm text-ink">
                      {otherUser.rating.average.toFixed(1)} ({otherUser.rating.count} reviews)
                    </p>
                  </div>
                </div>
              )}

              {otherUser?.profile?.skills && otherUser.profile.skills.length > 0 && (
                <div className="flex items-start gap-3">
                  <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
                  <div>
                    <p className="mb-2 text-xs font-medium text-ink-subtle">Skills</p>
                    <div className="flex flex-wrap gap-1.5">
                      {otherUser.profile.skills.slice(0, 5).map((skill, idx) => (
                        <Badge key={idx} variant="brand">{skill}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {(otherUser?.email || otherUser?.profile?.location) && (
                <EncryptedBadge label="Contact details encrypted" />
              )}
            </div>

            {/* Actions */}
            <div className="mt-6 space-y-2">
              <Button fullWidth onClick={() => navigate(`/profile/${otherUser._id}`)}>
                View Full Profile
              </Button>
              <Button fullWidth variant="outline" onClick={() => setShowContactInfo(false)}>
                Close
              </Button>
            </div>
          </div>
        </aside>
      )}
    </main>
  );
}
