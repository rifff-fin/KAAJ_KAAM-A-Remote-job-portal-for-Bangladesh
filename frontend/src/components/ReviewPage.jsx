
// frontend/src/components/ReviewPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import API from '../api';
import { Star, ArrowLeft, Package, ThumbsUp, ThumbsDown, Send } from 'lucide-react';
import { getUser } from '../utils/auth';
import { Alert, Avatar, Button, Card, EmptyState, LoadingState, Page, PageHeader, Textarea, cn } from './ui';

export default function ReviewPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [reviewee, setReviewee] = useState(null);
  
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [recommendation, setRecommendation] = useState(null); // For freelancers only
  const [categories, setCategories] = useState({
    communication: 5,
    quality: 5,
    timeliness: 5,
    professionalism: 5
  });
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const user = getUser();

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    setUserRole(user.role === 'client' ? 'buyer' : user.role === 'freelancer' ? 'seller' : user.role);
  }, [user, navigate]);

  // Initialize categories based on user role
  useEffect(() => {
    if (userRole === 'seller') {
      // Freelancer reviewing a client
      setCategories({
        clientBehavior: 5,
        clearInstructions: 5,
        communication: 5,
        paymentOnTime: 5
      });
    } else if (userRole === 'buyer') {
      // Client reviewing a freelancer
      setCategories({
        communication: 5,
        quality: 5,
        timeliness: 5,
        professionalism: 5
      });
    }
    setRecommendation(null);
  }, [userRole]);

  useEffect(() => {
    if (!userRole) return;
    fetchOrderDetails();
    // eslint-disable-next-line
  }, [userRole]);

  const fetchOrderDetails = async () => {
    try {
      setLoading(true);
      const res = await API.get(`/orders/${orderId}`);
      const fetchedOrder = res.data.order || res.data; // Handle both response formats
      
      setOrder(fetchedOrder);

      // Determine who to review based on user role
      if (userRole === 'buyer') {
        setReviewee(fetchedOrder.seller);
      } else if (userRole === 'seller') {
        setReviewee(fetchedOrder.buyer);
      }
    } catch (err) {
      console.error('Error fetching order:', err);
      setError('Failed to load order');
    } finally {
      setLoading(false);
    }
  };

  const handleCategoryChange = (category, value) => {
    setCategories(prev => ({
      ...prev,
      [category]: parseInt(value)
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!comment.trim()) {
      setError('Please write a review comment');
      return;
    }

    if (comment.trim().length < 10) {
      setError('Review must be at least 10 characters');
      return;
    }

    // Freelancers must select a recommendation
    if (userRole === 'seller' && recommendation === null) {
      setError('Please select a recommendation for this client');
      return;
    }

    try {
      setSubmitting(true);
      setError('');

      const reviewData = {
        orderId,
        rating,
        comment,
        categories,
        isAnonymous
      };

      // Add recommendation for freelancer reviews
      if (userRole === 'seller') {
        reviewData.recommendation = recommendation;
      }

      await API.post('/reviews', reviewData);

      setSuccess(true);
      setTimeout(() => {
        // Add timestamp to force refresh
        navigate(`/profile/${reviewee?._id || reviewee?.id}?refresh=${Date.now()}`);
      }, 2000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Page size="sm">
        <LoadingState label="Loading order details..." />
      </Page>
    );
  }

  if (!order) {
    return (
      <Page size="sm">
        <Card>
          <EmptyState
            icon={<Package size={26} />}
            title="Order not found"
            action={<Button onClick={() => navigate('/orders')} leftIcon={<ArrowLeft size={16} />}>Back to Orders</Button>}
          />
        </Card>
      </Page>
    );
  }

  const categoryFields = userRole === 'seller'
    ? [
        { key: 'clientBehavior', label: 'Client Behavior' },
        { key: 'clearInstructions', label: 'Clear Instructions' },
        { key: 'communication', label: 'Communication' },
        { key: 'paymentOnTime', label: 'Payment on Time' }
      ]
    : [
        { key: 'communication', label: 'Communication' },
        { key: 'quality', label: 'Quality of Work' },
        { key: 'timeliness', label: 'Timeliness' },
        { key: 'professionalism', label: 'Professionalism' }
      ];

  return (
    <Page size="sm">
      {/* Header */}
      <button
        onClick={() => navigate('/orders')}
        className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-ink-muted transition-colors hover:text-brand-700"
      >
        <ArrowLeft size={16} /> Back to Orders
      </button>
      <PageHeader
        eyebrow="Review"
        title="Leave a review"
        subtitle="Share your experience with this order"
      />

      {/* Order Summary Card */}
      <Card padding="sm" className="mb-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">Order</p>
            <p className="mt-0.5 truncate font-semibold text-ink">{order.title}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">Price</p>
            <p className="mt-0.5 font-display font-bold text-ink">৳{order.price}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">
              {userRole === 'buyer' ? 'Seller' : 'Buyer'}
            </p>
            <div className="mt-1 flex items-center gap-2">
              <Avatar src={reviewee?.profile?.avatar} name={reviewee?.name || 'U'} size="xs" />
              <p className="truncate font-semibold text-ink">{reviewee?.name}</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Review Form */}
      <Card>
        <form onSubmit={handleSubmit} className="space-y-7">

          {/* Success Message */}
          {success && (
            <Alert variant="success" title="Review submitted!">Redirecting to profile...</Alert>
          )}

          {/* Error Message */}
          {error && (
            <Alert variant="error" title="Error">{error}</Alert>
          )}

          {/* Overall Rating */}
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-ink">
              Overall rating <span className="text-accent-600">*</span>
            </legend>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    aria-pressed={star === rating}
                    className="rounded-md p-0.5 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <Star
                      size={32}
                      className={star <= rating ? 'fill-amber-400 text-amber-400' : 'text-line-strong'}
                    />
                  </button>
                ))}
              </div>
              <div className="font-display text-2xl font-bold text-ink tabular-nums">{rating}.0</div>
            </div>
          </fieldset>

          {/* Category Ratings */}
          <div className="border-t border-line pt-6">
            <h3 className="mb-4 text-sm font-semibold text-ink">
              {userRole === 'seller' ? 'Rate Your Client' : 'Rate Your Service Provider'}
            </h3>
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              {categoryFields.map(({ key, label }) => (
                <div key={key}>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor={`cat-${key}`} className="text-sm text-ink-muted">{label}</label>
                    <span className="flex items-center gap-1 text-sm font-semibold text-ink tabular-nums">
                      <Star size={14} className="fill-amber-400 text-amber-400" />
                      {categories[key]}.0
                    </span>
                  </div>
                  <input
                    id={`cat-${key}`}
                    type="range"
                    min="1"
                    max="5"
                    value={categories[key]}
                    onChange={(e) => handleCategoryChange(key, e.target.value)}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-surface-sunken accent-brand-600"
                  />
                  <div className="mt-1 flex justify-between px-0.5 text-[10px] text-ink-subtle" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map(n => <span key={n}>{n}</span>)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recommendation for Freelancers */}
          {userRole === 'seller' && (
            <fieldset className="border-t border-line pt-6">
              <legend className="mb-3 text-sm font-semibold text-ink">
                Would you recommend this client? <span className="text-accent-600">*</span>
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setRecommendation(true)}
                  aria-pressed={recommendation === true}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-xl border-2 px-5 py-3 text-sm font-semibold transition-colors',
                    recommendation === true
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink'
                  )}
                >
                  <ThumbsUp size={18} /> Yes, Recommend
                </button>
                <button
                  type="button"
                  onClick={() => setRecommendation(false)}
                  aria-pressed={recommendation === false}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-xl border-2 px-5 py-3 text-sm font-semibold transition-colors',
                    recommendation === false
                      ? 'border-accent-500 bg-accent-50 text-accent-800'
                      : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink'
                  )}
                >
                  <ThumbsDown size={18} /> Don't Recommend
                </button>
              </div>
            </fieldset>
          )}

          {/* Comment */}
          <div className="border-t border-line pt-6">
            <Textarea
              label="Your review"
              required
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                setError('');
              }}
              placeholder="Tell others about your experience with this order..."
              className="resize-none"
              rows={5}
              hint={`Share specific details about your experience. ${comment.length} characters (minimum 10)`}
            />
          </div>

          {/* Anonymous Option */}
          <label htmlFor="anonymous" className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface-muted p-4">
            <input
              type="checkbox"
              id="anonymous"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-brand-600"
            />
            <span>
              <span className="block text-sm font-medium text-ink">Post this review anonymously</span>
              <span className="block text-xs text-ink-subtle">Your name won't be shown next to the review.</span>
            </span>
          </label>

          {/* Submit Buttons */}
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-6 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => navigate('/orders')}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={submitting || success} leftIcon={<Send size={16} />}>
              {submitting ? 'Submitting...' : 'Submit Review'}
            </Button>
          </div>
        </form>
      </Card>
    </Page>
  );
}
