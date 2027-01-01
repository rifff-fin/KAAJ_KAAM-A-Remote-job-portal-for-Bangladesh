// frontend/src/components/OrdersPage.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import CancelOrderModal from './CancelOrderModal';
import Toast from './Toast';
import { MessageSquare, CheckCircle2, Clock, XCircle, Info, Package } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Page, PageHeader, SkeletonCard, Tabs } from './ui';
import { formatDistanceToNow } from 'date-fns';
import DeliveryModal from './DeliveryModal';
import OrderDetailsModal from './OrderDetailsModal';
import DeliveryRejectModal from './DeliveryRejectModal';
import PaymentModal from './PaymentModal';
import { getUser, updateStoredUser } from '../utils/auth';

export default function OrdersPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [userRole, setUserRole] = useState(null);
  const [reviewedOrders, setReviewedOrders] = useState(new Set());
  const [error, setError] = useState('');
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedOrderToCancel, setSelectedOrderToCancel] = useState(null);
  const [toast, setToast] = useState(null);

  const user = getUser();

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    const normalized =
      user.role === 'client' ? 'buyer' :
      user.role === 'freelancer' ? 'seller' :
      user.role || 'buyer';
    setUserRole(normalized);
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!user || !userRole) return;
    fetchOrders();
    fetchReviewedOrders();
    // eslint-disable-next-line
  }, [activeTab, userRole]);

const fetchOrders = async () => {
  try {
    setLoading(true);
    const params = { role: userRole };
    if (activeTab !== 'all') params.status = activeTab;

    const res = await API.get('/orders', { params });
    const incoming = res.data.orders || [];

    // Filter orders so cancelled orders only appear in 'cancelled' tab
    const filtered = activeTab === 'all'
      ? incoming.filter(o => o.status !== 'cancelled') // exclude cancelled
      : incoming;

    setOrders(filtered);
  } catch (err) {
    console.error('Error fetching orders:', err);
  } finally {
    setLoading(false);
  }
};

const fetchReviewedOrders = async () => {
  try {
    const res = await API.get('/reviews/my-reviews');
    const reviews = res.data.reviews || [];
    const reviewedOrderIds = new Set(
      reviews.map(r => {
        // Ensure we convert to string for proper comparison
        const orderId = typeof r.order === 'object' ? r.order._id : r.order;
        return String(orderId);
      })
    );
    setReviewedOrders(reviewedOrderIds);
  } catch (err) {
    console.error('Error fetching reviewed orders:', err);
  }
};


  const handleChat = (conversationId) => {
    navigate(`/chat/${conversationId}`);
  };

  const handleConfirmPayment = (order) => {
    setSelectedOrder(order);
    setShowPaymentModal(true);
  };

  const handlePaymentSuccess = (updatedOrder) => {
    // Update the order in state with the updated order data
    setOrders(prevOrders => 
      prevOrders.map(o => o._id === updatedOrder._id ? updatedOrder : o)
    );
    
    // Refresh orders in background
    fetchOrders();
  };

  const handleRejectJobApplication = async (order) => {
    if (!window.confirm('Are you sure you want to reject this application?')) {
      return;
    }

    try {
      const jobId = order.job?._id || order.job;
      await API.post(`/jobs/${jobId}/reject-application`, { 
        freelancerId: order.seller._id 
      });
      setToast({ message: 'Application rejected', type: 'success' });
      fetchOrders();
    } catch (err) {
      console.error('Reject error:', err);
      setToast({ 
        message: err?.response?.data?.message || 'Failed to reject application', 
        type: 'error' 
      });
    }
  };

  const handleCancelOrder = async (orderId, reason) => {
    try {
      await API.delete(`/orders/${orderId}`, { 
        data: { reason } 
      });
      setToast({ message: 'Order cancelled successfully', type: 'success' });
      setSelectedOrderToCancel(null);
      fetchOrders();
    } catch (err) {
      console.error('Cancel error:', err);
      setToast({ 
        message: err?.response?.data?.message || 'Failed to cancel order', 
        type: 'error' 
      });
    }
  };

  const handleAcceptOrder = async (orderId) => {
    try {
      const response = await API.post(`/orders/${orderId}/accept`);
      
      // Update the order in state immediately with the response data
      if (response.data) {
        setOrders(prevOrders => 
          prevOrders.map(o => o._id === orderId ? response.data : o)
        );
      }
      
      setToast({ message: 'Order accepted successfully! Payment deadline set for 7 days.', type: 'success' });
      
      // Refresh orders and profile in background
      fetchOrders();
      
      try {
        const profileRes = await API.get('/profile/me');
        if (profileRes.data.success && profileRes.data.user) {
          updateStoredUser(profileRes.data.user);
          window.dispatchEvent(new Event('userUpdated'));
        }
      } catch (refreshErr) {
        console.error('Error refreshing profile:', refreshErr);
      }
    } catch (err) {
      setToast({ message: err?.response?.data?.message || 'Failed to accept order', type: 'error' });
    }
  };

  const handleStatusUpdate = async (orderId, status, reason = '') => {
    try {
      const updateData = { status };
      if (reason) updateData.cancellationReason = reason;
      await API.put(`/orders/${orderId}/status`, updateData);
      fetchOrders();
      
      // Refresh orders and profile - even if these fail, status update succeeded
      try {
        await fetchOrders();
        
        const profileRes = await API.get('/profile/me');
        if (profileRes.data.success && profileRes.data.user) {
          updateStoredUser(profileRes.data.user);
          window.dispatchEvent(new Event('userUpdated'));
        }
      } catch (refreshErr) {
        console.error('Error refreshing data:', refreshErr);
        // Don't show error - status update already succeeded
      }

      setToast({ message: 'Order status updated successfully!', type: 'success' });
    } catch {
      setToast({ message: 'Failed to update order status', type: 'error' });
    }
  };

  const statusVariant = {
    pending: 'warning',
    activated: 'info',
    in_progress: 'brand',
    delivered: 'info',
    completed: 'success',
    cancelled: 'danger',
    disputed: 'warning'
  };

  const statusIcon = (status) => {
    if (status === 'completed') return <CheckCircle2 size={12} />;
    if (status === 'pending' || status === 'activated' || status === 'in_progress' || status === 'delivered') return <Clock size={12} />;
    if (status === 'cancelled') return <XCircle size={12} />;
    return null;
  };

  const orderTabs = ['all', 'pending', 'activated', 'in_progress', 'delivered', 'completed', 'cancelled'].map(tab => ({
    id: tab,
    label: tab === 'in_progress' ? 'In Progress' : tab.charAt(0).toUpperCase() + tab.slice(1),
  }));

  return (
    <Page size="md">
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Error Message */}
      {error && (
        <Alert variant="error" title="Error" className="mb-6">
          {error}
        </Alert>
      )}

      {/* Header */}
      <PageHeader
        eyebrow="Orders"
        title="My Orders"
        subtitle={userRole === 'buyer'
          ? 'Orders you placed'
          : 'Orders assigned to you'}
      />

      {/* Tabs */}
      <Tabs tabs={orderTabs} active={activeTab} onChange={setActiveTab} className="mb-6" />

      {/* Orders */}
      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading orders">
          {[0, 1, 2].map(i => <SkeletonCard key={i} lines={2} />)}
        </div>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Package size={26} />}
            title="No orders yet"
            description={userRole === 'buyer'
              ? 'Browse gigs or post a job to get started'
              : 'Wait for buyers to hire you'}
          />
        </Card>
      ) : (
          <div className="space-y-4">
            {orders.map(order => (
              <article
                key={order._id}
                className="rounded-xl border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-raised"
              >
                {/* Header */}
                <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-start">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">
                        {order.title}
                      </h3>
                      {order.job && <Badge variant="info">Job</Badge>}
                      {order.gig && <Badge variant="brand">Gig</Badge>}
                    </div>
                    <p className="font-mono text-xs text-ink-subtle">
                      Order ID: {order._id.slice(-8)}
                    </p>
                  </div>

                  <Badge
                    variant={statusVariant[order.status] || 'neutral'}
                    icon={statusIcon(order.status)}
                    size="md"
                    className="self-start uppercase tracking-wide"
                  >
                    {String(order.status).replace('_', ' ')}
                  </Badge>
                </div>

                {/* Details */}
                <dl className="mb-4 grid grid-cols-2 gap-4 rounded-lg bg-surface-muted/70 p-4 md:grid-cols-4">
                  <Detail label="Price" value={`৳${order.price}`} />
                  <Detail label="Delivery" value={`${order.deliveryDays} days`} />
                  <Detail
                    label="Due"
                    value={
                      order.dueDate && !isNaN(new Date(order.dueDate).getTime())
                        ? formatDistanceToNow(new Date(order.dueDate), {
                            addSuffix: true
                          })
                        : 'Not set'
                    }
                  />
                  <Detail
                    label={userRole === 'buyer' ? 'Seller' : 'Buyer'}
                    value={
                      userRole === 'buyer'
                        ? order.seller?.name || 'Unknown'
                        : order.buyer?.name || 'Unknown'
                    }
                  />
                </dl>

                {/* Actions */}
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    label="Details"
                    color="purple"
                    icon={<Info size={16} />}
                    onClick={() => {
                      setSelectedOrder(order);
                      setShowDetailsModal(true);
                    }}
                  />
                  <ActionButton
                    label="Chat"
                    color="blue"
                    icon={<MessageSquare size={16} />}
                    onClick={() => handleChat(order.conversationId)}
                  />
                 {/* Buyer Hire/Reject for Job Orders (pending status) */}
  {userRole === "buyer" &&
    order.status === "pending" &&
    order.job && (
      <>
        <ActionButton
          label="Hire"
          color="green"
          onClick={() => handleConfirmPayment(order)}
        />
        <ActionButton
          label="Reject"
          color="red"
          onClick={() => handleRejectJobApplication(order)}
        />
      </>
  )}

  {/* Buyer Confirm Payment for Job Orders (activated status - after hire) */}
  {userRole === "buyer" &&
    order.status === "activated" &&
    order.paymentStatus === "pending" &&
    order.job && (
      <ActionButton
        label="Confirm Payment"
        color="green"
        onClick={() => handleConfirmPayment(order)}
      />
  )}

  {/* Buyer Confirm Payment for Gig Orders (activated status) */}
  {userRole === "buyer" &&
    order.status === "activated" &&
    order.paymentStatus === "pending" &&
    order.gig && (
      <ActionButton
        label="Confirm Payment"
        color="green"
        onClick={() => handleConfirmPayment(order)}
      />
  )}

                  {/* Seller Confirm - Only for gig orders (no job), not for job applications */}
                  {userRole === 'seller' && 
                   order.status === 'pending' && 
                   !order.job && 
                   order.gig && (
                    <ActionButton
                      label="Confirm"
                      color="green"
                      onClick={() => handleAcceptOrder(order._id)}
                    />
                  )}

                  {userRole === 'seller' && order.status === 'in_progress' && (
                    <ActionButton
                      label="Deliver Order"
                      color="green"
                      onClick={() => {
                        setSelectedOrder(order);
                        setShowDeliveryModal(true);
                      }}
                    />
                  )}

                  {userRole === 'seller' && order.status === 'activated' && order.paymentStatus !== 'completed' && (
                    <ActionButton
                      label="Deliver Order"
                      color="gray"
                      disabled={true}
                    />
                  )}

                  {/* Accept/Reject Delivery Buttons (Buyer Only) */}
                  {userRole === 'buyer' && order.status === 'delivered' && order.delivery?.status === 'pending' && (
                    <>
                      <ActionButton
                        label="Accept Delivery"
                        color="green"
                        onClick={async () => {
                          try {
                            await API.post(`/orders/${order._id}/delivery/accept`);
                            setToast({ message: 'Delivery accepted successfully!', type: 'success' });
                            await fetchOrders();
                          } catch (err) {
                            setToast({ message: err?.response?.data?.message || 'Failed to accept delivery', type: 'error' });
                          }
                        }}
                      />
                      <ActionButton
                        label="Reject Delivery"
                        color="red"
                        onClick={() => {
                          setSelectedOrder(order);
                          setShowRejectModal(true);
                        }}
                      />
                    </>
                  )}

                  {/* Review Button - Shows after delivery acceptance, completion, or cancellation for both buyer and seller */}
                  {((order.status === 'delivered' && order.delivery?.status === 'accepted') || order.status === 'completed' || order.status === 'cancelled') ? (
                    (() => {
                      const orderId = String(order._id);
                      const isReviewed = reviewedOrders.has(orderId);
                      return isReviewed ? (
                        <ActionButton
                          label="Reviewed"
                          color="gray"
                          onClick={() => {
                            setError('You already reviewed this order');
                            setTimeout(() => setError(''), 3000);
                          }}
                          disabled={true}
                        />
                      ) : (
                        <ActionButton
                          label="Leave Review"
                          color="purple"
                          onClick={() => navigate(`/review/${order._id}`)}
                        />
                      );
                    })()
                  ) : null}

                  {/* Cancel Button - Hide after delivery is accepted or order is completed */}
                  {order.status !== 'completed' &&
                    order.status !== 'cancelled' &&
                    order.delivery?.status !== 'accepted' && (
                      <ActionButton
                        label="Cancel"
                        color="gray"
                        onClick={() => setSelectedOrderToCancel(order)}
                      />
                    )}
                </div>
              </article>
            ))}
          </div>
        )}

      {/* Delivery Modal */}
      {showDeliveryModal && selectedOrder && (
        <DeliveryModal
          order={selectedOrder}
          onClose={() => {
            setShowDeliveryModal(false);
            setSelectedOrder(null);
          }}
          onSuccess={fetchOrders}
        />
      )}

      {/* Order Details Modal */}
      {showDetailsModal && selectedOrder && (
        <OrderDetailsModal
          order={selectedOrder}
          onClose={() => {
            setShowDetailsModal(false);
            setSelectedOrder(null);
          }}
        />
      )}

      {/* Reject Delivery Modal */}
      {showRejectModal && selectedOrder && (
        <DeliveryRejectModal
          order={selectedOrder}
          onClose={() => {
            setShowRejectModal(false);
            setSelectedOrder(null);
          }}
          onSuccess={fetchOrders}
        />
      )}

      {/* Payment Modal */}
      {showPaymentModal && selectedOrder && (
        <PaymentModal
          isOpen={showPaymentModal}
          order={selectedOrder}
          onClose={() => {
            setShowPaymentModal(false);
            setSelectedOrder(null);
          }}
          onSuccess={handlePaymentSuccess}
          setToast={setToast}
        />
      )}

      {/* Cancel Order Modal */}
      {selectedOrderToCancel && (
        <CancelOrderModal
          order={selectedOrderToCancel}
          onClose={() => setSelectedOrderToCancel(null)}
          onConfirm={handleCancelOrder}
        />
      )}
    </Page>
  );
}

/* ------------------ SMALL COMPONENTS ------------------ */

function Detail({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-semibold text-ink">{value}</dd>
    </div>
  );
}

function ActionButton({ label, onClick, color, icon, disabled }) {
  const variants = {
    blue: 'outline',
    green: 'primary',
    purple: 'secondary',
    red: 'danger-outline',
    gray: 'ghost'
  };

  return (
    <Button
      size="sm"
      variant={variants[color] || 'outline'}
      onClick={onClick}
      disabled={disabled}
      leftIcon={icon}
    >
      {label}
    </Button>
  );
}
