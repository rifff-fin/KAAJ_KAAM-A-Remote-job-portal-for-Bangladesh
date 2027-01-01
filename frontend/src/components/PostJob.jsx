import React, { useState, useEffect } from 'react';
import API from '../api';
import { useNavigate } from 'react-router-dom';
import Toast from './Toast';
import { FileText, Wallet, Tag, Send, Lock } from 'lucide-react';
import { getUser } from '../utils/auth';
import { Button, Card, CardHeader, Input, Page, PageHeader, Select, Textarea } from './ui';

export default function PostJob() {
  const [form, setForm] = useState({
    title: '',
    description: '',
    budget: '',
    deadline: '',
    category: 'web',
    skills: ''
  });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();
  const user = getUser();

  // Block non-buyers
  useEffect(() => {
    if (!user) {
      navigate('/login');
    } else if (user.role !== 'buyer') {
      setToast({ message: 'Only clients can post jobs', type: 'error' });
      const timer = setTimeout(() => navigate('/'), 2000);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title || !form.description || !form.budget || !form.deadline) {
      setToast({ message: 'All fields are required', type: 'error' });
      return;
    }

    setLoading(true);
    try {
      const payload = {
        ...form,
        budget: Number(form.budget),
        skills: form.skills
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      };

      await API.post('/jobs', payload);
      setToast({ message: 'Job posted successfully!', type: 'success' });
      setTimeout(() => navigate('/client-dashboard'), 2000);
    } catch (err) {
      console.error(err);
      setToast({ message: err.response?.data?.msg || 'Failed to post job', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page size="sm">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <PageHeader
        eyebrow="For clients"
        title="Post a new job"
        subtitle="Hire top freelancers for your project"
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader icon={<FileText size={18} />} title="Job details" subtitle="A clear title and description get better proposals." />
          <div className="space-y-5">
            {/* Job Title */}
            <Input
              label="Job title"
              hint="Give your job a clear, descriptive title"
              type="text"
              placeholder="e.g., Build a React Dashboard with Admin Panel"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              required
            />

            {/* Description */}
            <Textarea
              label="Job description"
              hint="Provide detailed requirements and expectations for this project"
              rows={7}
              placeholder="Describe your project in detail: scope, deliverables, technical requirements, timeline expectations..."
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              className="resize-y"
              required
            />

            {/* Category */}
            <Select
              label="Category"
              hint="Select the category that best matches your project"
              value={form.category}
              onChange={e => setForm({ ...form, category: e.target.value })}
            >
              <option value="web">Web Development</option>
              <option value="design">Graphic Design</option>
              <option value="writing">Content Writing</option>
              <option value="video">Video Editing</option>
              <option value="marketing">Digital Marketing</option>
              <option value="mobile">Mobile App</option>
              <option value="other">Other</option>
            </Select>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<Wallet size={18} />} title="Budget & timeline" />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Budget */}
            <Input
              label="Budget (BDT)"
              hint="Set your project budget"
              type="number"
              placeholder="5000"
              value={form.budget}
              onChange={e => setForm({ ...form, budget: e.target.value })}
              min="100"
              leftIcon={<span className="text-sm font-semibold text-ink-muted">৳</span>}
              required
            />

            {/* Deadline */}
            <Input
              label="Deadline"
              hint="When do you need this done?"
              type="date"
              value={form.deadline}
              onChange={e => setForm({ ...form, deadline: e.target.value })}
              min={new Date().toISOString().split('T')[0]}
              required
            />
          </div>
        </Card>

        <Card>
          <CardHeader icon={<Tag size={18} />} title="Skills required" />
          {/* Skills */}
          <Input
            label="Skills (comma separated)"
            hint="Examples: JavaScript, Figma, SEO, Content Writing"
            type="text"
            placeholder="React, Node.js, MongoDB, REST API"
            value={form.skills}
            onChange={e => setForm({ ...form, skills: e.target.value })}
          />
        </Card>

        {/* Submit */}
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Lock size={15} className="shrink-0 text-brand-600" />
            Your job description is encrypted before it is stored.
          </p>
          <Button type="submit" size="lg" loading={loading} leftIcon={<Send size={18} />}>
            {loading ? 'Posting Job...' : 'Post Job'}
          </Button>
        </div>
      </form>
    </Page>
  );
}
