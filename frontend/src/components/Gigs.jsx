import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Briefcase, Search, Plus, Eye, TrendingUp, Star, Clock, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import API from '../api';
import Toast from './Toast';
import { formatCurrency } from '../utils/formatters';
import { getUser } from '../utils/auth';
import { Avatar, Button, Card, EmptyState, Input, Page, PageHeader, SkeletonCard, cn } from './ui';

export default function Gigs() {
  const [gigs, setGigs] = useState([]);
  const [filteredGigs, setFilteredGigs] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();
  const user = getUser();

  const categories = [
    'all',
    'Web Development',
    'Mobile Development',
    'Graphic Design',
    'Content Writing',
    'Digital Marketing',
    'Video Editing',
    'Data Entry',
    'Translation',
    'Other'
  ];

  useEffect(() => {
    fetchGigs();
  }, []);

  useEffect(() => {
    filterGigs();
  }, [searchTerm, selectedCategory, gigs]);

  const fetchGigs = async () => {
    try {
      setLoading(true);
      const response = await API.get('/gigs');
      setGigs(response.data);
      setFilteredGigs(response.data);
    } catch (err) {
      console.error('Error fetching gigs:', err);
    } finally {
      setLoading(false);
    }
  };

  const filterGigs = () => {
    let filtered = [...gigs];

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(gig =>
        gig.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        gig.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        gig.tags?.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()))
      );
    }

    // Filter by category
    if (selectedCategory && selectedCategory !== 'all') {
      filtered = filtered.filter(gig => gig.category === selectedCategory);
    }

    setFilteredGigs(filtered);
  };

  const handleCreateGig = () => {
    if (!user) {
      setToast({ message: 'Please sign in to create a gig', type: 'error' });
      setTimeout(() => navigate('/login'), 2000);
      return;
    }
    if (user.role !== 'seller') {
      setToast({ message: 'Only sellers can create gigs. Please sign up as a seller.', type: 'error' });
      return;
    }
    navigate('/create-gig');
  };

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

      <PageHeader
        eyebrow="Marketplace"
        title="Browse gigs"
        subtitle="Discover talented freelancers and their services"
        actions={user?.role === 'seller' && (
          <Button onClick={handleCreateGig} leftIcon={<Plus size={16} />}>
            Create Gig
          </Button>
        )}
      />

      {/* Search and Filter Bar */}
      <Card padding="sm" className="mb-6 space-y-4">
        <Input
          aria-label="Search gigs"
          type="text"
          placeholder="Search gigs by title, description, or tags..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          leftIcon={<Search size={16} />}
        />
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 scrollbar-none" role="group" aria-label="Filter by category">
          {categories.map(cat => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={active}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  active
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink'
                )}
              >
                {cat === 'all' ? 'All Categories' : cat}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Results Count */}
      {!loading && (
        <p className="mb-4 text-sm text-ink-muted">
          Showing <span className="font-semibold text-ink">{filteredGigs.length}</span> gig{filteredGigs.length !== 1 ? 's' : ''}
        </p>
      )}

      {/* Gigs Grid */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading gigs">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} media lines={2} />)}
        </div>
      ) : filteredGigs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase size={26} />}
            title="No gigs found"
            description={searchTerm || selectedCategory !== 'all'
              ? 'Try adjusting your search or filter criteria'
              : 'Be the first to create a gig!'}
            action={user?.role === 'seller' && (
              <Button onClick={handleCreateGig} leftIcon={<Plus size={16} />}>
                Create Your First Gig
              </Button>
            )}
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(showAll ? filteredGigs : filteredGigs.slice(0, 12)).map(gig => (
            <article
              key={gig._id}
              className="group flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-card transition-all hover:border-line-strong hover:shadow-raised"
            >
              {/* Gig Image */}
              <Link to={`/gig/${gig._id}`} className="relative block aspect-[16/10] overflow-hidden bg-surface-sunken" tabIndex={-1} aria-hidden="true">
                {gig.thumbnail || gig.images?.[0] ? (
                  <img
                    src={gig.thumbnail || gig.images[0]}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-50 to-brand-100">
                    <Briefcase className="h-10 w-10 text-brand-300" />
                  </div>
                )}
                {gig.category && (
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-ink shadow-sm backdrop-blur">
                    {gig.category}
                  </span>
                )}
              </Link>

              <div className="flex flex-1 flex-col p-5">
                {/* Seller Info */}
                <div className="mb-3 flex items-center gap-2">
                  <Avatar src={gig.seller?.profile?.avatar} name={gig.seller?.name || 'Anonymous'} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {gig.seller?.name || 'Anonymous'}
                    </p>
                    {gig.seller?.profile?.level && (
                      <p className="text-xs text-ink-subtle">
                        Level {gig.seller.profile.level}
                      </p>
                    )}
                  </div>
                  {gig.seller?.rating?.average > 0 && (
                    <span className="flex items-center gap-1 text-sm">
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                      <span className="font-semibold text-ink">
                        {gig.seller.rating.average.toFixed(1)}
                      </span>
                    </span>
                  )}
                </div>

                {/* Gig Title & Description */}
                <h3 className="font-display text-base font-semibold leading-snug text-ink line-clamp-2">
                  <Link to={`/gig/${gig._id}`} className="transition-colors hover:text-brand-700 focus:outline-none focus-visible:underline">
                    {gig.title}
                  </Link>
                </h3>
                <p className="mt-1.5 text-sm text-ink-muted line-clamp-2">
                  {gig.description}
                </p>

                {/* Stats */}
                <div className="mb-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-subtle">
                  <span className="flex items-center gap-1" title="Views">
                    <Eye className="h-3.5 w-3.5" />
                    {gig.stats?.views || 0}
                  </span>
                  <span className="flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5" />
                    {gig.stats?.orders || 0} orders
                  </span>
                  {gig.deliveryDays && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {gig.deliveryDays} day{gig.deliveryDays !== 1 ? 's' : ''} delivery
                    </span>
                  )}
                </div>

                {/* Price + Actions */}
                <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">Starting at</p>
                    <p className="font-display text-lg font-bold text-ink tabular-nums">{formatCurrency(gig.basePrice)}</p>
                  </div>
                  <Button as={Link} to={`/gig/${gig._id}`} size="sm" variant="secondary" rightIcon={<ArrowRight size={14} />}>
                    View Details
                  </Button>
                </div>
              </div>
            </article>
            ))}
          </div>

          {/* View More Button */}
          {!showAll && filteredGigs.length > 12 && (
            <div className="mt-8 text-center">
              <Button variant="outline" size="lg" onClick={() => setShowAll(true)} rightIcon={<ChevronDown size={18} />}>
                View More ({filteredGigs.length - 12} more gigs)
              </Button>
            </div>
          )}

          {showAll && filteredGigs.length > 12 && (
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
    </Page>
  );
}
