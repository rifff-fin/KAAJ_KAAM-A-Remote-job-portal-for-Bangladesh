// frontend/src/components/MessagesList.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import API from '../api';
import { socket } from '../socket';
import { MessageSquare, MessageSquarePlus, Search, Lock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { getUser } from '../utils/auth';
import { Avatar, Button, Card, EmptyState, Input, LoadingState, Page, PageHeader, cn } from './ui';

export default function MessagesList() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [showAll, setShowAll] = useState(false);
  const fetchingRef = React.useRef(false);
  const user = getUser();

  useEffect(() => {
    // Check if we have a valid user with an ID
    const currentUser = getUser();
    
    
    if (!currentUser || !currentUser.id) {
      navigate('/login');
      return;
    }
    
    fetchConversations();

    // Listen for online status updates and new messages
    socket.connect();
    
    const handleUserOnline = ({ userId }) => {
      setOnlineUsers(prev => new Set([...prev, userId]));
    };
    
    const handleUserOffline = ({ userId }) => {
      setOnlineUsers(prev => {
        const newSet = new Set(prev);
        newSet.delete(userId);
        return newSet;
      });
    };

    const handleNewMessage = (data) => {
      // Refresh conversations to update order and last message
      fetchConversations();
    };

    socket.on('user_online', handleUserOnline);
    socket.on('user_offline', handleUserOffline);
    socket.on('receive_message', handleNewMessage);

    return () => {
      socket.off('user_online', handleUserOnline);
      socket.off('user_offline', handleUserOffline);
      socket.off('receive_message', handleNewMessage);
    };
  }, []);

  const fetchConversations = async () => {
    if (fetchingRef.current) {
      return;
    }
    
    try {
      fetchingRef.current = true;
      setLoading(true);
      setError(null);
      const response = await API.get('/chat/conversations?limit=50');
      setConversations(response.data.conversations || []);
    } catch (err) {
      console.error('Error fetching conversations:', err);
      console.error('Error response:', err.response);
      console.error('Error message:', err.message);
      const errorMessage = err.response?.data?.message || err.message || 'Failed to load conversations';
      setError(errorMessage);
      
      // If unauthorized, redirect to login
      if (err.response?.status === 401) {
        navigate('/login');
      }
    } finally {
      setLoading(false);
      fetchingRef.current = false;
    }
  };

  // Remove duplicates and filter conversations
  const uniqueConversations = conversations.reduce((acc, conv) => {
    if (!conv.participants || conv.participants.length === 0) return acc;
    
    const otherUser = conv.participants.find(p => p._id !== user?.id);
    if (!otherUser) return acc;
    
    // Check if we already have a conversation with this user
    const existingIndex = acc.findIndex(c => {
      const existingOtherUser = c.participants.find(p => p._id !== user?.id);
      return existingOtherUser?._id === otherUser._id;
    });
    
    if (existingIndex === -1) {
      // No duplicate, add it
      acc.push(conv);
    } else {
      // Keep the one with the most recent update
      if (new Date(conv.updatedAt) > new Date(acc[existingIndex].updatedAt)) {
        acc[existingIndex] = conv;
      }
    }
    
    return acc;
  }, []);

  const filteredConversations = uniqueConversations.filter(conv => {
    const otherUser = conv.participants.find(p => p._id !== user?.id);
    return otherUser?.name?.toLowerCase().includes(searchTerm.toLowerCase());
  });

  // Show only first 5 unless "show all" is clicked
  const displayedConversations = showAll ? filteredConversations : filteredConversations.slice(0, 5);
  const hasMore = filteredConversations.length > 5;

  const handleConversationClick = (conversationId) => {
    navigate(`/chat/${conversationId}`);
  };

  const isUserActive = (updatedAt) => {
    if (!updatedAt) return false;
    const lastActivity = new Date(updatedAt);
    const now = new Date();
    const diffInMinutes = (now - lastActivity) / (1000 * 60);
    return diffInMinutes <= 1;
  };

  if (loading) {
    return (
      <Page size="md">
        <LoadingState label="Loading conversations..." />
      </Page>
    );
  }

  if (error) {
    return (
      <Page size="md">
        <Card>
          <EmptyState
            icon={<MessageSquare size={26} />}
            title="Failed to Load Conversations"
            description={error}
            action={
              <>
                <Button onClick={fetchConversations}>Try Again</Button>
                <Button variant="outline" onClick={() => navigate('/login')}>Re-login</Button>
              </>
            }
          />
        </Card>
      </Page>
    );
  }

  return (
    <Page size="md">
      <PageHeader
        eyebrow="Inbox"
        title="Messages"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <Lock size={14} className="text-brand-600" /> Messages are stored encrypted at rest
          </span>
        }
        actions={
          <Button onClick={() => navigate('/gigs')} leftIcon={<MessageSquarePlus size={18} />}>
            New Chat
          </Button>
        }
      />

      <Card padding="none" className="overflow-hidden">
        {/* Search Bar */}
        <div className="border-b border-line p-3 sm:p-4">
          <Input
            type="text"
            aria-label="Search conversations"
            placeholder="Search conversations..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            leftIcon={<Search size={16} />}
          />
        </div>

        {/* Conversations List */}
        {filteredConversations.length === 0 ? (
          <EmptyState
            className="py-16"
            icon={<MessageSquare size={26} />}
            title={searchTerm ? 'No conversations found' : 'No conversations yet'}
            description={searchTerm
              ? 'Try searching with a different name'
              : 'Start a conversation by browsing gigs or jobs and connecting with other users'}
            action={!searchTerm && (
              <Button onClick={() => navigate('/gigs')}>Browse Gigs</Button>
            )}
          />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {displayedConversations.map(conv => {
                const otherUser = conv.participants.find(p => p._id !== user?.id);
                if (!otherUser) return null;

                const unreadCount = (conv.unreadCount && conv.unreadCount[user?.id]) || 0;
                const isUnread = unreadCount > 0;
                const isActive = onlineUsers.has(otherUser._id) || isUserActive(conv.updatedAt);

                return (
                  <li
                    key={conv._id}
                    onClick={() => handleConversationClick(conv._id)}
                    className={cn(
                      'relative flex cursor-pointer items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-muted active:bg-surface-sunken sm:px-5',
                      isUnread && 'bg-brand-50/50'
                    )}
                  >
                    {isUnread && <span className="absolute inset-y-0 left-0 w-1 bg-brand-600" aria-hidden="true" />}

                    {/* Avatar */}
                    <div className="relative shrink-0">
                      <Link to={`/profile/${otherUser?._id}`} className="block rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                        <Avatar
                          src={otherUser?.profile?.avatar}
                          name={otherUser?.name}
                          alt={otherUser?.name}
                          size="lg"
                          status={isActive ? 'online' : undefined}
                        />
                      </Link>
                      {/* Unread count badge */}
                      {isUnread && (
                        <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accent-600 px-1 text-[11px] font-bold text-white ring-2 ring-white">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <div className="mb-0.5 flex items-baseline justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <Link
                            to={`/profile/${otherUser?._id}`}
                            className={cn(
                              'truncate text-sm transition-colors hover:text-brand-700 sm:text-base',
                              isUnread ? 'font-bold text-ink' : 'font-semibold text-ink'
                            )}
                          >
                            {otherUser?.name}
                          </Link>
                          {isActive && (
                            <span className="shrink-0 text-xs font-medium text-emerald-600">
                              Active now
                            </span>
                          )}
                        </div>
                        {!isUserActive(conv.updatedAt) && (
                          <span className="shrink-0 text-xs text-ink-subtle">
                            {conv.updatedAt && formatDistanceToNow(new Date(conv.updatedAt), {
                              addSuffix: true
                            })}
                          </span>
                        )}
                      </div>
                      <p className={cn('truncate text-sm', isUnread ? 'font-medium text-ink' : 'text-ink-muted')}>
                        {conv.lastMessage?.text || 'No messages yet'}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Show More Button */}
            {hasMore && !showAll && (
              <div className="border-t border-line p-4 text-center">
                <Button variant="outline" onClick={() => setShowAll(true)}>
                  Show All ({filteredConversations.length} conversations)
                </Button>
              </div>
            )}

            {showAll && hasMore && (
              <div className="border-t border-line p-4 text-center">
                <Button variant="ghost" onClick={() => setShowAll(false)}>
                  Show Less
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </Page>
  );
}
