import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Briefcase, TrendingUp, Star, MousePointerClick, Edit, Trash2, Package, Clock, CheckCircle, XCircle, Eye, ArrowRight } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import API from '../api';
import StatCard from './StatCard';
import ApplyJobModal from './ApplyJobModal';
import { formatCurrency, formatDate } from '../utils/formatters';
import { getUser } from '../utils/auth';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, IconButton, Input, Modal, Page, PageHeader, Skeleton, Tabs, Textarea } from './ui';

export default function SellerDashboard() {
  const [gigs, setGigs] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [orderFilter, setOrderFilter] = useState('all');
  const [selectedJob, setSelectedJob] = useState(null);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingGig, setEditingGig] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editLoading, setEditLoading] = useState(false);
  const navigate = useNavigate();
  const user = getUser();

  useEffect(() => {
    if (!user || user.role !== 'seller') {
      navigate('/');
      return;
    }

    fetchData();
  }, [user, navigate]);

  const fetchData = async () => {
    try {
      // Fetch gigs
      const gigsRes = await API.get('/gigs/my');
      setGigs(gigsRes.data);
      
      // Fetch all jobs for freelancers
      const jobsRes = await API.get('/jobs');
      setJobs(jobsRes.data);
      
      // Fetch orders
      const ordersRes = await API.get('/orders', { params: { role: 'seller' } });
      const sellerOrders = ordersRes.data.orders || [];
      setOrders(sellerOrders);
      
      // Calculate stats
      const totalViews = gigsRes.data.reduce((sum, g) => sum + (g.stats?.views || 0), 0);
      const totalOrders = sellerOrders.length;
      setStats({
        totalGigs: gigsRes.data.length,
        totalJobs: jobsRes.data.filter(j => j.status === 'open').length,
        totalViews,
        totalOrders,
        avgRating: user.rating?.average || 0,
        pendingOrders: sellerOrders.filter(o => o.status === 'pending').length,
        activeOrders: sellerOrders.filter(o => o.status === 'active').length,
        completedOrders: sellerOrders.filter(o => o.status === 'completed').length
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleApplyJob = (job) => {
    setSelectedJob(job);
    setShowApplyModal(true);
  };

  const handleEditGig = (gig) => {
    setEditingGig(gig);
    setEditForm({
      description: gig.description,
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
      if (editForm.price) data.append('price', editForm.price);
      if (editForm.deliveryTime) data.append('deliveryTime', editForm.deliveryTime);
      if (editForm.image) data.append('image', editForm.image);

      const response = await API.put(`/gigs/${editingGig._id}`, data);

      alert('Gig updated successfully!');
      setShowEditModal(false);
      fetchData(); // Refresh data
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update gig';
      alert(msg);
    } finally {
      setEditLoading(false);
    }
  };

  const handleDeleteGig = async (gigId) => {
    if (!window.confirm('Are you sure you want to delete this gig? This action cannot be undone.')) {
      return;
    }

    try {
      await API.delete(`/gigs/${gigId}`);

      alert('Gig deleted successfully');
      fetchData(); // Refresh data
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to delete gig';
      alert(msg);
    }
  };

  const filteredOrders = orderFilter === 'all' 
    ? orders 
    : orders.filter(order => order.status === orderFilter);

  // Orders received on each of the last 7 days
  const chartData = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - i));
    return {
      name: day.toLocaleDateString('en-US', { weekday: 'short' }),
      orders: orders.filter(o => new Date(o.createdAt).toDateString() === day.toDateString()).length
    };
  });

  if (!user || user.role !== 'seller') return null;

  const orderStatusVariant = (status) =>
    ({ pending: 'warning', active: 'info', activated: 'info', in_progress: 'brand', delivered: 'info', completed: 'success', cancelled: 'danger', disputed: 'warning' })[status] || 'neutral';

  const orderTabs = [
    { key: 'all', label: 'All', icon: Package },
    { key: 'pending', label: 'Pending', icon: Clock },
    { key: 'active', label: 'Active', icon: TrendingUp },
    { key: 'completed', label: 'Completed', icon: CheckCircle },
    { key: 'cancelled', label: 'Cancelled', icon: XCircle }
  ].map(({ key, label, icon: Icon }) => ({
    id: key,
    label,
    icon: <Icon className="h-4 w-4" />,
    count: key !== 'all' && stats
      ? (key === 'pending' ? stats.pendingOrders :
         key === 'active' ? stats.activeOrders :
         key === 'completed' ? stats.completedOrders :
         orders.filter(o => o.status === key).length)
      : undefined,
  }));

  return (
    <Page>
      <PageHeader
        eyebrow="Freelancer"
        title="Freelancer Dashboard"
        subtitle="Manage your gigs and browse available jobs"
        actions={
          <>
            <Button as={Link} to="/jobs" variant="outline" leftIcon={<Briefcase className="h-4 w-4" />}>
              Browse Jobs
            </Button>
            <Button as={Link} to="/create-gig" leftIcon={<Plus className="h-4 w-4" />}>
              Create Gig
            </Button>
          </>
        }
      />

      {/* Stats Grid */}
      {stats ? (
        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard icon={Briefcase} label="My Gigs" value={stats.totalGigs} color="blue" />
          <StatCard icon={Briefcase} label="Available Jobs" value={stats.totalJobs} color="green" />
          <StatCard icon={Eye} label="Total Views" value={stats.totalViews} color="purple" />
          <StatCard icon={TrendingUp} label="Total Orders" value={stats.totalOrders} color="orange" />
          <StatCard icon={Star} label="Average Rating" value={stats.avgRating.toFixed(1)} color="indigo" />
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[104px]" rounded="xl" />
          ))}
        </div>
      )}

      {/* Chart */}
      <Card className="mb-8">
        <CardHeader
          title="Orders in the last 7 days"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <div className="mt-4 h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} width={32} />
              <Tooltip cursor={{ fill: 'rgba(0,106,78,0.06)' }} contentStyle={{ borderRadius: 12, border: '1px solid #e5e7eb' }} />
              <Bar dataKey="orders" fill="#006A4E" radius={[6, 6, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* My Gigs Section */}
      <section className="mb-10">
        <SectionHeading title="My Gigs" count={gigs.length} />
        {gigs.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={26} />}
              title="No Gigs Yet"
              description="Create your first gig to start earning"
              action={
                <Button as={Link} to="/create-gig" leftIcon={<Plus className="h-4 w-4" />}>
                  Create Your First Gig
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {gigs.map(gig => (
              <article
                key={gig._id}
                className="group flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-card transition-shadow hover:shadow-raised"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-surface-sunken">
                  {gig.thumbnail || gig.images?.[0] ? (
                    <img
                      src={gig.thumbnail || gig.images[0]}
                      alt={gig.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-600 to-brand-800">
                      <Briefcase className="h-10 w-10 text-white/80" />
                    </div>
                  )}
                  <span className="absolute right-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-sm font-semibold text-ink shadow-card tabular-nums">
                    {formatCurrency(gig.basePrice)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="line-clamp-2 font-display text-base font-semibold text-ink">
                    {gig.title}
                  </h3>

                  <div className="mt-2 flex items-center gap-4 text-sm text-ink-muted">
                    <span className="flex items-center gap-1.5">
                      <MousePointerClick className="h-4 w-4 text-ink-subtle" />
                      {gig.stats?.views || 0} clicks
                    </span>
                    <span className="flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4 text-ink-subtle" />
                      {gig.stats?.orders || 0} orders
                    </span>
                  </div>

                  <div className="mt-auto flex gap-2 pt-4">
                    <Button as={Link} to={`/gig/${gig._id}`} size="sm" className="flex-1">
                      View
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleEditGig(gig)} leftIcon={<Edit className="h-4 w-4" />}>
                      Edit
                    </Button>
                    <IconButton
                      label="Delete gig"
                      variant="danger"
                      size="sm"
                      onClick={() => handleDeleteGig(gig._id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Available Jobs Section */}
      <section className="mb-10">
        <SectionHeading
          title="Available Jobs"
          action={
            <Button as={Link} to="/jobs" variant="link" size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
              View All
            </Button>
          }
        />
        {jobs.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={26} />}
              title="No Jobs Available"
              description="Check back later for new opportunities"
            />
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {jobs.slice(0, 6).map(job => (
              <article
                key={job._id}
                className="flex flex-col rounded-xl border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-raised"
              >
                <div className="mb-2 flex items-start justify-between gap-3">
                  <h3 className="line-clamp-2 font-display text-base font-semibold text-ink">
                    {job.title}
                  </h3>
                  <Badge
                    variant={job.status === 'open' ? 'success' : job.status === 'in-progress' ? 'info' : 'neutral'}
                    className="shrink-0 capitalize"
                  >
                    {job.status}
                  </Badge>
                </div>
                <p className="mb-4 line-clamp-2 text-sm text-ink-muted">
                  {job.description}
                </p>

                <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
                  <span className="font-display text-lg font-bold text-brand-700 tabular-nums">
                    {formatCurrency(job.budget)}
                  </span>
                  <Button size="sm" onClick={() => handleApplyJob(job)} disabled={job.status !== 'open'}>
                    {job.status === 'open' ? 'Apply Now' : 'Closed'}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* My Orders Section */}
      <section>
        <SectionHeading title="My Orders" />

        <Card padding="none" className="overflow-hidden">
          {/* Order Filter Tabs */}
          <Tabs
            tabs={orderTabs}
            active={orderFilter}
            onChange={setOrderFilter}
            className="px-4"
          />

          {/* Orders List */}
          <div className="p-4 sm:p-5">
            {filteredOrders.length === 0 ? (
              <EmptyState
                icon={<Package size={26} />}
                title={`No ${orderFilter !== 'all' ? orderFilter : ''} orders`}
                description={orderFilter === 'all'
                  ? 'You have no orders yet. Start by creating gigs!'
                  : `You have no ${orderFilter} orders at the moment.`}
              />
            ) : (
              <ul className="divide-y divide-line">
                {filteredOrders.map(order => (
                  <li
                    key={order._id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate font-semibold text-ink">
                        {order.gig?.title || order.job?.title || 'Order'}
                      </h4>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                        <span className="flex items-center gap-1.5">
                          <Avatar name={order.buyer?.name} src={order.buyer?.profile?.avatar} size="xs" />
                          Client: {order.buyer?.name}
                        </span>
                        <span className="tabular-nums">Amount: {formatCurrency(order.totalAmount)}</span>
                        <span>Due: {formatDate(order.dueDate)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={orderStatusVariant(order.status)} dot className="capitalize">
                        {String(order.status).replace('_', ' ')}
                      </Badge>
                      <Button as={Link} to="/orders" variant="outline" size="sm">
                        View Details
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </section>

      {/* Apply Job Modal */}
      {showApplyModal && selectedJob && (
        <ApplyJobModal
          job={selectedJob}
          onClose={() => {
            setShowApplyModal(false);
            setSelectedJob(null);
          }}
          onSuccess={fetchData}
        />
      )}

      {/* Edit Gig Modal */}
      <Modal
        open={showEditModal && !!editingGig}
        onClose={() => setShowEditModal(false)}
        title="Edit gig"
        size="lg"
      >
        {editingGig && (
          <form onSubmit={handleUpdateGig} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Title" hint="Cannot be changed" type="text" value={editingGig.title} disabled />
              <Input label="Category" hint="Cannot be changed" type="text" value={editingGig.category} disabled />
            </div>

            <Textarea
              label="Description"
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              rows={5}
              placeholder="Describe your gig..."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Base price (BDT)"
                type="number"
                value={editForm.price}
                onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                placeholder="Enter price"
                min="1"
                leftIcon={<span className="text-sm font-semibold">৳</span>}
              />
              <Input
                label="Delivery time (days)"
                type="number"
                value={editForm.deliveryTime}
                onChange={(e) => setEditForm({ ...editForm, deliveryTime: e.target.value })}
                placeholder="Enter delivery time"
                min="1"
                leftIcon={<Clock size={16} />}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="seller-edit-gig-image" className="block text-sm font-medium text-ink">
                Update image (optional)
              </label>
              <input
                id="seller-edit-gig-image"
                type="file"
                accept="image/*"
                onChange={(e) => setEditForm({ ...editForm, image: e.target.files[0] })}
                className="block w-full rounded-lg border border-line-strong bg-white text-sm text-ink-muted file:mr-3 file:border-0 file:bg-surface-sunken file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-ink hover:file:bg-line focus:outline-none focus:ring-4 focus:ring-brand-100"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setShowEditModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editLoading} loading={editLoading}>
                {editLoading ? 'Updating...' : 'Update Gig'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Page>
  );
}

function SectionHeading({ title, count, action }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
        {title}
        {count > 0 && (
          <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-medium text-ink-muted tabular-nums">{count}</span>
        )}
      </h2>
      {action}
    </div>
  );
}
