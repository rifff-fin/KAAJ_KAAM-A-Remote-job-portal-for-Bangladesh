// src/components/Jobs.jsx
import React, { useEffect, useState } from 'react';
import API from '../api';
import { Link, useNavigate } from 'react-router-dom';
import { Briefcase, Search, Plus, CalendarDays, Users, Pencil, Trash2, ArrowRight, Info, ChevronDown, ChevronUp } from 'lucide-react';
import ApplyJobModal from './ApplyJobModal';
import { getUser } from '../utils/auth';
import { Alert, Avatar, Badge, Button, Card, EmptyState, Input, Modal, Page, PageHeader, Select, SkeletonCard, Textarea } from './ui';

const CATEGORY_OPTIONS = [
  { value: 'web', label: 'Web Development' },
  { value: 'design', label: 'Graphic Design' },
  { value: 'writing', label: 'Content Writing' },
  { value: 'video', label: 'Video Editing' },
  { value: 'marketing', label: 'Digital Marketing' },
  { value: 'mobile', label: 'Mobile App' },
  { value: 'data', label: 'Data Entry' },
  { value: 'other', label: 'Other' },
];

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editLoading, setEditLoading] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);

  const navigate = useNavigate();
  const user = getUser();

  // Fetch jobs
  useEffect(() => {
    const fetchJobs = async () => {
      try {
        const params = {};
        if (search) params.search = search;
        if (category !== 'all') params.category = category;

        const res = await API.get('/jobs', { params });
        setJobs(res.data);
      } catch (err) {
        console.error('Fetch jobs error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchJobs();
  }, [search, category]);

  // Apply to job
  const handleApply = (job) => {
    if (!user || user.role !== 'seller') {
      alert('Only freelancers can apply');
      return;
    }
    setSelectedJob(job);
  };

  const handleApplySuccess = async () => {
    try {
      // Create or get conversation with client
      const response = await API.post('/chat/conversations', {
        participantId: selectedJob.postedBy._id,
        jobId: selectedJob._id
      });

      const conversationId = response.data._id;

      if (window.openMessagePopup) {
        window.openMessagePopup(conversationId, selectedJob.postedBy);
      } else {
        navigate(`/chat/${conversationId}`);
      }

      setSelectedJob(null);
    } catch (err) {
      console.error('Error creating conversation:', err);
    }
  };

  // Edit job
  const handleEditJob = (job) => {
    setEditingJob(job);
    setEditForm({
      description: job.description,
      budget: job.budget,
      deadline: job.deadline?.split('T')[0],
      category: job.category,
      skills: job.skills?.join(', ') || ''
    });
    setShowEditModal(true);
  };

  const handleUpdateJob = async (e) => {
    e.preventDefault();
    setEditLoading(true);

    try {
      const updateData = {
        description: editForm.description,
        budget: editForm.budget,
        deadline: editForm.deadline,
        category: editForm.category,
        skills: editForm.skills.split(',').map(s => s.trim()).filter(s => s)
      };

      const response = await API.put(`/jobs/${editingJob._id}`, updateData);

      alert('Job updated successfully!');
      
      // Update the job in the list
      setJobs(jobs.map(j => j._id === editingJob._id ? response.data.job : j));
      setShowEditModal(false);
      setEditingJob(null);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update job';
      alert(msg);
    } finally {
      setEditLoading(false);
    }
  };

  // Delete job
  const handleDeleteJob = async (jobId) => {
    if (!window.confirm('Are you sure you want to delete this job? This action cannot be undone.')) {
      return;
    }

    try {
      await API.delete(`/jobs/${jobId}`);

      alert('Job deleted successfully');
      setJobs(jobs.filter(j => j._id !== jobId));
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to delete job';
      alert(msg);
    }
  };

  const statusVariant = (status) =>
    ({ open: 'success', 'in-progress': 'warning', completed: 'info' }[status] || 'neutral');

  const categoryLabel = (value) => CATEGORY_OPTIONS.find(o => o.value === value)?.label || value;

  return (
    <Page>
      <PageHeader
        eyebrow="Find work"
        title="Available work"
        subtitle="Browse jobs posted by clients and find your next project."
        actions={user?.role === 'buyer' && (
          <Button as={Link} to="/post-job" leftIcon={<Plus size={16} />}>Post a job</Button>
        )}
      />

      {/* Filters */}
      <Card padding="sm" className="mb-6">
        <div className="grid gap-3 md:grid-cols-[1fr_260px]">
          <Input
            aria-label="Search jobs"
            type="text"
            placeholder="Search by title, skills, or client..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            leftIcon={<Search size={16} />}
          />
          <Select
            aria-label="Filter by category"
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            <option value="all">All Categories</option>
            {CATEGORY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
      </Card>

      {/* Loading */}
      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading jobs">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} lines={3} />)}
        </div>
      ) : jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase size={26} />}
            title="No jobs available"
            description="Check back later or create a gig!"
            action={user?.role === 'buyer' && (
              <Button as={Link} to="/post-job" leftIcon={<Plus size={16} />}>Post a Job</Button>
            )}
          />
        </Card>
      ) : (
        <>
          <p className="mb-4 text-sm text-ink-muted">
            Showing <span className="font-semibold text-ink">{showAll ? jobs.length : Math.min(9, jobs.length)}</span> of{' '}
            <span className="font-semibold text-ink">{jobs.length}</span> jobs
          </p>

          {/* Jobs Grid */}
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {(showAll ? jobs : jobs.slice(0, 9)).map(job => (
            <article
              key={job._id}
              className="group flex flex-col rounded-xl border border-line bg-white p-5 shadow-card transition-all hover:border-line-strong hover:shadow-raised"
            >
              {/* Header */}
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="truncate text-xs font-medium uppercase tracking-wider text-ink-subtle">
                  {categoryLabel(job.category)}
                </span>
                <Badge variant={statusVariant(job.status)} dot className="capitalize">
                  {job.status}
                </Badge>
              </div>

              <h3 className="font-display text-lg font-semibold leading-snug text-ink line-clamp-2">
                {job.title}
              </h3>

              {/* Client */}
              <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                <Avatar name={job.postedBy?.name || 'Anonymous'} size="xs" />
                <span className="truncate">{job.postedBy?.name || 'Anonymous'}</span>
              </div>

              {/* Description */}
              <p className="mt-3 text-sm leading-relaxed text-ink-muted line-clamp-3">
                {job.description}
              </p>

              {/* Skills */}
              {job.skills?.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {job.skills.map((skill, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-surface-sunken px-2 py-0.5 text-xs font-medium text-ink-muted"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {/* Meta */}
              <div className="mt-auto pt-5">
                <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
                  <div>
                    <dt className="text-xs text-ink-subtle">Budget</dt>
                    <dd className="font-display text-base font-bold text-ink tabular-nums">৳{job.budget}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-subtle">Deadline</dt>
                    <dd className="flex items-center gap-1.5 font-medium text-ink">
                      <CalendarDays size={14} className="text-ink-subtle" />
                      {new Date(job.deadline).toLocaleDateString()}
                    </dd>
                  </div>
                </dl>

                {/* Actions */}
                <div className="mt-4 space-y-2">
                  {user?.role === 'buyer' && job.postedBy._id === user.id ? (
                    <>
                      <Button as={Link} to="/client-dashboard" variant="secondary" fullWidth leftIcon={<Users size={16} />}>
                        View Applications ({job.interests?.length || 0})
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="outline" size="sm" onClick={() => handleEditJob(job)} leftIcon={<Pencil size={14} />}>
                          Edit
                        </Button>
                        <Button variant="danger-outline" size="sm" onClick={() => handleDeleteJob(job._id)} leftIcon={<Trash2 size={14} />}>
                          Delete
                        </Button>
                      </div>
                    </>
                  ) : user?.role === 'seller' ? (
                    <Button
                      fullWidth
                      onClick={() => handleApply(job)}
                      disabled={job.status !== 'open' || selectedJob?._id === job._id}
                      rightIcon={job.status !== 'open' || selectedJob?._id === job._id ? null : <ArrowRight size={16} />}
                    >
                      {job.status !== 'open' ? 'No longer open' : selectedJob?._id === job._id ? 'Opening form...' : 'Apply Now'}
                    </Button>
                  ) : (
                    <p className="flex items-center gap-1.5 rounded-lg bg-surface-muted px-3 py-2 text-xs text-ink-muted">
                      <Info size={14} className="shrink-0 text-ink-subtle" />
                      Login as freelancer to apply
                    </p>
                  )}
                </div>
              </div>
            </article>
            ))}
          </div>

          {/* View More Button */}
          {!showAll && jobs.length > 9 && (
            <div className="mt-8 text-center">
              <Button variant="outline" size="lg" onClick={() => setShowAll(true)} rightIcon={<ChevronDown size={18} />}>
                View More ({jobs.length - 9} more jobs)
              </Button>
            </div>
          )}

          {showAll && jobs.length > 9 && (
            <div className="mt-8 text-center">
              <Button
                variant="ghost"
                size="lg"
                onClick={() => {
                  setShowAll(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                rightIcon={<ChevronUp size={18} />}
              >
                Show Less
              </Button>
            </div>
          )}
        </>
      )}

      {/* Apply Modal */}
      {selectedJob && (
        <ApplyJobModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onSuccess={handleApplySuccess}
        />
      )}

      {/* Edit Modal */}
      <Modal
        open={Boolean(showEditModal && editingJob)}
        onClose={() => setShowEditModal(false)}
        title="Edit job"
        description={editingJob?.title}
        size="lg"
      >
        {editingJob && (
          <>
            <Alert variant="warning" className="mb-5">
              <strong>Note:</strong> You can edit your job once per week. Title cannot be changed.
            </Alert>

            <form onSubmit={handleUpdateJob} className="space-y-4">
              <Input
                label="Title (cannot be changed)"
                type="text"
                value={editingJob.title}
                disabled
              />

              <Textarea
                label="Description"
                rows={5}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                required
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Budget (BDT)"
                  type="number"
                  value={editForm.budget}
                  onChange={(e) => setEditForm({ ...editForm, budget: e.target.value })}
                  required
                />
                <Input
                  label="Deadline"
                  type="date"
                  value={editForm.deadline}
                  onChange={(e) => setEditForm({ ...editForm, deadline: e.target.value })}
                  required
                />
              </div>

              <Select
                label="Category"
                value={editForm.category}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                options={CATEGORY_OPTIONS}
              />

              <Input
                label="Skills (comma-separated)"
                type="text"
                value={editForm.skills}
                onChange={(e) => setEditForm({ ...editForm, skills: e.target.value })}
                placeholder="React, Node.js, MongoDB"
              />

              <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={() => setShowEditModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={editLoading}>
                  {editLoading ? 'Updating...' : 'Update Job'}
                </Button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </Page>
  );
}
