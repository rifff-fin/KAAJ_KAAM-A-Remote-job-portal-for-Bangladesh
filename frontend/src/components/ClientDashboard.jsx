import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Briefcase, Users, CheckCircle, Clock, MessageSquare, UserCheck, UserX, Eye, TrendingUp, Wallet, Star, ArrowRight } from 'lucide-react';
import API from '../api';
import StatCard from './StatCard';
import ApplyJobModal from './ApplyJobModal';
import Toast from './Toast';
import ConfirmationModal from './ConfirmationModal';
import PaymentModal from './PaymentModal';
import { formatCurrency, formatDate } from '../utils/formatters';
import { getUser } from '../utils/auth';
import { Avatar, Badge, Button, Card, EmptyState, Page, PageHeader, Skeleton } from './ui';

export default function ClientDashboard() {
  const [jobs, setJobs] = useState([]);
  const [gigs, setGigs] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const navigate = useNavigate();
  const user = getUser();

  useEffect(() => {
    if (!user || user.role !== 'buyer') {
      navigate('/');
      return;
    }
    fetchData();
  }, [user, navigate]);

  const fetchData = async () => {
    try {
      // Fetch client's jobs
      const jobsRes = await API.get('/jobs/my');
      setJobs(jobsRes.data);

      // Fetch all gigs for clients to browse
      const gigsRes = await API.get('/gigs');
      setGigs(gigsRes.data);

      // Calculate stats
      const openJobs = jobsRes.data.filter(j => j.status === 'open').length;
      const inProgress = jobsRes.data.filter(j => j.status === 'in-progress').length;
      const completed = jobsRes.data.filter(j => j.status === 'completed').length;
      const totalApplicants = jobsRes.data.reduce((sum, j) => sum + (j.interests?.length || 0), 0);

      setStats({
        totalJobs: jobsRes.data.length,
        totalGigs: gigsRes.data.length,
        openJobs,
        inProgress,
        completed,
        totalApplicants
      });
    } catch (err) {
      console.error(err);
    }
  };

  const hire = async (jobId, freelancerId) => {
    try {
      // Accept the application first
      const response = await API.post(`/jobs/${jobId}/accept-application`, { freelancerId });
      const acceptedOrder = response.data.order; // Access order from response.data.order
      
      if (!acceptedOrder || !acceptedOrder._id) {
        throw new Error('Order not created properly');
      }
      
      // Fetch the full order details with populated fields
      const orderRes = await API.get(`/orders/${acceptedOrder._id}`);
      const order = orderRes.data;
      
      // Open payment modal with the order
      setSelectedOrder(order);
      setShowPaymentModal(true);
      
      setToast({ message: 'Application accepted! Please complete payment.', type: 'success' });
      fetchData();
    } catch (err) {
      console.error('Hire error:', err);
      setToast({ message: err.response?.data?.message || 'Failed to hire freelancer', type: 'error' });
    }
  };

  const rejectApplication = async (jobId, freelancerId) => {
    setConfirmModal({
      title: 'Reject Application',
      message: 'Are you sure you want to reject this application?',
      isDangerous: true,
      onConfirm: async () => {
        try {
          await API.post(`/jobs/${jobId}/reject-application`, { freelancerId });
          setToast({ message: 'Application rejected', type: 'success' });
          setConfirmModal(null);
          fetchData();
        } catch (err) {
          console.error('Reject error:', err);
          setToast({ message: err.response?.data?.message || 'Failed to reject application', type: 'error' });
          setConfirmModal(null);
        }
      },
      onCancel: () => setConfirmModal(null)
    });
  };

  const handlePaymentSuccess = (updatedOrder) => {
    setShowPaymentModal(false);
    setSelectedOrder(null);
    setToast({ message: 'Payment completed successfully!', type: 'success' });
    fetchData();
  };

  const unhire = async (jobId) => {
    setConfirmModal({
      title: 'Confirm Unhire',
      message: 'Are you sure you want to unhire this freelancer? This will cancel the order.',
      isDangerous: true,
      onConfirm: async () => {
        try {
          const response = await API.post(`/jobs/${jobId}/unhire`);
          setToast({ message: 'Freelancer unhired successfully!', type: 'success' });
          setConfirmModal(null);
          fetchData();
        } catch (err) {
          console.error('Unhire error:', err);
          setToast({ message: err.response?.data?.message || 'Failed to unhire freelancer', type: 'error' });
          setConfirmModal(null);
        }
      },
      onCancel: () => setConfirmModal(null)
    });
  };

  const openChat = async (freelancerId, otherUser) => {
    try {
      // Create or get conversation
      const response = await API.post('/chat/conversations', {
        participantId: freelancerId
      });
      const conversationId = response.data._id;
      
      // Use global message popup if available
      if (window.openMessagePopup) {
        window.openMessagePopup(conversationId, otherUser || { _id: freelancerId, name: 'User' });
      } else {
        // Navigate to chat
        navigate(`/chat/${conversationId}`);
      }
    } catch (err) {
      console.error('Error opening chat:', err);
      alert('Failed to open chat. Please try again.');
    }
  };

  const handleApplyJob = (job) => {
    setSelectedJob(job);
    setShowApplyModal(true);
  };

  const jobStatusVariant = (status) =>
    status === 'open' ? 'success' : status === 'in-progress' ? 'info' : status === 'completed' ? 'brand' : 'neutral';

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

      <PageHeader
        eyebrow="Client"
        title="Client Dashboard"
        subtitle="Browse gigs and manage your job postings"
        actions={
          <Button as={Link} to="/post-job" leftIcon={<Plus className="h-4 w-4" />}>
            Post New Job
          </Button>
        }
      />

      {/* Stats Grid */}
      {stats ? (
        <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          <StatCard icon={Briefcase} label="Available Gigs" value={stats.totalGigs} color="blue" />
          <StatCard icon={Briefcase} label="My Jobs" value={stats.totalJobs} color="purple" />
          <StatCard icon={Clock} label="Open Jobs" value={stats.openJobs} color="green" />
          <StatCard icon={Users} label="In Progress" value={stats.inProgress} color="orange" />
          <StatCard icon={CheckCircle} label="Completed" value={stats.completed} color="teal" />
          <StatCard icon={Users} label="Total Applicants" value={stats.totalApplicants} color="indigo" />
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[104px]" rounded="xl" />
          ))}
        </div>
      )}

      {/* My Jobs Section */}
      <section className="mb-10">
        <SectionHeading title="My Job Posts" count={jobs.length} />
        {jobs.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={26} />}
              title="No Jobs Posted Yet"
              description="Post your first job to find talented freelancers"
              action={
                <Button as={Link} to="/post-job" leftIcon={<Plus className="h-4 w-4" />}>
                  Post Your First Job
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="space-y-5">
            {jobs.map(job => {
              const pending = job.interests?.filter(i => !i.status || i.status === 'pending') || [];
              return (
                <Card key={job._id} padding="none" className="overflow-hidden">
                  {/* Job Header */}
                  <div className="flex flex-col gap-3 border-b border-line p-5 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-lg font-semibold text-ink">{job.title}</h3>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                        <span className="flex items-center gap-1.5">
                          <Wallet className="h-4 w-4 text-ink-subtle" />
                          Budget: <span className="font-semibold text-ink tabular-nums">{formatCurrency(job.budget)}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-ink-subtle" />
                          Deadline: {formatDate(job.deadline)}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-ink-subtle" />
                          {job.interests?.length || 0} Applicants
                        </span>
                      </div>
                    </div>
                    <Badge variant={jobStatusVariant(job.status)} dot size="md" className="self-start capitalize">
                      {job.status}
                    </Badge>
                  </div>

                  {/* Applicants */}
                  <div className="p-5">
                    {job.interests?.filter(i => !i.status || i.status === 'pending')?.length === 0 ? (
                      <p className="flex items-center justify-center gap-2 py-6 text-sm text-ink-subtle">
                        <Users className="h-4 w-4" />
                        {job.hiredFreelancer
                          ? `Hired: ${job.hiredFreelancer.profile?.name || job.hiredFreelancer.name || 'Freelancer'}`
                          : job.interests?.length ? 'No pending applicants' : 'No applicants yet'}
                      </p>
                    ) : (
                      <div>
                        <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">
                          Applicants ({pending.length || 0})
                        </h4>

                        <ul className="space-y-2.5">
                          {job.interests?.filter(interest => !interest.status || interest.status === 'pending').map(interest => (
                            <li
                              key={interest.freelancer._id}
                              className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/50 p-3.5 transition-colors hover:bg-surface-muted md:flex-row md:items-center md:justify-between"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <Avatar
                                  src={interest.freelancer.profile?.avatar}
                                  name={interest.freelancer.profile?.name || interest.freelancer.name}
                                  size="lg"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink">
                                    {interest.freelancer.profile?.name || interest.freelancer.name || 'Freelancer'}
                                  </p>
                                  <p className="truncate text-sm text-ink-muted">
                                    {interest.freelancer.profile?.skills?.join(', ') || 'No skills listed'}
                                  </p>
                                  {interest.freelancer.rating?.average > 0 && (
                                    <div className="mt-0.5 flex items-center gap-1 text-sm">
                                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                      <span className="font-medium text-ink">
                                        {interest.freelancer.rating.average.toFixed(1)}
                                      </span>
                                      <span className="text-ink-subtle">
                                        ({interest.freelancer.rating.count} reviews)
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openChat(interest.freelancer._id, interest.freelancer)}
                                  title="Send message"
                                  leftIcon={<MessageSquare className="h-4 w-4" />}
                                >
                                  Message
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => hire(job._id, interest.freelancer._id)}
                                  disabled={job.status !== 'open'}
                                  title={job.status === 'open' ? 'Hire this freelancer and proceed to payment' : 'This job already has a hired freelancer'}
                                  leftIcon={<UserCheck className="h-4 w-4" />}
                                >
                                  Hire
                                </Button>
                                <Button
                                  variant="danger-outline"
                                  size="sm"
                                  onClick={() => rejectApplication(job._id, interest.freelancer._id)}
                                  title="Reject this application"
                                  leftIcon={<UserX className="h-4 w-4" />}
                                >
                                  Reject
                                </Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Available Gigs Section */}
      <section>
        <SectionHeading
          title="Available Gigs"
          action={
            <Button as={Link} to="/gigs" variant="link" size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
              View All
            </Button>
          }
        />
        {gigs.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={26} />}
              title="No Gigs Available"
              description="Check back later for new services"
            />
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {gigs.slice(0, 6).map(gig => (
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
                  <p className="mt-1 line-clamp-2 text-sm text-ink-muted">
                    {gig.description}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                    <div className="flex items-center gap-3 text-sm text-ink-muted">
                      <span className="flex items-center gap-1" title="Views">
                        <Eye className="h-4 w-4 text-ink-subtle" />
                        {gig.stats?.views || 0}
                      </span>
                      <span className="flex items-center gap-1" title="Orders">
                        <TrendingUp className="h-4 w-4 text-ink-subtle" />
                        {gig.stats?.orders || 0}
                      </span>
                    </div>
                    <Button as={Link} to={`/gig/${gig._id}`} variant="outline" size="sm">
                      View Details
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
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
