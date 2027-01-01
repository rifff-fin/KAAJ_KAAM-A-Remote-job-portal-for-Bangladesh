import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, MessageCircle, Share2, Send, Image as ImageIcon, X, Pencil, Trash2, ShieldCheck, ArrowRight } from 'lucide-react';
import API from '../api';
import { getUser } from '../utils/auth';
import { errorMessage } from './auth/errors';
import { Alert, Avatar, Button, Card, EmptyState, EncryptedBadge, IconButton, Page, SkeletonCard, Textarea, cn } from './ui';

const MAX_POST_LENGTH = 10000; // same limit as the server

export default function Feed() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newPost, setNewPost] = useState({ body: '', media: [] });
  const [mediaPreview, setMediaPreview] = useState([]);
  const [commentText, setCommentText] = useState({});
  const [showComments, setShowComments] = useState({});
  const [editing, setEditing] = useState(null); // { id, body, saving, error }
  const user = getUser();

  useEffect(() => {
    fetchPosts();
  }, []);

  const fetchPosts = async () => {
    try {
      setLoading(true);
      const response = await API.get('/feed');
      setPosts(response.data.posts || []);
    } catch (err) {
      console.error('Error fetching posts:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (!newPost.body.trim() && mediaPreview.length === 0) {
      alert('Please add some content or media to your post');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('body', newPost.body);
      
      newPost.media.forEach((file) => {
        formData.append('media', file);
      });

      const response = await API.post('/feed', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setPosts([response.data.post, ...posts]);
      setNewPost({ body: '', media: [] });
      setMediaPreview([]);
    } catch (err) {
      console.error('Error creating post:', err);
      alert('Failed to create post');
    }
  };

  const handleMediaSelect = (e) => {
    const files = Array.from(e.target.files);
    setNewPost({ ...newPost, media: files });
    
    const previews = files.map(file => URL.createObjectURL(file));
    setMediaPreview(previews);
  };

  const removeMediaPreview = (index) => {
    const newMedia = [...newPost.media];
    const newPreviews = [...mediaPreview];
    
    URL.revokeObjectURL(newPreviews[index]);
    newMedia.splice(index, 1);
    newPreviews.splice(index, 1);
    
    setNewPost({ ...newPost, media: newMedia });
    setMediaPreview(newPreviews);
  };

  const handleUpvote = async (postId) => {
    try {
      const response = await API.post(`/feed/${postId}/upvote`);
      setPosts(posts.map(post => 
        post._id === postId ? response.data.post : post
      ));
    } catch (err) {
      console.error('Error upvoting post:', err);
    }
  };

  const handleDownvote = async (postId) => {
    try {
      const response = await API.post(`/feed/${postId}/downvote`);
      setPosts(posts.map(post => 
        post._id === postId ? response.data.post : post
      ));
    } catch (err) {
      console.error('Error downvoting post:', err);
    }
  };

  const handleAddComment = async (postId) => {
    const text = commentText[postId]?.trim();
    if (!text) return;

    try {
      const response = await API.post(`/feed/${postId}/comment`, { body: text });
      setPosts(posts.map(post => 
        post._id === postId ? response.data.post : post
      ));
      setCommentText({ ...commentText, [postId]: '' });
    } catch (err) {
      console.error('Error adding comment:', err);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const { id, body } = editing;
    if (!body.trim()) return;

    setEditing({ ...editing, saving: true, error: null });
    try {
      const response = await API.put(`/feed/${id}`, { body });
      setPosts((list) => list.map((post) => (post._id === id ? response.data.post : post)));
      setEditing(null);
    } catch (err) {
      console.error('Error updating post:', err);
      setEditing((current) => current && { ...current, saving: false, error: errorMessage(err, "Couldn't save your changes.") });
    }
  };

  const handleDeletePost = async (postId) => {
    if (!window.confirm('Delete this post?')) return;

    try {
      await API.delete(`/feed/${postId}`);
      setPosts(posts.filter(post => post._id !== postId));
    } catch (err) {
      console.error('Error deleting post:', err);
    }
  };

  const handleShare = async (postId) => {
    try {
      await API.post(`/feed/${postId}/share`);
      alert('Post shared!');
      fetchPosts();
    } catch (err) {
      console.error('Error sharing post:', err);
    }
  };

  const toggleComments = (postId) => {
    setShowComments({ ...showComments, [postId]: !showComments[postId] });
  };

  const isUpvoted = (post) => {
    return post.upvote?.some(id => id === user?.id || id._id === user?.id);
  };

  const isDownvoted = (post) => {
    return post.downvote?.some(id => id === user?.id || id._id === user?.id);
  };

  if (loading) {
    return (
      <Page size="sm">
        <div className="space-y-4" aria-busy="true" aria-label="Loading feed">
          <SkeletonCard lines={1} />
          <SkeletonCard lines={3} media />
          <SkeletonCard lines={2} />
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">Community</p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Feed</h1>
            </div>
            <EncryptedBadge label="Posts encrypted" />
          </div>

          {/* Create Post */}
          {user && (
            <Card padding="none">
              <form onSubmit={handleCreatePost}>
                <div className="flex gap-3 p-4">
                  <Avatar src={user?.profile?.avatar} name={user?.name} size="md" />
                  <textarea
                    value={newPost.body}
                    onChange={(e) => setNewPost({ ...newPost, body: e.target.value })}
                    placeholder="What's on your mind?"
                    aria-label="Write a post"
                    className="min-h-[3.5rem] w-full resize-none rounded-lg border-0 bg-transparent px-1 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-0"
                    rows="2"
                  />
                </div>

                {mediaPreview.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto px-4 pb-3">
                    {mediaPreview.map((preview, index) => (
                      <div key={index} className="relative shrink-0">
                        <img src={preview} alt="" className="h-20 w-20 rounded-lg object-cover ring-1 ring-line" />
                        <button
                          type="button"
                          onClick={() => removeMediaPreview(index)}
                          aria-label="Remove attachment"
                          className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white shadow ring-2 ring-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink focus-within:ring-2 focus-within:ring-brand-500">
                    <ImageIcon className="h-5 w-5 text-brand-600" />
                    Photo / video
                    <input
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      onChange={handleMediaSelect}
                      className="sr-only"
                    />
                  </label>
                  <Button type="submit" size="sm" leftIcon={<Send size={14} />}>
                    Post
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Posts */}
          {posts.length === 0 ? (
            <Card>
              <EmptyState
                icon={<MessageCircle size={26} />}
                title="No posts yet"
                description="Share an update, a portfolio piece or a question with the community."
              />
            </Card>
          ) : (
            posts.map(post => (
              <article key={post._id} className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
                {/* Post Header */}
                <div className="p-4 pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <Link to={`/profile/${post.createdBy?._id}`} className="group flex min-w-0 items-center gap-3">
                      <Avatar src={post.createdBy?.profile?.avatar} name={post.createdBy?.name} size="md" />
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-ink group-hover:text-brand-700">
                          {post.createdBy?.name || 'Unknown'}
                        </h3>
                        <p className="text-xs text-ink-subtle">
                          {new Date(post.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric'
                          })}
                        </p>
                      </div>
                    </Link>

                    {user?.id === post.createdBy?._id && (
                      <div className="flex shrink-0 items-center gap-1">
                        <IconButton
                          label="Edit post"
                          size="sm"
                          disabled={Boolean(editing?.saving)}
                          onClick={() => setEditing({ id: post._id, body: post.body || '', saving: false, error: null })}
                        >
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                        <IconButton label="Delete post" size="sm" variant="danger" onClick={() => handleDeletePost(post._id)}>
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </div>
                    )}
                  </div>

                  {/* Post Body */}
                  {editing?.id === post._id ? (
                    <form onSubmit={handleSaveEdit} className="mt-3 space-y-3">
                      {editing.error && <Alert variant="error">{editing.error}</Alert>}
                      <Textarea
                        autoFocus
                        rows={4}
                        maxLength={MAX_POST_LENGTH}
                        value={editing.body}
                        onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                        disabled={editing.saving}
                        aria-label="Edit your post"
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" disabled={editing.saving} onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          loading={editing.saving}
                          disabled={!editing.body.trim() || editing.body.trim() === post.body}
                        >
                          Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    post.body && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{post.body}</p>
                  )}
                </div>

                {/* Media */}
                {post.media && post.media.length > 0 && (
                  <div className={cn('border-y border-line bg-surface-sunken', post.media.length === 1 ? '' : 'grid grid-cols-2 gap-0.5')}>
                    {post.media.map((item, index) => (
                      <div key={index}>
                        {item.type === 'video' ? (
                          <video src={item.url} controls className="w-full" />
                        ) : (
                          <img src={item.url} alt="" className="max-h-[32rem] w-full object-cover" />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Engagement Bar */}
                <div className="flex items-center justify-between px-4 py-2 text-xs text-ink-subtle">
                  <span className="inline-flex items-center gap-1">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-white">
                      <ThumbsUp className="h-2.5 w-2.5" />
                    </span>
                    {post.upvoteCount || 0} upvotes
                  </span>
                  <span>{post.commentCount || 0} comments</span>
                </div>

                {/* Actions */}
                <div className="grid grid-cols-3 gap-1 border-t border-line px-2 py-1.5">
                  <button
                    onClick={() => handleUpvote(post._id)}
                    aria-pressed={isUpvoted(post)}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors',
                      isUpvoted(post) ? 'bg-brand-50 text-brand-700' : 'text-ink-muted hover:bg-surface-sunken hover:text-ink'
                    )}
                  >
                    <ThumbsUp className={cn('h-4 w-4', isUpvoted(post) && 'fill-brand-600/20')} />
                    Like
                  </button>

                  <button
                    onClick={() => toggleComments(post._id)}
                    aria-expanded={!!showComments[post._id]}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors',
                      showComments[post._id] ? 'bg-surface-sunken text-ink' : 'text-ink-muted hover:bg-surface-sunken hover:text-ink'
                    )}
                  >
                    <MessageCircle className="h-4 w-4" />
                    Comment
                  </button>

                  <button
                    onClick={() => handleShare(post._id)}
                    className="flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                </div>

                {/* Comments Section */}
                {showComments[post._id] && (
                  <div className="border-t border-line bg-surface-muted px-4 py-3">
                    {user && (
                      <div className="mb-3 flex items-center gap-2">
                        <Avatar src={user?.profile?.avatar} name={user?.name} size="sm" />
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={commentText[post._id] || ''}
                            onChange={(e) => setCommentText({ ...commentText, [post._id]: e.target.value })}
                            onKeyPress={(e) => e.key === 'Enter' && handleAddComment(post._id)}
                            placeholder="Write a comment..."
                            aria-label="Write a comment"
                            className="h-9 w-full rounded-full border border-line-strong bg-white pl-4 pr-10 text-sm text-ink placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                          />
                          <button
                            onClick={() => handleAddComment(post._id)}
                            aria-label="Send comment"
                            className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-brand-700 transition-colors hover:bg-brand-50"
                          >
                            <Send className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      {post.comment && post.comment.length > 0 ? (
                        post.comment.map(comment => (
                          <div key={comment._id} className="flex gap-2">
                            <Link
                              to={`/profile/${comment.createdBy?._id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 transition-opacity hover:opacity-80"
                            >
                              <Avatar src={comment.createdBy?.profile?.avatar} name={comment.createdBy?.name} size="sm" />
                            </Link>
                            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-line bg-white px-3 py-2">
                              <Link
                                to={`/profile/${comment.createdBy?._id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold text-ink transition-colors hover:text-brand-700"
                              >
                                {comment.createdBy?.name || 'Unknown'}
                              </Link>
                              <p className="mt-0.5 break-words text-sm text-ink">{comment.body}</p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="py-2 text-center text-xs text-ink-subtle">No comments yet</p>
                      )}
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {/* Sidebar */}
        <aside className="hidden space-y-4 lg:sticky lg:top-24 lg:block">
          <Card padding="sm">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <ShieldCheck size={18} />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink">Private by design</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Posts and comments are encrypted with RSA-OAEP before they are stored, and names with EC-ElGamal.
                </p>
                <Link to="/security" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800">
                  How it works <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          </Card>
          <Card padding="sm">
            <p className="text-sm font-semibold text-ink">Explore</p>
            <div className="mt-2 space-y-1">
              <Link to="/gigs" className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-ink-muted hover:bg-surface-sunken hover:text-ink">
                Browse gigs <ArrowRight size={14} />
              </Link>
              <Link to="/jobs" className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-ink-muted hover:bg-surface-sunken hover:text-ink">
                Find work <ArrowRight size={14} />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
