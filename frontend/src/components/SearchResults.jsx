import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, Briefcase, FileText, Users, Star, Clock, Wallet, ChevronRight, MessagesSquare } from 'lucide-react';
import API from '../api';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Page, PageHeader, SkeletonCard, Tabs } from './ui';

export default function SearchResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const type = searchParams.get('type') || 'all';

  const [results, setResults] = useState({
    users: [],
    gigs: [],
    jobs: [],
    posts: []
  });
  const [counts, setCounts] = useState({
    users: 0,
    gigs: 0,
    jobs: 0,
    posts: 0
  });
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');

  useEffect(() => {
    if (query) {
      performSearch();
    }
  }, [query, activeTab]);

  const performSearch = async () => {
    setLoading(true);
    try {
      const typeParam = activeTab === 'all' ? '' : `&type=${activeTab}`;
      const response = await API.get(`/search?q=${encodeURIComponent(query)}${typeParam}`);
      
      if (response.data.success) {
        setResults(response.data.results);
        setCounts(response.data.counts);
      }
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setLoading(false);
    }
  };

  const tabs = [
    { id: 'all', label: 'All', count: counts.users + counts.gigs + counts.jobs + counts.posts },
    { id: 'users', label: 'People', count: counts.users, icon: Users },
    { id: 'gigs', label: 'Gigs', count: counts.gigs, icon: Briefcase },
    { id: 'jobs', label: 'Jobs', count: counts.jobs, icon: FileText },
    { id: 'posts', label: 'Posts', count: counts.posts, icon: MessagesSquare }
  ];

  const totalResults = counts.users + counts.gigs + counts.jobs + counts.posts;

  return (
    <Page>
      {/* Header */}
      <PageHeader
        eyebrow="Search"
        title={<>Results for <span className="text-brand-700">"{query}"</span></>}
        subtitle={loading ? 'Searching...' : `${totalResults} results found`}
      />

      {/* Tabs */}
      <Tabs
        className="mb-6"
        tabs={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon ? <tab.icon className="h-4 w-4" /> : null,
          count: tab.count > 0 ? tab.count : undefined,
        }))}
        active={activeTab}
        onChange={setActiveTab}
      />

      {/* Loading State */}
      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Searching">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} lines={2} />)}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Users Results */}
          {(activeTab === 'all' || activeTab === 'users') && results.users?.length > 0 && (
            <Card>
              <CardHeader icon={<Users size={18} />} title="People" />
              <div className="-mx-2 divide-y divide-line">
                {results.users.map((user) => (
                  <Link
                    key={user._id}
                    to={`/profile/${user._id}`}
                    className="flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-surface-muted"
                  >
                    <Avatar src={user.profile?.avatar} name={user.name} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold text-ink">{user.name}</h3>
                      <p className="truncate text-sm text-ink-muted">
                        {user.profile?.bio || 'No bio available'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                        <Badge variant={user.role === 'seller' ? 'brand' : 'neutral'} className="capitalize">
                          {user.role === 'seller' ? 'Freelancer' : user.role === 'buyer' ? 'Client' : user.role}
                        </Badge>
                        {user.rating?.average > 0 && (
                          <span className="flex items-center gap-1 font-medium text-ink">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {user.rating.average.toFixed(1)}
                          </span>
                        )}
                        {user.profile?.skills?.length > 0 && (
                          <span className="truncate">
                            {user.profile.skills.slice(0, 3).join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={18} className="shrink-0 text-ink-subtle" />
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {/* Gigs Results */}
          {(activeTab === 'all' || activeTab === 'gigs') && results.gigs?.length > 0 && (
            <Card>
              <CardHeader icon={<Briefcase size={18} />} title="Gigs" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.gigs.map((gig) => (
                  <Link
                    key={gig._id}
                    to={`/gig/${gig._id}`}
                    className="group overflow-hidden rounded-xl border border-line bg-white transition-all hover:border-line-strong hover:shadow-raised"
                  >
                    <div className="relative aspect-video overflow-hidden bg-surface-sunken">
                      {gig.images?.[0] ? (
                        <img
                          src={gig.images[0]}
                          alt=""
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-brand-50 to-brand-100">
                          <Briefcase className="h-10 w-10 text-brand-300" />
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <h3 className="mb-2 font-semibold leading-snug text-ink line-clamp-2 group-hover:text-brand-700">
                        {gig.title}
                      </h3>
                      <div className="mb-3 flex items-center gap-2">
                        <Avatar src={gig.seller?.profile?.avatar} name={gig.seller?.name} size="xs" />
                        <span className="truncate text-sm text-ink-muted">
                          {gig.seller?.name}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-line pt-3">
                        {gig.rating?.average > 0 ? (
                          <span className="flex items-center gap-1 text-sm font-medium text-ink">
                            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                            {gig.rating.average.toFixed(1)}
                          </span>
                        ) : <span />}
                        <span className="font-display font-bold text-ink">
                          From ৳{gig.priceTiers?.[0]?.price || 0}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {/* Jobs Results */}
          {(activeTab === 'all' || activeTab === 'jobs') && results.jobs?.length > 0 && (
            <Card>
              <CardHeader icon={<FileText size={18} />} title="Jobs" />
              <div className="space-y-3">
                {results.jobs.map((job) => (
                  <div
                    key={job._id}
                    className="rounded-xl border border-line p-4 transition-colors hover:border-line-strong hover:bg-surface-muted/60"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-ink">{job.title}</h3>
                      {job.category && <Badge variant="neutral" className="capitalize">{job.category}</Badge>}
                    </div>
                    <p className="mt-1.5 text-sm text-ink-muted line-clamp-2">
                      {job.description}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                      <span className="flex items-center gap-1 font-semibold text-ink">
                        <Wallet className="h-4 w-4 text-ink-subtle" />
                        ৳{job.budget?.toLocaleString()}
                      </span>
                      {job.deadline && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-4 w-4 text-ink-subtle" />
                          {new Date(job.deadline).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    {job.skills?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {job.skills.slice(0, 5).map((skill, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-surface-sunken px-2 py-0.5 text-xs font-medium text-ink-muted"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Posts Results */}
          {(activeTab === 'all' || activeTab === 'posts') && results.posts?.length > 0 && (
            <Card>
              <CardHeader icon={<MessagesSquare size={18} />} title="Posts" />
              <div className="space-y-3">
                {results.posts.map((post) => (
                  <Link
                    key={post._id}
                    to={`/feed?post=${post._id}`}
                    className="block rounded-xl border border-line p-4 transition-colors hover:border-line-strong hover:bg-surface-muted/60"
                  >
                    <div className="mb-3 flex items-center gap-3">
                      <Avatar src={post.createdBy?.profile?.avatar} name={post.createdBy?.name} size="md" />
                      <div>
                        <p className="text-sm font-semibold text-ink">
                          {post.createdBy?.name}
                        </p>
                        <p className="text-xs text-ink-subtle">
                          {new Date(post.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed text-ink line-clamp-3">{post.body}</p>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {/* No Results */}
          {!loading && totalResults === 0 && (
            <Card>
              <EmptyState
                icon={<Search size={26} />}
                title="No results found"
                description="Try adjusting your search terms or browse all categories"
                action={
                  <>
                    <Button as={Link} to="/gigs" variant="outline">Browse gigs</Button>
                    <Button as={Link} to="/feed" variant="ghost">Go to feed</Button>
                  </>
                }
              />
            </Card>
          )}
        </div>
      )}
    </Page>
  );
}
