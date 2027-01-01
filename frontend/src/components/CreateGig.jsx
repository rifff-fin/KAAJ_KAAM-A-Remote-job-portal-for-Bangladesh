import React, { useState } from 'react';
import API from '../api';
import { useNavigate } from 'react-router-dom';
import Toast from './Toast';
import { FileImage, Wallet, Clock, FileText, Sparkles, Lock, UploadCloud, CheckCircle2 } from 'lucide-react';
import { Button, Card, CardHeader, Input, Page, PageHeader, Select, Textarea } from './ui';

export default function CreateGig() {
  const [form, setForm] = useState({
    title: '', description: '', category: 'web', price: '', deliveryTime: '', image: null
  });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [fileName, setFileName] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    const data = new FormData();
    Object.keys(form).forEach(key => data.append(key, form[key]));
    try {
      await API.post('/gigs', data);
      setToast({ message: 'Gig created successfully!', type: 'success' });
      setTimeout(() => navigate('/seller-dashboard'), 2000);
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Error creating gig', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setForm({ ...form, image: file });
      setFileName(file.name);
    }
  };

  return (
    <Page size="sm">
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <PageHeader
        eyebrow="For freelancers"
        title="Create a new gig"
        subtitle="Share your expertise and start earning"
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader icon={<FileText size={18} />} title="Overview" subtitle="Tell clients what you offer." />
          <div className="space-y-5">
            {/* Gig Title */}
            <Input
              label="Gig title"
              hint="Give your gig a catchy, descriptive title"
              type="text"
              placeholder="I will create a professional website for your business"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              required
            />

            {/* Description */}
            <Textarea
              label="Description"
              hint="Describe what you'll deliver and what makes your service unique"
              rows={7}
              placeholder="Provide a detailed description of your service, including what's included, your experience, and any special features..."
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              className="resize-y"
              required
            />

            {/* Category */}
            <Select
              label="Category"
              hint="Select the category that best fits your service"
              value={form.category}
              onChange={e => setForm({ ...form, category: e.target.value })}
            >
              <option value="web">Web Development</option>
              <option value="design">Graphic Design</option>
              <option value="writing">Writing</option>
              <option value="video">Video Editing</option>
            </Select>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<Wallet size={18} />} title="Pricing & delivery" />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Price */}
            <Input
              label="Price (BDT)"
              hint="Set your service price"
              type="number"
              placeholder="5000"
              value={form.price}
              onChange={e => setForm({ ...form, price: e.target.value })}
              min="0"
              leftIcon={<span className="text-sm font-semibold text-ink-muted">৳</span>}
              required
            />

            {/* Delivery Time */}
            <Input
              label="Delivery time (days)"
              hint="Estimated completion time"
              type="number"
              min="1"
              step="1"
              placeholder="e.g., 3"
              value={form.deliveryTime}
              onChange={e => setForm({ ...form, deliveryTime: e.target.value })}
              leftIcon={<Clock size={16} />}
              required
            />
          </div>
        </Card>

        <Card>
          <CardHeader icon={<FileImage size={18} />} title="Gig image" subtitle="Upload a high-quality image to showcase your service" />
          {/* Image Upload */}
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="peer sr-only"
            id="image-upload"
          />
          <label
            htmlFor="image-upload"
            className="group flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong bg-surface-muted px-6 py-8 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/60 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink-subtle shadow-card ring-1 ring-line transition-colors group-hover:text-brand-600">
              {fileName ? <CheckCircle2 size={20} className="text-brand-600" /> : <UploadCloud size={20} />}
            </span>
            <span className="font-medium text-ink group-hover:text-brand-700">
              {fileName || 'Click to upload image'}
            </span>
            <span className="text-xs text-ink-subtle">PNG, JPG up to 10MB</span>
          </label>
        </Card>

        {/* Submit */}
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Lock size={15} className="shrink-0 text-brand-600" />
            Your gig text is encrypted before it is stored.
          </p>
          <Button type="submit" size="lg" loading={loading} leftIcon={<Sparkles size={18} />}>
            {loading ? 'Creating...' : 'Create Gig'}
          </Button>
        </div>
      </form>
    </Page>
  );
}
