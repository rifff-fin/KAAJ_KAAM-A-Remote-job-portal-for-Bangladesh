import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MessageSquare, X, Send, Minimize2, Maximize2, Phone, Video, Paperclip, Info, Mail, MapPin, Star, Briefcase, FileText, Presentation, FileSpreadsheet, Table, Archive, Download, Image, Video as VideoIcon, File, Lock } from 'lucide-react';
import { socket } from '../socket';
import API from '../api';
import { formatDistanceToNow } from 'date-fns';
import VideoCallModal from './VideoCallModal';
import { getUser } from '../utils/auth';
import { Avatar, Badge, Button, EmptyState, EncryptedBadge, IconButton, Spinner, cn } from './ui';

export default function MessagePopup({ conversationId, otherUser, onClose, onMinimize, isMinimized, incomingCall = null }) {
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const fileInputRef = useRef(null);
  const [isTyping, setIsTyping] = useState(false);
  const [otherUserOnline, setOtherUserOnline] = useState(false);
  const [showCallModal, setShowCallModal] = useState(false);
  const [callType, setCallType] = useState(null);
  const [callData, setCallData] = useState(null);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const processedCallsRef = useRef(new Set());
  const navigate = useNavigate();
  const user = getUser();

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

  useEffect(() => {
    if (!conversationId) return;

    const fetchMessages = async () => {
      try {
        setLoading(true);
        const response = await API.get(`/chat/conversations/${conversationId}/messages?limit=50`);
        setMessages(response.data.messages);
        await API.put(`/chat/conversations/${conversationId}/read`);
      } catch (err) {
        console.error('Error fetching messages:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchMessages();
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId || !user?.id) return;

    socket.connect();
    socket.emit('join_conversation', conversationId);

    const handleMessage = (data) => {
      // Only add message if it's for this conversation
      if (data.conversationId === conversationId) {
        setMessages(prev => [...prev, data]);
        API.put(`/chat/conversations/${conversationId}/read`).catch(console.error);
      }
    };

    const handleUserOnline = () => setOtherUserOnline(true);
    const handleUserOffline = () => setOtherUserOnline(false);
    const handleUserTyping = () => setIsTyping(true);
    const handleUserStopTyping = () => setIsTyping(false);
    
    const handleIncomingCall = (data) => {
      if (data.conversationId === conversationId) {
        const callId = `${data.from}_${data.conversationId}_${Date.now()}`;
        
        // Prevent duplicate calls
        if (processedCallsRef.current.has(callId)) {
          return;
        }
        
        processedCallsRef.current.add(callId);
        
        // Only set call if no call is currently displayed
        if (!showCallModal) {
          setCallData(data);
          setCallType(data.callType);
          setShowCallModal(true);
        }
      }
    };

    socket.on('receive_message', handleMessage);
    socket.on('user_online', handleUserOnline);
    socket.on('user_offline', handleUserOffline);
    socket.on('user_typing', handleUserTyping);
    socket.on('user_stop_typing', handleUserStopTyping);
    socket.on('call:incoming', handleIncomingCall);

    return () => {
      socket.emit('leave_conversation', conversationId);
      socket.off('receive_message', handleMessage);
      socket.off('user_online', handleUserOnline);
      socket.off('user_offline', handleUserOffline);
      socket.off('user_typing', handleUserTyping);
      socket.off('user_stop_typing', handleUserStopTyping);
      socket.off('call:incoming', handleIncomingCall);
    };
  }, [conversationId, user?.id]);

  // Handle incoming call from props
  useEffect(() => {
    if (incomingCall && incomingCall.conversationId === conversationId) {
      const callId = `${incomingCall.from}_${incomingCall.conversationId}`;
      
      // Prevent duplicate calls
      if (processedCallsRef.current.has(callId)) {
        return;
      }
      
      if (!showCallModal) {
        processedCallsRef.current.add(callId);
        setCallData(incomingCall);
        setCallType(incomingCall.callType);
        setShowCallModal(true);
      }
    }
  }, [incomingCall, conversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleTyping = (e) => {
    setMessageText(e.target.value);
    socket.emit('typing', conversationId);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('stop_typing', conversationId);
    }, 1000);
  };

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
    setAttachments(prev => [...prev, ...files].slice(0, 5));
  };

  const removeAttachment = (index) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const headerBtn = (active) => cn(
    'rounded-md p-1.5 text-white/90 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white',
    active && 'bg-white/15 text-white'
  );
  const sidePanelClass = 'fixed inset-x-4 top-20 z-[60] flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-overlay motion-safe:animate-scale-in sm:inset-x-auto sm:right-[26rem] sm:w-80';

  if (isMinimized) {
    return (
      <div className="fixed right-4 top-20 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl shadow-overlay">
        <div className="flex cursor-pointer items-center justify-between gap-2 bg-brand-700 p-3 text-white" onClick={onMinimize}>
          <div className="flex min-w-0 items-center gap-3">
            <Link to={`/profile/${otherUser?._id}`} target="_blank" className="shrink-0 rounded-full">
              <Avatar
                src={otherUser?.profile?.avatar}
                name={otherUser?.name}
                alt={otherUser?.name}
                size="md"
                status={otherUserOnline ? 'online' : 'offline'}
                className="ring-2 ring-white/30"
              />
            </Link>
            <div className="min-w-0">
              <Link
                to={`/profile/${otherUser?._id}`}
                target="_blank"
                className="block truncate text-sm font-semibold hover:underline"
              >
                {otherUser?.name}
              </Link>
              <p className="text-xs text-brand-100">{otherUserOnline ? 'Online' : 'Offline'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button onClick={(e) => { e.stopPropagation(); setShowContactInfo(!showContactInfo); }} className={headerBtn(showContactInfo)} title="Contact Info" aria-label="Contact Info">
              <Info className="h-4 w-4" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); setShowMediaPanel(!showMediaPanel); }} className={headerBtn(showMediaPanel)} title="Media & Documents" aria-label="Media & Documents">
              <Image className="h-4 w-4" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); onMinimize(); }} className={headerBtn(false)} aria-label="Expand chat">
              <Maximize2 className="h-4 w-4" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} className={headerBtn(false)} aria-label="Close chat">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="fixed right-4 top-20 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-overlay motion-safe:animate-slide-up" style={{ maxHeight: 'calc(100vh - 6rem)' }}>
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 bg-brand-700 p-3 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={`/profile/${otherUser?._id}`} target="_blank" className="shrink-0 rounded-full">
            <Avatar
              src={otherUser?.profile?.avatar}
              name={otherUser?.name}
              alt={otherUser?.name}
              size="md"
              status={otherUserOnline ? 'online' : 'offline'}
              className="ring-2 ring-white/30"
            />
          </Link>
          <div className="min-w-0">
            <Link
              to={`/profile/${otherUser?._id}`}
              target="_blank"
              className="block truncate text-sm font-semibold hover:underline"
            >
              {otherUser?.name}
            </Link>
            <p className="flex items-center gap-1 text-xs text-brand-100">
              {otherUserOnline ? 'Online' : 'Offline'}
              <span aria-hidden="true">·</span>
              <Lock className="h-3 w-3" /> Encrypted
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button onClick={() => setShowContactInfo(!showContactInfo)} className={headerBtn(showContactInfo)} title="Contact Info" aria-label="Contact Info">
            <Info className="h-4 w-4" />
          </button>
          <button onClick={() => setShowMediaPanel(!showMediaPanel)} className={headerBtn(showMediaPanel)} title="Media & Documents" aria-label="Media & Documents">
            <Image className="h-4 w-4" />
          </button>
          <button onClick={onMinimize} className={headerBtn(false)} aria-label="Minimise chat">
            <Minimize2 className="h-4 w-4" />
          </button>
          <button onClick={onClose} className={headerBtn(false)} aria-label="Close chat">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="scrollbar-thin min-h-[16rem] flex-1 overflow-y-auto bg-surface-muted p-4">
        {loading ? (
          <div className="flex h-full items-center justify-center py-10">
            <Spinner />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 py-10 text-center">
            <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
              <MessageSquare className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-ink">No messages yet</p>
            <p className="text-xs text-ink-subtle">Start the conversation!</p>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => (
              <div
                key={msg._id || idx}
                className={cn('mb-3 flex items-end gap-2', msg.sender?._id === user.id ? 'justify-end' : 'justify-start')}
              >
                {msg.sender?._id !== user.id && (
                  <Link to={`/profile/${msg.sender?._id}`} target="_blank" className="mb-5 shrink-0 rounded-full">
                    <Avatar
                      src={msg.sender?.profile?.avatar}
                      name={msg.sender?.name || 'User'}
                      alt={msg.sender?.name || 'User'}
                      size="sm"
                    />
                  </Link>
                )}
                <div className={cn('flex max-w-[75%] flex-col', msg.sender?._id === user.id ? 'items-end' : 'items-start')}>
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-1 space-y-1">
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
                                className="max-h-48 max-w-[200px] object-cover"
                              />
                            </a>
                          ) : att.type === 'video' ? (
                            <video
                              src={att.url}
                              controls
                              className="max-h-48 max-w-[200px] rounded-xl"
                            />
                          ) : (
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={cn(
                                'group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-opacity hover:opacity-90',
                                msg.sender?._id === user.id ? 'bg-brand-600 text-white' : 'border border-line bg-white text-ink'
                              )}
                            >
                              {getFileIcon(att.type, 14)}
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{att.name}</p>
                                {att.size && <p className={cn('text-[10px]', msg.sender?._id === user.id ? 'text-brand-100' : 'text-ink-subtle')}>{formatFileSize(att.size)}</p>}
                              </div>
                              <Download size={12} className="opacity-0 transition-opacity group-hover:opacity-100" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {msg.text && (
                    <div
                      className={cn(
                        'rounded-2xl px-3.5 py-2 text-left',
                        msg.sender?._id === user.id
                          ? 'rounded-br-md bg-brand-600 text-white'
                          : 'rounded-bl-md border border-line bg-white text-ink shadow-card'
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words text-sm">{msg.text}</p>
                    </div>
                  )}
                  <span className="mt-1 block px-1 text-[11px] text-ink-subtle">
                    {msg.createdAt && formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                  </span>
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="mb-3 flex items-center gap-2">
                <div className="rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3 shadow-card">
                  <div className="flex gap-1">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle" style={{ animationDelay: '0ms' }}></span>
                    <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle" style={{ animationDelay: '150ms' }}></span>
                    <span className="h-2 w-2 animate-bounce rounded-full bg-ink-subtle" style={{ animationDelay: '300ms' }}></span>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-line bg-white p-3">
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachments.map((file, idx) => (
              <div key={idx} className="flex items-center gap-1 rounded-md border border-line bg-surface-muted py-0.5 pl-2 pr-0.5 text-xs text-ink">
                <span className="max-w-[90px] truncate">{file.name}</span>
                <button onClick={() => removeAttachment(idx)} className="rounded p-0.5 text-ink-subtle hover:bg-accent-50 hover:text-accent-700" aria-label={`Remove ${file.name}`}>
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setCallType('audio');
              setCallData(null);
              setShowCallModal(true);
            }}
            className="rounded-full p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            title="Voice Call"
            aria-label="Voice Call"
            disabled={sending}
          >
            <Phone className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              setCallType('video');
              setCallData(null);
              setShowCallModal(true);
            }}
            className="rounded-full p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            title="Video Call"
            aria-label="Video Call"
            disabled={sending}
          >
            <Video className="h-4 w-4" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-full p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            title="Attach file"
            aria-label="Attach file"
            disabled={sending}
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={messageText}
            onChange={handleTyping}
            onKeyPress={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
            placeholder="Type a message..."
            aria-label="Message"
            className="h-9 min-w-0 flex-1 rounded-full border border-line-strong bg-surface-muted px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100"
            disabled={sending}
          />
          <button
            onClick={sendMessage}
            disabled={(!messageText.trim() && attachments.length === 0) || sending}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-line-strong"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>

        {/* Video/Audio Call Modal */}
        {showCallModal && (
          <VideoCallModal
            conversationId={conversationId}
            otherUser={otherUser}
            isIncoming={!!callData}
            incomingOffer={callData?.offer}
            onClose={() => {
              setShowCallModal(false);
              setCallData(null);
              setCallType(null);
            }}
            callType={callType}
          />
        )}
      </div>

      {/* Media & Documents Panel */}
      {showMediaPanel && (
        <aside className={sidePanelClass} aria-label="Media and documents">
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
              <EmptyState icon={<Image size={24} />} title="No media or documents yet" />
            )}
          </div>
        </aside>
      )}

      {/* Contact Info Modal */}
      {showContactInfo && otherUser && !showMediaPanel && (
        <aside className={sidePanelClass} aria-label="Contact info">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h3 className="font-display text-base font-semibold text-ink">Contact Info</h3>
            <IconButton label="Close panel" size="sm" onClick={() => setShowContactInfo(false)}>
              <X size={18} />
            </IconButton>
          </div>

          <div className="scrollbar-thin flex-1 overflow-y-auto p-5">
            <div className="mb-6 text-center">
              <button
                onClick={() => {
                  navigate(`/profile/${otherUser._id}`);
                  onClose();
                }}
                className="mx-auto mb-3 block rounded-full transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <Avatar
                  src={otherUser?.profile?.avatar}
                  name={otherUser?.name}
                  alt={otherUser?.name}
                  size="xl"
                  className="ring-4 ring-surface-muted"
                />
              </button>
              <button
                onClick={() => {
                  navigate(`/profile/${otherUser._id}`);
                  onClose();
                }}
                className="block w-full font-display text-lg font-semibold text-ink transition-colors hover:text-brand-700"
              >
                {otherUser?.name}
              </button>
              {otherUser?.profile?.bio && (
                <p className="mt-2 text-sm text-ink-muted">{otherUser.profile.bio}</p>
              )}
            </div>

            <div className="space-y-4">
              {otherUser?.email && (
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink-subtle">Email</p>
                    <p className="break-words text-sm text-ink">{otherUser.email}</p>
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
                  <div className="min-w-0 flex-1">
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

            <div className="mt-6">
              <Button
                fullWidth
                onClick={() => {
                  navigate(`/profile/${otherUser._id}`);
                  onClose();
                }}
              >
                View Full Profile
              </Button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
