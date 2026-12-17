import React, { useEffect, useState } from 'react';
import API from '../api';
import { getUser } from '../utils/auth';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { MessageSquare, Star, Clock, Eye, TrendingUp, Pencil, Trash2, ChevronLeft, ImageOff, ShieldCheck, Lock, ArrowRight, LogIn } from 'lucide-react';
import { Alert, Avatar, Badge, Button, Card, CardHeader, Input, Modal, Page, Skeleton, Textarea } from './ui';

export default function GigDetails() {
  const { id } = useParams();
  const [gig, setGig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [editLoading, setEditLoading] = useState(false);
  const navigate = useNavigate();
  
  const user = getUser();

  useEffect(() => {
    const fetchGigData = async () => {
      try {
        const gigRes = await API.get(`/gigs/${id}`);
        const gigData = gigRes.data;
        
        
        // Validate seller data exists
        if (!gigData.seller) {
          console.error('Gig seller data is missing!');
          alert('This gig has invalid seller information.');
          navigate('/gigs');
          return;
        }
        
        if (!gigData.seller._id) {
          console.error('Gig seller ID is missing!', gigData.seller);
          alert('This gig has invalid seller information.');
          navigate('/gigs');
          return;
        }
        
        // Fetch fresh seller data to get updated rating (optional enhancement)
        if (gigData.seller._id) {
          try {
            const sellerRes = await API.get(`/profile/${gigData.seller._id}`);
            if (sellerRes.data.user && sellerRes.data.user._id) {
              // Only merge rating if available, keep original seller data intact
              gigData.seller = {
                ...gigData.seller,
                rating: sellerRes.data.user.rating || gigData.seller.rating,
                profile: sellerRes.data.user.profile || gigData.seller.profile
              };
            }
          } catch (err) {
            console.error('Error fetching seller profile (non-critical):', err);
            // Continue with original gig seller data
          }
        }
        
        setGig(gigData);
      } catch (err) {
        console.error('Error fetching gig:', err);
        alert('Gig not found');
        navigate('/gigs');
      } finally {
        setLoading(false);
      }
    };
    
    fetchGigData();
  }, [id, navigate]);

  const handleContactSeller = async () => {
    if (!user) {
      alert('Please login to contact the seller');
      navigate('/login');
      return;
    }

    // Get user ID safely
    const currentUserId = user.id || user._id;
    const sellerId = gig?.seller?._id;
    

    // Validate IDs exist
    if (!currentUserId) {
      console.error('Current user ID is missing!', { user });
      alert('Authentication error. Please log in again.');
      navigate('/login');
      return;
    }

    if (!gig) {
      console.error('Gig data is not loaded yet!');
      alert('Please wait for the page to load completely.');
      return;
    }

    if (!gig.seller) {
      console.error('Gig seller data is missing!', { gig });
      alert('Seller information is not available. The gig may be deleted or invalid.');
      return;
    }

    if (!sellerId) {
      console.error('Seller ID is missing from seller object!', { seller: gig.seller });
      alert('Seller ID is not available. Please refresh the page.');
      return;
    }

    // Check if user is trying to message themselves
    if (String(currentUserId) === String(sellerId)) {
      alert('You cannot message yourself');
      return;
    }

    try {
      
      // Create or get conversation with seller
      const response = await API.post('/chat/conversations', {
        participantId: sellerId,
        gigId: gig._id
      });
      
      
      const conversationId = response.data._id;
      const otherUser = gig.seller;

      // Open message popup
      if (window.openMessagePopup) {
        window.openMessagePopup(conversationId, otherUser);
      } else {
        // Fallback to chat page
        navigate(`/chat/${conversationId}`);
      }
    } catch (err) {
      console.error('Error creating conversation:', err);
      console.error('Error response:', err.response?.data);
      const errorMsg = err.response?.data?.message || 'Failed to start conversation';
      alert(errorMsg);
    }
  };

  const handlePlaceOrder = async () => {
    if (!user) {
      alert('Please login to place an order');
      navigate('/login');
      return;
    }
    if (user.role !== 'buyer') {
      alert('Only buyers can place orders.');
      return;
    }
    if (gig?.seller?._id && (user._id || user.id) === gig.seller._id) {
      alert('You cannot order your own gig.');
      return;
    }

    try {
      await API.post('/orders/from-gig', { gigId: gig._id });
      navigate('/orders');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to place order';
      alert(msg);
    }
  };

  const handleEditGig = () => {
    setEditForm({
      description: gig.description,
      category: gig.category,
      price: gig.basePrice,
      deliveryTime: gig.deliveryDays,
      image: null
    });
    setShowEditModal(true);
  };

  const handleUpdateGig = async (e) => {
    e.preventDefault();
    setEditLoading(true);
    
    try {
      const data = new FormData();
      if (editForm.description) data.append('description', editForm.description);
      if (editForm.category) data.append('category', editForm.category);
      if (editForm.price) data.append('price', editForm.price);
      if (editForm.deliveryTime) data.append('deliveryTime', editForm.deliveryTime);
      if (editForm.image) data.append('image', editForm.image);

      const response = await API.put(`/gigs/${gig._id}`, data);

      alert('Gig updated successfully!');
      setGig(response.data.gig);
      setShowEditModal(false);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update gig';
      alert(msg);
    } finally {
      setEditLoading(false);
    }
  };

  const handleDeleteGig = async () => {
    if (!window.confirm('Are you sure you want to delete this gig? This action cannot be undone.')) {
      return;
    }

    try {
      await API.delete(`/gigs/${gig._id}`);
      
      alert('Gig deleted successfully');
      navigate('/seller-dashboard');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to delete gig';
      alert(msg);
    }
  };

  if (loading) return (
    <Page size="lg">
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]" aria-busy="true" aria-label="Loading gig">
        <div className="space-y-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="aspect-[16/10] w-full" rounded="xl" />
        </div>
        <Skeleton className="h-80 w-full" rounded="xl" />
      </div>
    </Page>
  );
  if (!gig) return null;

  const isOwner = user?.role === 'seller' && gig.seller?._id && String(user.id || user._id) === String(gig.seller._id);

  return (
    <Page>
      {/* Breadcrumb */}
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-ink-muted" aria-label="Breadcrumb">
        <Link to="/gigs" className="inline-flex items-center gap-1 hover:text-brand-700">
          <ChevronLeft size={16} /> Gigs
        </Link>
        {gig.category && (
          <>
            <span className="text-ink-subtle">/</span>
            <span className="truncate">{gig.category}</span>
          </>
        )}
      </nav>

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        {/* Main column */}
        <div className="min-w-0 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl">{gig.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
              <span className="flex items-center gap-2">
                <Avatar src={gig.seller?.profile?.avatar} name={gig.seller?.name} size="xs" />
                <span className="font-medium text-ink">{gig.seller?.name}</span>
              </span>
              <span className="flex items-center gap-1">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {gig.seller?.rating?.average > 0 ? (
                  <>
                    <span className="font-semibold text-ink">{gig.seller.rating.average.toFixed(1)}</span>
                    <span>({gig.seller.rating.count} reviews)</span>
                  </>
                ) : (
                  <span>No reviews yet</span>
                )}
              </span>
              {isOwner && <Badge variant="brand">This is your gig</Badge>}
            </div>
          </div>

          {/* Image Section */}
          <div className="overflow-hidden rounded-2xl border border-line bg-surface-sunken shadow-card">
            {gig.thumbnail || gig.images?.[0] ? (
              <img
                src={gig.thumbnail || gig.images[0]}
                alt={gig.title}
                className="aspect-[16/10] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand-50 to-brand-100 text-brand-400">
                <ImageOff className="h-10 w-10" />
                <span className="text-sm font-medium text-brand-700/70">No Image</span>
              </div>
            )}
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: <Eye className="h-4 w-4" />, label: 'Clicks', value: gig.stats?.views || 0 },
              { icon: <TrendingUp className="h-4 w-4" />, label: 'Orders', value: gig.stats?.orders || 0 },
              { icon: <Star className="h-4 w-4" />, label: 'Rating', value: gig.seller?.rating?.average ? gig.seller.rating.average.toFixed(1) : '0' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-line bg-white p-4 text-center shadow-card">
                <span className="mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{s.icon}</span>
                <p className="font-display text-lg font-bold text-ink tabular-nums">{s.value}</p>
                <p className="text-xs text-ink-subtle">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Description */}
          <Card>
            <CardHeader title="About this gig" />
            <p className="whitespace-pre-line leading-relaxed text-ink-muted">{gig.description}</p>
          </Card>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">Price</p>
                <p className="font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums">৳{gig.basePrice}</p>
              </div>
              {gig.category && <Badge variant="neutral">{gig.category}</Badge>}
            </div>

            <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">
              <li className="flex items-center gap-2.5 text-ink">
                <Clock className="h-4 w-4 text-brand-600" />
                Delivery: <strong className="font-semibold">{gig.deliveryDays} days</strong>
              </li>
              <li className="flex items-center gap-2.5 text-ink">
                <ShieldCheck className="h-4 w-4 text-brand-600" />
                Payment held in escrow until you approve
              </li>
              <li className="flex items-center gap-2.5 text-ink">
                <Lock className="h-4 w-4 text-brand-600" />
                Messages with the seller are encrypted
              </li>
            </ul>

            {/* Action Buttons */}
            <div className="mt-6 space-y-2.5">
              {/* Owner actions - Edit and Delete */}
              {user?.role === 'seller' && gig.seller?._id && String(user.id || user._id) === String(gig.seller._id) && (
                <>
                  <Button fullWidth size="lg" variant="outline" onClick={handleEditGig} leftIcon={<Pencil size={18} />}>
                    Edit Gig
                  </Button>
                  <Button fullWidth size="lg" variant="danger-outline" onClick={handleDeleteGig} leftIcon={<Trash2 size={18} />}>
                    Delete Gig
                  </Button>
                </>
              )}

              {/* Buyer actions */}
              {user?.role === 'buyer' && gig.seller?._id !== user.id && (
                <>
                  <Button fullWidth size="lg" onClick={handlePlaceOrder} rightIcon={<ArrowRight size={18} />}>
                    Place Your Order
                  </Button>
                  <Button fullWidth size="lg" variant="outline" onClick={handleContactSeller} leftIcon={<MessageSquare size={18} />}>
                    Contact Seller
                  </Button>
                </>
              )}

              {!user && (
                <Button fullWidth size="lg" onClick={() => navigate('/login')} leftIcon={<LogIn size={18} />}>
                  Login to Place Order
                </Button>
              )}
            </div>
          </Card>

          {/* Seller Info */}
          <Card padding="sm">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-subtle">About the seller</p>
            <div className="flex items-start gap-3">
              <Avatar
                src={gig.seller?.profile?.avatar || `https://i.pravatar.cc/60?u=${gig.seller?.name}`}
                name={gig.seller?.name}
                size="lg"
              />
              <div className="min-w-0">
                <p className="font-semibold text-ink">{gig.seller?.name}</p>
                <p className="mt-0.5 text-sm text-ink-muted line-clamp-3">{gig.seller?.profile?.bio || 'Freelancer'}</p>
                {gig.seller?._id && (
                  <Link to={`/profile/${gig.seller._id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800">
                    View profile <ArrowRight size={14} />
                  </Link>
                )}
              </div>
            </div>
          </Card>
        </aside>
      </div>

      {/* Edit Modal */}
      <Modal
        open={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit gig"
        description={gig.title}
        size="lg"
      >
        <Alert variant="warning" className="mb-5">
          <strong>Note:</strong> You can edit your gig once per week. Title and category cannot be changed.
        </Alert>

        <form onSubmit={handleUpdateGig} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Title (cannot be changed)" type="text" value={gig.title} disabled />
            <Input label="Category (cannot be changed)" type="text" value={gig.category} disabled />
          </div>

          <Textarea
            label="Description"
            rows={5}
            value={editForm.description}
            onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Price (BDT)"
              type="number"
              value={editForm.price}
              onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
              required
            />
            <Input
              label="Delivery days"
              type="number"
              value={editForm.deliveryTime}
              onChange={(e) => setEditForm({ ...editForm, deliveryTime: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="gig-edit-image" className="block text-sm font-medium text-ink">Change image (optional)</label>
            <input
              id="gig-edit-image"
              type="file"
              accept="image/*"
              onChange={(e) => setEditForm({ ...editForm, image: e.target.files[0] })}
              className="block w-full rounded-lg border border-dashed border-line-strong bg-surface-muted p-2 text-sm text-ink-muted file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setShowEditModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={editLoading}>
              {editLoading ? 'Updating...' : 'Update Gig'}
            </Button>
          </div>
        </form>
      </Modal>
    </Page>
  );
}