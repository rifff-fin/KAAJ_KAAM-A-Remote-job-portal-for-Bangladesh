import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  User, MapPin, Phone, Globe, Wallet, Star, Award, TrendingUp, Package, CheckCircle, XCircle, Edit2,
  Camera, Briefcase, Clock, Calendar, MessageSquare, Languages, GraduationCap, Building2, Flag, Ban, Share2,
  BadgeCheck, Zap, ThumbsUp, UserPlus, UserCheck, Users, Plus, ArrowRight, Copy
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import API from '../api';
import StatCard from './StatCard';
import ReviewCard from './ReviewCard';
import Toast from './Toast';
import ConfirmationModal from './ConfirmationModal';
import FinancialStats from './FinancialStats';
import { formatCurrency, formatDate, formatRating } from '../utils/formatters';
import { getUser, updateStoredUser } from '../utils/auth';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, EncryptedBadge, IconButton, Input, Modal, Page, Select, Skeleton, Tabs, Textarea, cn } from './ui';

export default function Profile() {
  const { userId } = useParams();
  const [user, setUser] = useState(null);
  const [profileUser, setProfileUser] = useState(null);
  const [isOwnProfile, setIsOwnProfile] = useState(true);
  const [gigs, setGigs] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [posts, setPosts] = useState([]);
  const [isFollowing, setIsFollowing] = useState(false);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [showShareModal, setShowShareModal] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const stored = getUser();
    if (!stored) return navigate('/login');

    setUser(stored);
    
    const viewingOwnProfile = !userId || userId === stored.id;
    setIsOwnProfile(viewingOwnProfile);
    
    if (viewingOwnProfile) {
      setProfileUser(stored);
      fetchData(stored);
      fetchProfileData();
    } else {
      fetchOtherUserProfile(userId);
    }
  }, [navigate, userId]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && profileUser) {
        fetchData(profileUser);
        if (isOwnProfile) {
          fetchProfileData();
        } else {
          fetchOtherUserProfile(profileUser._id || profileUser.id);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [profileUser, isOwnProfile]);

  const fetchProfileData = async () => {
    try {
      const res = await API.get('/profile/me');
      if (res.data.success && res.data.user) {
        const updatedUser = res.data.user;
        setUser(updatedUser);
        setProfileUser(updatedUser);
        updateStoredUser(updatedUser);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
    }
  };

  const fetchOtherUserProfile = async (otherUserId) => {
    setLoading(true);
    try {
      const res = await API.get(`/profile/${otherUserId}`);
      if (res.data.success && res.data.user) {
        setProfileUser(res.data.user);
        
        // Check if current user is following this profile
        if (user) {
          const isCurrentlyFollowing = user.following?.some(
            id => id === otherUserId || id._id === otherUserId || id.toString() === otherUserId.toString()
          ) || false;
          setIsFollowing(isCurrentlyFollowing);
        }
        
        fetchData(res.data.user);
      }
    } catch (err) {
      console.error('Error fetching other user profile:', err);
      setToast({ message: 'Failed to load profile', type: 'error' });
      setTimeout(() => navigate('/'), 2000);
    } finally {
      setLoading(false);
    }
  };

  const fetchData = async (targetUser) => {
    setLoading(true);
    try {
      const userId = targetUser.id || targetUser._id;
      
      if (targetUser.role === 'seller') {
        const gigsRes = await API.get(`/gigs?sellerId=${userId}`);
        setGigs(gigsRes.data.gigs || gigsRes.data);
      } else {
        const jobsRes = await API.get('/jobs');
        const allJobs = Array.isArray(jobsRes.data) ? jobsRes.data : jobsRes.data.jobs || [];
        setJobs(allJobs.filter(j => j.postedBy?._id === userId || j.postedBy === userId));
      }
      
      try {
        const reviewsRes = await API.get(`/reviews/user/${userId}`);
        setReviews(reviewsRes.data.reviews || []);
      } catch (err) {
        console.error('Error fetching reviews:', err);
        setReviews([]);
      }

      // Fetch user's posts
      try {
        const postsRes = await API.get(`/feed/user/${userId}`);
        setPosts(postsRes.data.posts || []);
      } catch (err) {
        console.error('Error fetching posts:', err);
        setPosts([]);
      }

      // Check if current user follows this profile
      if (!isOwnProfile && user) {
        const userId = targetUser.id || targetUser._id;
        const isCurrentlyFollowing = user.following?.some(
          id => id === userId || id._id === userId || id.toString() === userId.toString()
        ) || false;
        setIsFollowing(isCurrentlyFollowing);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartConversation = async () => {
    try {
      const res = await API.post('/chat/conversations', {
        participantId: profileUser._id || profileUser.id
      });
      navigate(`/chat/${res.data._id}`);
    } catch (err) {
      console.error('Error creating conversation:', err);
      setToast({ message: 'Failed to start conversation', type: 'error' });
    }
  };

  const handleBlockUser = async () => {
    setConfirmModal({
      title: 'Block User',
      message: 'Are you sure you want to block this user?',
      isDangerous: true,
      onConfirm: async () => {
        try {
          await API.post('/profile/block', { targetUserId: profileUser._id || profileUser.id });
          setToast({ message: 'User blocked successfully', type: 'success' });
          setConfirmModal(null);
          setTimeout(() => navigate('/'), 2000);
        } catch (err) {
          console.error('Error blocking user:', err);
          setToast({ message: err.response?.data?.message || 'Failed to block user', type: 'error' });
          setConfirmModal(null);
        }
      },
      onCancel: () => setConfirmModal(null)
    });
  };

  const handleFollowToggle = async () => {
    const targetUserId = profileUser._id || profileUser.id;
    const currentUserId = user.id || user._id;
    
    // Optimistic update - update UI immediately
    const wasFollowing = isFollowing;
    setIsFollowing(!isFollowing);
    
    // Update follower count immediately
    const updatedProfileUser = { ...profileUser };
    if (!wasFollowing) {
      // Following
      if (!updatedProfileUser.followers) updatedProfileUser.followers = [];
      updatedProfileUser.followers.push(currentUserId);
    } else {
      // Unfollowing
      if (updatedProfileUser.followers) {
        updatedProfileUser.followers = updatedProfileUser.followers.filter(
          id => id !== currentUserId && id._id !== currentUserId
        );
      }
    }
    setProfileUser(updatedProfileUser);
    
    // Update local user data immediately
    const updatedUser = { ...user };
    if (!wasFollowing) {
      if (!updatedUser.following) updatedUser.following = [];
      updatedUser.following.push(targetUserId);
    } else {
      if (updatedUser.following) {
        updatedUser.following = updatedUser.following.filter(id => id !== targetUserId);
      }
    }
    setUser(updatedUser);
    updateStoredUser(updatedUser);
    
    try {
      // Make API call in background
      if (wasFollowing) {
        await API.post(`/profile/unfollow/${targetUserId}`);
      } else {
        await API.post(`/profile/follow/${targetUserId}`);
      }
    } catch (err) {
      console.error('Error toggling follow:', err);
      
      // Don't revert if error is "already following/unfollowing" - state is correct
      const errorMsg = err.response?.data?.message || '';
      if (errorMsg.includes('already following') || errorMsg.includes('not following')) {
        // State is already correct, just return
        return;
      }
      
      // Revert on other errors
      setIsFollowing(wasFollowing);
      setProfileUser(profileUser);
      setUser(user);
      updateStoredUser(user);
      
      alert(err.response?.data?.message || 'Failed to update follow status');
    }
  };

  const handleReportUser = async () => {
    if (!reportReason.trim() || reportReason.trim().length < 10) {
      setToast({ message: 'Please provide a detailed reason (at least 10 characters)', type: 'error' });
      return;
    }
    try {
      await API.post('/profile/report', {
        targetUserId: profileUser._id || profileUser.id,
        reason: reportReason.trim()
      });
      setToast({ message: 'User reported successfully. Our team will review this report.', type: 'success' });
      setShowReportModal(false);
      setReportReason('');
    } catch (err) {
      console.error('Error reporting user:', err);
      setToast({ message: err.response?.data?.message || 'Failed to report user', type: 'error' });
    }
  };

  const handleShareProfile = () => {
    const profileUrl = `${window.location.origin}/profile/${profileUser._id || profileUser.id}`;
    navigator.clipboard.writeText(profileUrl);
    setToast({ message: 'Profile link copied to clipboard!', type: 'success' });
    setShowShareModal(false);
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setUploading(true);

    try {
      if (form.avatar) {
        const avatarData = new FormData();
        avatarData.append('avatar', form.avatar);
        
        try {
          const avatarRes = await API.put('/profile/avatar', avatarData, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
          if (avatarRes.data.success) {
          }
        } catch (err) {
          console.error('Avatar upload error:', err);
          setToast({ message: 'Failed to upload avatar: ' + (err.response?.data?.message || err.message), type: 'error' });
        }
      }

      const profileData = {
        name: form.name || user.name,
        bio: form.bio !== undefined ? form.bio : user.profile?.bio,
        location: form.location !== undefined ? form.location : user.profile?.location,
        phone: form.phone !== undefined ? form.phone : user.profile?.phone,
        website: form.website !== undefined ? form.website : user.profile?.website
      };

      if (user.role === 'seller') {
        if (form.skills !== undefined) {
          profileData.skills = typeof form.skills === 'string' 
            ? form.skills.split(',').map(s => s.trim()).filter(s => s)
            : form.skills;
        } else if (user.profile?.skills) {
          profileData.skills = user.profile.skills;
        }
        
        if (form.hourlyRate !== undefined) {
          profileData.hourlyRate = parseFloat(form.hourlyRate) || 0;
        } else if (user.profile?.hourlyRate) {
          profileData.hourlyRate = user.profile.hourlyRate;
        }

        if (form.availability) profileData.availability = form.availability;
        if (form.languages) profileData.languages = form.languages;
        if (form.experience) profileData.experience = form.experience;
        if (form.education) profileData.education = form.education;
        if (form.responseTime) profileData.responseTime = form.responseTime;
      } else {
        if (form.companyName !== undefined) profileData.companyName = form.companyName;
        if (form.industry !== undefined) profileData.industry = form.industry;
        if (form.projectPreferences) profileData.projectPreferences = form.projectPreferences;
      }

      const endpoint = user.role === 'seller' ? '/profile/seller' : '/profile/buyer';
      const res = await API.put(endpoint, profileData);
      
      if (res.data.success) {
        const profileRes = await API.get('/profile/me');
        if (profileRes.data.success && profileRes.data.user) {
          const updatedUser = profileRes.data.user;
          updateStoredUser(updatedUser);
          setUser(updatedUser);
          setProfileUser(updatedUser);
        }
        
        setEditMode(false);
        setForm({});
        setToast({ message: 'Profile updated successfully!', type: 'success' });
      }
    } catch (err) {
      console.error('Update error:', err);
      setToast({ message: err.response?.data?.message || 'Update failed', type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const getMemberSince = () => {
    if (!profileUser?.createdAt) return 'N/A';
    const date = new Date(profileUser.createdAt);
    return date.getFullYear();
  };

  const getLastActive = () => {
    if (!profileUser?.lastActive) return 'Recently';
    const now = new Date();
    const lastActive = new Date(profileUser.lastActive);
    const diffMs = now - lastActive;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMins < 1) return 'Active now';
    if (diffMins < 60) return `Active ${diffMins}m ago`;
    if (diffHours < 24) return `Active ${diffHours}h ago`;
    if (diffDays < 7) return `Active ${diffDays}d ago`;
    return 'Active weeks ago';
  };

  const getBadgeIcon = (badgeType) => {
    switch (badgeType) {
      case 'top_rated': return <Award className="w-4 h-4" />;
      case 'on_time_delivery': return <CheckCircle className="w-4 h-4" />;
      case 'great_communicator': return <MessageSquare className="w-4 h-4" />;
      case 'payment_verified': return <BadgeCheck className="w-4 h-4" />;
      case 'fast_responder': return <Zap className="w-4 h-4" />;
      case 'repeat_client': return <ThumbsUp className="w-4 h-4" />;
      default: return <Star className="w-4 h-4" />;
    }
  };

  const getBadgeName = (badgeType) => {
    return badgeType.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  };

  const filteredReviews = reviews.filter(review => {
    if (reviewFilter === 'all') return true;
    if (reviewFilter === 'positive') return review.rating >= 4;
    if (reviewFilter === 'critical') return review.rating < 4;
    return true;
  });

  const earningsData = [
    { month: 'Jan', earnings: 12000 },
    { month: 'Feb', earnings: 19000 },
    { month: 'Mar', earnings: 15000 },
    { month: 'Apr', earnings: 22000 },
    { month: 'May', earnings: 28000 },
    { month: 'Jun', earnings: 25000 },
  ];

  if (!user) return null;
  if (loading) return (
    <Page>
      <div className="space-y-6" aria-busy="true" aria-label="Loading profile">
        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
          <Skeleton className="h-32 w-full rounded-none sm:h-40" />
          <div className="flex items-end gap-4 px-6 pb-6">
            <Skeleton className="-mt-12 h-28 w-28 ring-4 ring-white" rounded="xl" />
            <div className="flex-1 space-y-2 pb-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
        </div>
        <Skeleton className="h-10 w-full" />
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" rounded="xl" />)}
        </div>
      </div>
    </Page>
  );

  if (!profileUser) return (
    <Page size="sm">
      <Card>
        <EmptyState
          icon={<User size={26} />}
          title="Profile not available"
          description="We could not load this profile. It may not exist, or you may need to sign in again."
        />
      </Card>
    </Page>
  );

  const profileTabs = [
    { id: 'overview', label: 'Overview', icon: <User size={16} /> },
    { id: 'posts', label: 'Posts', icon: <MessageSquare size={16} />, count: posts.length },
    { id: 'portfolio', label: 'Portfolio', icon: <Briefcase size={16} /> },
    { id: 'reviews', label: 'Reviews', icon: <Star size={16} />, count: reviews.length },
    { id: 'stats', label: 'Stats', icon: <TrendingUp size={16} /> },
  ];

  const jobStatusVariant = (status) =>
    ({ open: 'success', 'in-progress': 'info', completed: 'neutral' }[status] || 'neutral');

  const availabilityDot =
    profileUser.profile?.availability === 'available' ? 'bg-emerald-500' :
    profileUser.profile?.availability === 'part-time' ? 'bg-amber-500' :
    'bg-accent-500';

  return (
    <Page>
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <ConfirmationModal
          title={confirmModal.title}
          message={confirmModal.message}
          isDangerous={confirmModal.isDangerous}
          onConfirm={confirmModal.onConfirm}
          onCancel={confirmModal.onCancel}
        />
      )}

      {/* Profile Header */}
      <section className="mb-6 overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="relative h-28 bg-brand-700 sm:h-36">
          <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.18)_1px,transparent_1px)] [background-size:18px_18px]" aria-hidden="true" />
          <div className="absolute -bottom-16 -right-10 h-48 w-48 rounded-full bg-brand-500/40 blur-3xl" aria-hidden="true" />
        </div>

        <div className="relative px-5 pb-6 sm:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
              <div className="group relative -mt-14 w-fit sm:-mt-16">
                <Avatar
                  src={profileUser?.profile?.avatar}
                  name={profileUser?.name}
                  size="3xl"
                  square
                  imgClassName="!h-28 !w-28 sm:!h-32 sm:!w-32 ring-4 !ring-white shadow-raised"
                />
                {editMode && isOwnProfile && (
                  <label className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-ink/55 text-xs font-medium text-white opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                    <Camera className="h-6 w-6" />
                    Change
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={e => setForm({ ...form, avatar: e.target.files[0] })}
                    />
                  </label>
                )}
              </div>

              <div className="min-w-0 flex-1 sm:pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    <Link to={`/profile/${profileUser?.id || profileUser?._id}`} className="transition-colors hover:text-brand-700">
                      {profileUser?.name}
                    </Link>
                  </h1>
                  {profileUser?.isVerified && (
                    <BadgeCheck className="h-6 w-6 text-brand-600" title="Verified Email" aria-label="Verified email" />
                  )}
                  <Badge variant={profileUser?.role === 'seller' ? 'brand' : 'neutral'} size="md">
                    {profileUser?.role === 'seller' ? 'Freelancer' : 'Client'}
                  </Badge>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-ink-subtle" />
                    {profileUser?.profile?.location || 'Bangladesh'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-ink-subtle" />
                    Member since {getMemberSince()}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-ink-subtle" />
                    {getLastActive()}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                  <span className="text-ink-muted"><strong className="font-semibold text-ink tabular-nums">{profileUser?.followers?.length || 0}</strong> Followers</span>
                  <span className="text-ink-muted"><strong className="font-semibold text-ink tabular-nums">{profileUser?.following?.length || 0}</strong> Following</span>
                  {profileUser?.role === 'seller' && (
                    <span className="flex items-center gap-1.5">
                      <span className="flex items-center gap-0.5" aria-hidden="true">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              'h-4 w-4',
                              i < Math.round(profileUser.rating?.average || 0)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-line-strong'
                            )}
                          />
                        ))}
                      </span>
                      <span className="font-semibold text-ink">
                        {formatRating(profileUser.rating?.average || 0)}
                      </span>
                      <span className="text-ink-subtle">({profileUser.rating?.count || 0} reviews)</span>
                    </span>
                  )}
                </div>

                {/* Badges */}
                {profileUser?.badges && profileUser.badges.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {profileUser.badges.map((badge, idx) => (
                      <span key={idx} title={getBadgeName(badge.type)}>
                        <Badge variant="warning" size="md" icon={getBadgeIcon(badge.type)}>
                          {getBadgeName(badge.type)}
                        </Badge>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 md:pb-1">
              {isOwnProfile ? (
                <Button
                  variant={editMode ? 'outline' : 'primary'}
                  onClick={() => setEditMode(!editMode)}
                  leftIcon={editMode ? <XCircle size={16} /> : <Edit2 size={16} />}
                >
                  {editMode ? 'Cancel' : 'Edit Profile'}
                </Button>
              ) : (
                <>
                  <Button
                    variant={isFollowing ? 'outline' : 'primary'}
                    onClick={handleFollowToggle}
                    leftIcon={isFollowing ? <UserCheck size={16} /> : <UserPlus size={16} />}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </Button>
                  <Button variant="outline" onClick={handleStartConversation} leftIcon={<MessageSquare size={16} />}>
                    Message
                  </Button>
                  <IconButton label="Share Profile" variant="outline" onClick={() => setShowShareModal(true)}>
                    <Share2 size={18} />
                  </IconButton>
                  <IconButton label="Report User" variant="outline" onClick={() => setShowReportModal(true)}>
                    <Flag size={18} />
                  </IconButton>
                  <IconButton label="Block User" variant="outline" className="text-accent-600 hover:bg-accent-50 hover:text-accent-700" onClick={handleBlockUser}>
                    <Ban size={18} />
                  </IconButton>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Edit Form */}
      {editMode && (
        <Card className="mb-6">
          <CardHeader
            icon={<Edit2 size={18} />}
            title="Edit profile"
            subtitle="Name, contact details and bio are encrypted before they are saved."
            action={<EncryptedBadge />}
          />
          <form onSubmit={handleUpdate} className="grid gap-5 md:grid-cols-2">
            <Input
              label="Display name"
              type="text"
              placeholder="Your name"
              defaultValue={user.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
            />
            <Input
              label="Location"
              type="text"
              placeholder="City, Country"
              defaultValue={user.profile?.location || ''}
              onChange={e => setForm({ ...form, location: e.target.value })}
              leftIcon={<MapPin size={16} />}
            />
            <Input
              label="Phone"
              type="tel"
              placeholder="+880 1XXX-XXXXXX"
              defaultValue={user.profile?.phone || ''}
              onChange={e => setForm({ ...form, phone: e.target.value })}
              leftIcon={<Phone size={16} />}
            />
            <Input
              label="Website"
              type="url"
              placeholder="https://yourwebsite.com"
              defaultValue={user.profile?.website || ''}
              onChange={e => setForm({ ...form, website: e.target.value })}
              leftIcon={<Globe size={16} />}
            />

            {user.role === 'seller' ? (
              <>
                <Input
                  label="Hourly rate (৳)"
                  type="number"
                  placeholder="500"
                  defaultValue={user.profile?.hourlyRate || ''}
                  onChange={e => setForm({ ...form, hourlyRate: e.target.value })}
                  leftIcon={<span className="text-sm font-semibold">৳</span>}
                />
                <Select
                  label="Availability"
                  defaultValue={user.profile?.availability || 'available'}
                  onChange={e => setForm({ ...form, availability: e.target.value })}
                >
                  <option value="available">Available Now</option>
                  <option value="unavailable">Busy</option>
                  <option value="part-time">Part-time</option>
                </Select>
                <Input
                  label="Response time"
                  type="text"
                  placeholder="e.g., Within 2 hours"
                  defaultValue={user.profile?.responseTime || ''}
                  onChange={e => setForm({ ...form, responseTime: e.target.value })}
                  leftIcon={<Clock size={16} />}
                />
              </>
            ) : (
              <>
                <Input
                  label="Company name"
                  type="text"
                  placeholder="Your company"
                  defaultValue={user.profile?.companyName || ''}
                  onChange={e => setForm({ ...form, companyName: e.target.value })}
                  leftIcon={<Building2 size={16} />}
                />
                <Input
                  label="Industry"
                  type="text"
                  placeholder="e.g., Technology, Healthcare"
                  defaultValue={user.profile?.industry || ''}
                  onChange={e => setForm({ ...form, industry: e.target.value })}
                />
              </>
            )}

            <Textarea
              wrapperClassName="md:col-span-2"
              label="Bio"
              placeholder="Tell us about yourself..."
              defaultValue={user.profile?.bio || ''}
              onChange={e => setForm({ ...form, bio: e.target.value })}
              rows={4}
            />

            {user.role === 'seller' && (
              <Input
                wrapperClassName="md:col-span-2"
                label="Skills (comma separated)"
                type="text"
                placeholder="React, Node.js, MongoDB"
                defaultValue={user.profile?.skills?.join(', ') || ''}
                onChange={e => setForm({ ...form, skills: e.target.value })}
              />
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end md:col-span-2">
              <Button variant="outline" onClick={() => setEditMode(!editMode)}>Cancel</Button>
              <Button type="submit" loading={uploading} leftIcon={<CheckCircle size={16} />}>
                {uploading ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Tabs */}
      <Tabs className="mb-6" tabs={profileTabs} active={activeTab} onChange={setActiveTab} />

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Financial Stats - Only for own profile */}
          {isOwnProfile && (
            <FinancialStats
              isOwnProfile={isOwnProfile}
              userRole={profileUser.role}
            />
          )}

          {/* Stats Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Package}
              label="Total Orders"
              value={profileUser.stats?.totalOrders || 0}
              color="blue"
            />
            <StatCard
              icon={CheckCircle}
              label="Completed"
              value={profileUser.stats?.completedOrders || 0}
              color="green"
            />
            <StatCard
              icon={Wallet}
              label={profileUser.role === 'seller' ? 'Total Earnings' : 'Total Spent'}
              value={formatCurrency(
                profileUser.role === 'seller'
                  ? (profileUser.stats?.totalEarnings || 0)
                  : (profileUser.stats?.totalSpending || 0)
              )}
              color="purple"
            />
            <StatCard
              icon={Star}
              label="Average Rating"
              value={formatRating(profileUser.rating?.average || 0)}
              color="orange"
            />
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-6">
              {/* About Section */}
              <Card>
                <CardHeader title="About" />
                <p className="whitespace-pre-line leading-relaxed text-ink-muted">
                  {profileUser.profile?.bio || 'No bio added yet.'}
                </p>

                {/* Skills */}
                {profileUser.role === 'seller' && profileUser.profile?.skills && profileUser.profile.skills.length > 0 && (
                  <div className="mt-6 border-t border-line pt-5">
                    <SectionTitle>Skills</SectionTitle>
                    <div className="flex flex-wrap gap-2">
                      {profileUser.profile.skills.map((skill, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-inset ring-brand-100"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Card>

              {/* Experience */}
              {profileUser.profile?.experience && profileUser.profile.experience.length > 0 && (
                <Card>
                  <CardHeader icon={<Briefcase size={18} />} title="Experience" />
                  <ol className="space-y-5">
                    {profileUser.profile.experience.map((exp, idx) => (
                      <li key={idx} className="relative border-l-2 border-brand-200 pl-4">
                        <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-brand-600" aria-hidden="true" />
                        <h4 className="font-semibold text-ink">{exp.title}</h4>
                        <p className="text-sm text-ink-muted">{exp.company} · {exp.type === 'freelance' ? 'Freelance' : 'Company'}</p>
                        <p className="mt-0.5 text-xs text-ink-subtle">
                          {exp.startDate && new Date(exp.startDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} - {exp.current ? 'Present' : exp.endDate && new Date(exp.endDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                        </p>
                        {exp.description && <p className="mt-2 text-sm text-ink-muted">{exp.description}</p>}
                      </li>
                    ))}
                  </ol>
                </Card>
              )}

              {/* Education */}
              {profileUser.profile?.education && profileUser.profile.education.length > 0 && (
                <Card>
                  <CardHeader icon={<GraduationCap size={18} />} title="Education" />
                  <div className="space-y-3">
                    {profileUser.profile.education.map((edu, idx) => (
                      <div key={idx} className="rounded-lg border border-line bg-surface-muted p-4">
                        <h4 className="font-semibold text-ink">{edu.degree}</h4>
                        <p className="text-sm text-ink-muted">{edu.institute}</p>
                        {edu.year && <p className="mt-1 text-xs text-ink-subtle">{edu.year}</p>}
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Hiring History (Client) */}
              {profileUser.role === 'buyer' && (
                <Card>
                  <CardHeader icon={<Users size={18} />} title="Hiring history" />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <InfoTile label="Total Freelancers Hired" value={profileUser.stats?.totalFreelancersHired || 0} />
                    <InfoTile label="Repeat Hires" value={profileUser.stats?.repeatHires || 0} />
                    <InfoTile
                      label="Avg Payment Time"
                      value={profileUser.stats?.avgPaymentTime ? `${Math.round(profileUser.stats.avgPaymentTime / 24)}d` : 'N/A'}
                    />
                  </div>
                </Card>
              )}
            </div>

            {/* Side column */}
            <div className="space-y-6">
              {/* Work Availability (Seller) */}
              {profileUser.role === 'seller' && (
                <Card padding="sm">
                  <SectionTitle>Work availability</SectionTitle>
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className={cn('h-2.5 w-2.5 rounded-full', availabilityDot)} aria-hidden="true" />
                      <div>
                        <p className="text-xs text-ink-subtle">Status</p>
                        <p className="text-sm font-medium capitalize text-ink">
                          {profileUser.profile?.availability === 'available' ? 'Available Now' :
                           profileUser.profile?.availability === 'part-time' ? 'Part-time' :
                           'Busy'}
                        </p>
                      </div>
                    </div>
                    {profileUser.profile?.responseTime && (
                      <div className="flex items-center gap-3">
                        <Clock className="h-4 w-4 text-brand-600" />
                        <div>
                          <p className="text-xs text-ink-subtle">Response Time</p>
                          <p className="text-sm font-medium text-ink">{profileUser.profile.responseTime}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {/* Contact Info */}
              <Card padding="sm">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">Contact information</p>
                  <EncryptedBadge />
                </div>
                <div className="space-y-3">
                  {profileUser.profile?.phone && (
                    <ContactRow icon={<Phone className="h-4 w-4" />} label="Phone">
                      {profileUser.profile.phone}
                    </ContactRow>
                  )}
                  {profileUser.profile?.website && (
                    <ContactRow icon={<Globe className="h-4 w-4" />} label="Website">
                      <a
                        href={profileUser.profile.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all font-medium text-brand-700 hover:underline"
                      >
                        {profileUser.profile.website}
                      </a>
                    </ContactRow>
                  )}
                  {profileUser.profile?.hourlyRate && (
                    <ContactRow icon={<Wallet className="h-4 w-4" />} label="Hourly Rate">
                      {formatCurrency(profileUser.profile.hourlyRate)}/hr
                    </ContactRow>
                  )}
                  {!profileUser.profile?.phone && !profileUser.profile?.website && !profileUser.profile?.hourlyRate && (
                    <p className="text-sm text-ink-subtle">No contact details shared.</p>
                  )}
                </div>
              </Card>

              {/* Languages */}
              {profileUser.profile?.languages && profileUser.profile.languages.length > 0 && (
                <Card padding="sm">
                  <SectionTitle icon={<Languages className="h-4 w-4" />}>Languages</SectionTitle>
                  <div className="divide-y divide-line">
                    {profileUser.profile.languages.map((lang, idx) => (
                      <div key={idx} className="flex items-center justify-between py-2 text-sm">
                        <span className="font-medium text-ink">{lang.name}</span>
                        <span className="capitalize text-ink-subtle">{lang.proficiency}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Company Info (Client) */}
              {profileUser.role === 'buyer' && (profileUser.profile?.companyName || profileUser.profile?.industry) && (
                <Card padding="sm">
                  <SectionTitle icon={<Building2 className="h-4 w-4" />}>Company information</SectionTitle>
                  <div className="space-y-3">
                    {profileUser.profile.companyName && (
                      <ContactRow icon={<Building2 className="h-4 w-4" />} label="Company Name">
                        {profileUser.profile.companyName}
                      </ContactRow>
                    )}
                    {profileUser.profile.industry && (
                      <ContactRow icon={<Briefcase className="h-4 w-4" />} label="Industry">
                        {profileUser.profile.industry}
                      </ContactRow>
                    )}
                  </div>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Posts Tab */}
      {activeTab === 'posts' && (
        <div className="mx-auto max-w-3xl">
          {posts.length === 0 ? (
            <Card>
              <EmptyState
                icon={<MessageSquare size={26} />}
                title="No posts yet"
                action={isOwnProfile && (
                  <Button as={Link} to="/feed" variant="secondary">Create your first post</Button>
                )}
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {posts.map(post => (
                <article key={post._id} className="rounded-xl border border-line bg-white p-4 shadow-card">
                  <div className="flex items-start gap-3">
                    <Avatar src={profileUser?.profile?.avatar} name={profileUser?.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-sm font-semibold text-ink">{profileUser?.name}</h4>
                        <span className="shrink-0 text-xs text-ink-subtle">
                          {new Date(post.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric'
                          })}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">{post.body}</p>

                      {post.media && post.media.length > 0 && (
                        <div className={cn('mt-3 overflow-hidden rounded-lg', post.media.length === 1 ? '' : 'grid grid-cols-2 gap-1')}>
                          {post.media.map((item, index) => (
                            <div key={index}>
                              {item.type === 'video' ? (
                                <video src={item.url} controls className="w-full rounded-lg" />
                              ) : (
                                <img src={item.url} alt="" className="w-full rounded-lg" />
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex items-center gap-4 text-xs text-ink-subtle">
                        <span className="flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5" /> {post.upvoteCount || 0} likes</span>
                        <span className="flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" /> {post.commentCount || 0} comments</span>
                        <span className="flex items-center gap-1"><Share2 className="h-3.5 w-3.5" /> {post.share || 0} shares</span>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Portfolio Tab */}
      {activeTab === 'portfolio' && (
        <div>
          {profileUser.role === 'seller' ? (
            <>
              <div className="mb-5 flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-ink">My Gigs <span className="text-ink-subtle">({gigs.length})</span></h3>
                {isOwnProfile && (
                  <Button as={Link} to="/create-gig" size="sm" leftIcon={<Plus size={16} />}>
                    Create New Gig
                  </Button>
                )}
              </div>

              {gigs.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<Briefcase size={26} />}
                    title="No gigs yet"
                    action={isOwnProfile && (
                      <Button as={Link} to="/create-gig" leftIcon={<Plus size={16} />}>
                        Create Your First Gig
                      </Button>
                    )}
                  />
                </Card>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {gigs.map(gig => (
                    <div key={gig._id} className="group overflow-hidden rounded-xl border border-line bg-white shadow-card transition-all hover:border-line-strong hover:shadow-raised">
                      {gig.image ? (
                        <img src={gig.image} alt={gig.title} className="aspect-[16/10] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[16/10] w-full items-center justify-center bg-gradient-to-br from-brand-50 to-brand-100">
                          <Briefcase className="h-10 w-10 text-brand-300" />
                        </div>
                      )}
                      <div className="p-4">
                        <h4 className="mb-1 font-semibold leading-snug text-ink line-clamp-2">{gig.title}</h4>
                        <p className="mb-3 font-display font-bold text-ink">{formatCurrency(gig.price)}</p>
                        <Button as={Link} to={`/gig/${gig._id}`} variant="secondary" size="sm" fullWidth>
                          View Details
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mb-5 flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-ink">Posted Jobs <span className="text-ink-subtle">({jobs.length})</span></h3>
                {isOwnProfile && (
                  <Button as={Link} to="/post-job" size="sm" leftIcon={<Plus size={16} />}>
                    Post New Job
                  </Button>
                )}
              </div>

              {jobs.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<Briefcase size={26} />}
                    title="No jobs posted yet"
                    action={isOwnProfile && (
                      <Button as={Link} to="/post-job" leftIcon={<Plus size={16} />}>
                        Post Your First Job
                      </Button>
                    )}
                  />
                </Card>
              ) : (
                <div className="space-y-3">
                  {jobs.map(job => (
                    <div key={job._id} className="rounded-xl border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-raised">
                      <div className="mb-2 flex items-start justify-between gap-3">
                        <h4 className="font-semibold text-ink">{job.title}</h4>
                        <Badge variant={jobStatusVariant(job.status)} dot className="capitalize">
                          {job.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                        <span className="flex items-center gap-1 font-semibold text-ink">
                          <Wallet className="h-4 w-4 text-ink-subtle" />
                          {formatCurrency(job.budget)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-4 w-4 text-ink-subtle" />
                          {formatDate(job.deadline)}
                        </span>
                      </div>
                      {isOwnProfile && (
                        <Link
                          to="/client-dashboard"
                          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
                        >
                          View Applications <ArrowRight size={14} />
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Reviews Tab */}
      {activeTab === 'reviews' && (
        <div className="mx-auto max-w-3xl">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-lg font-semibold text-ink">
              Reviews <span className="text-ink-subtle">({reviews.length})</span>
            </h3>
            <div className="inline-flex rounded-lg border border-line bg-white p-1 shadow-sm" role="group" aria-label="Filter reviews">
              {[
                { id: 'all', label: 'All' },
                { id: 'positive', label: 'Positive' },
                { id: 'critical', label: 'Critical' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setReviewFilter(f.id)}
                  aria-pressed={reviewFilter === f.id}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    reviewFilter === f.id ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-muted hover:bg-surface-sunken hover:text-ink'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredReviews.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Star size={26} />}
                title={`No reviews ${reviewFilter !== 'all' ? `(${reviewFilter})` : ''} yet`}
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredReviews.map(review => (
                <ReviewCard key={review._id} review={review} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stats Tab */}
      {activeTab === 'stats' && (
        <div className="space-y-6">
          {profileUser.role === 'seller' && (
            <Card>
              <CardHeader icon={<TrendingUp size={18} />} title="Earnings overview" />
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={earningsData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3E7E1" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: '#7A8981', fontSize: 12 }} axisLine={{ stroke: '#E3E7E1' }} tickLine={false} />
                  <YAxis tick={{ fill: '#7A8981', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E3E7E1', boxShadow: '0 4px 12px rgba(20,32,26,0.08)' }} />
                  <Line type="monotone" dataKey="earnings" stroke="#006A4E" strokeWidth={2.5} dot={{ r: 3, fill: '#006A4E' }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader icon={<Star size={18} />} title="Rating breakdown" />
              <div className="space-y-4">
                {(profileUser.role === 'seller'
                  ? ['communication', 'quality', 'timeliness', 'professionalism']
                  : ['clientBehavior', 'clearInstructions', 'communication', 'paymentOnTime']
                ).map((metric) => (
                  <div key={metric}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="capitalize text-ink-muted">
                        {metric === 'clientBehavior' ? 'Client Behavior' :
                         metric === 'clearInstructions' ? 'Clear Instructions' :
                         metric === 'paymentOnTime' ? 'Payment On Time' :
                         metric}
                      </span>
                      <span className="font-semibold text-ink tabular-nums">
                        {formatRating(profileUser.rating?.breakdown?.[metric] || 0)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className="h-2 rounded-full bg-brand-600"
                        style={{ width: `${((profileUser.rating?.breakdown?.[metric] || 0) / 5) * 100}%` }}
                      ></div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader icon={<Package size={18} />} title="Order statistics" />
              <dl className="divide-y divide-line text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-ink-muted">Completion Rate</dt>
                  <dd className="font-semibold text-emerald-700 tabular-nums">
                    {profileUser.stats?.totalOrders > 0
                      ? Math.round((profileUser.stats.completedOrders / profileUser.stats.totalOrders) * 100)
                      : 0}%
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-ink-muted">Total Orders</dt>
                  <dd className="font-semibold text-ink tabular-nums">{profileUser.stats?.totalOrders || 0}</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-ink-muted">Cancelled Orders</dt>
                  <dd className="font-semibold text-accent-700 tabular-nums">{profileUser.stats?.cancelledOrders || 0}</dd>
                </div>
                {profileUser.stats?.avgDeliveryTime && (
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-ink-muted">Avg Delivery Time</dt>
                    <dd className="font-semibold text-ink tabular-nums">
                      {Math.round(profileUser.stats.avgDeliveryTime / 24)}d
                    </dd>
                  </div>
                )}
                {profileUser.stats?.repeatClients !== undefined && (
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-ink-muted">Repeat Clients</dt>
                    <dd className="font-semibold text-ink tabular-nums">{profileUser.stats.repeatClients}%</dd>
                  </div>
                )}
              </dl>
            </Card>
          </div>
        </div>
      )}

      {/* Share Modal */}
      <Modal
        open={showShareModal}
        onClose={() => setShowShareModal(false)}
        title="Share profile"
        description="Copy the link below to share this profile."
        size="sm"
        footer={<Button variant="outline" onClick={() => setShowShareModal(false)}>Close</Button>}
      >
        <div className="flex gap-2">
          <Input
            wrapperClassName="flex-1"
            aria-label="Profile link"
            type="text"
            readOnly
            value={`${window.location.origin}/profile/${profileUser._id || profileUser.id}`}
            className="bg-surface-muted font-mono text-xs"
          />
          <Button onClick={handleShareProfile} leftIcon={<Copy size={16} />}>
            Copy
          </Button>
        </div>
      </Modal>

      {/* Report Modal */}
      <Modal
        open={showReportModal}
        onClose={() => {
          setShowReportModal(false);
          setReportReason('');
        }}
        title="Report user"
        description="Please provide a detailed reason for reporting this user."
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setShowReportModal(false);
                setReportReason('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleReportUser}
              disabled={reportReason.trim().length < 10}
              leftIcon={<Flag size={16} />}
            >
              Submit Report
            </Button>
          </>
        }
      >
        <Textarea
          aria-label="Reason for report"
          value={reportReason}
          onChange={e => setReportReason(e.target.value)}
          placeholder="Describe the issue... (minimum 10 characters)"
          rows={4}
          hint={`${reportReason.trim().length}/10 characters minimum`}
        />
      </Modal>
    </Page>
  );
}

function SectionTitle({ icon, children }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
      {icon && <span className="text-brand-600">{icon}</span>}
      {children}
    </h3>
  );
}

function InfoTile({ label, value }) {
  return (
    <div className="rounded-lg border border-line bg-surface-muted p-4">
      <p className="text-xs text-ink-subtle">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">{value}</p>
    </div>
  );
}

function ContactRow({ icon, label, children }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-ink-subtle">{label}</p>
        <div className="text-sm font-medium text-ink">{children}</div>
      </div>
    </div>
  );
}
