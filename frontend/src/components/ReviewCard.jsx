import React from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { formatRelativeTime } from '../utils/formatters';
import { Avatar, Badge } from './ui';

export default function ReviewCard({ review }) {
  const renderStars = (rating, size = 'w-4 h-4') => {
    return [...Array(5)].map((_, i) => (
      <Star
        key={i}
        aria-hidden="true"
        className={`${size} ${
          i < rating ? 'fill-amber-400 text-amber-400' : 'text-line-strong'
        }`}
      />
    ));
  };

  const categoryRows = [
    ['communication', 'Communication'],
    ['quality', 'Quality'],
    ['timeliness', 'Timeliness'],
    ['professionalism', 'Professionalism'],
  ];

  return (
    <article className="rounded-xl border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-raised sm:p-6">
      {/* Reviewer Info */}
      <div className="mb-3 flex items-start gap-3">
        <Avatar
          src={review.isAnonymous ? null : review.reviewer?.profile?.avatar}
          name={review.isAnonymous ? 'Anonymous' : review.reviewer?.name || 'User'}
          size="lg"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {review.isAnonymous ? (
              <h4 className="font-semibold text-ink">Anonymous User</h4>
            ) : (
              <Link
                to={`/profile/${review.reviewer?._id}`}
                className="font-semibold text-ink transition-colors hover:text-brand-700"
              >
                {review.reviewer?.name || 'User'}
              </Link>
            )}
            <span className="text-xs text-ink-subtle">
              {formatRelativeTime(review.createdAt)}
            </span>
          </div>

          {/* Rating Stars */}
          <div className="mt-1 flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
            {renderStars(review.rating)}
            <span className="ml-2 text-sm font-semibold text-ink tabular-nums">
              {review.rating}.0
            </span>
            {review.recommendation === true && <Badge variant="success" className="ml-2">Recommended</Badge>}
          </div>
        </div>
      </div>

      {/* Review Comment */}
      <p className="whitespace-pre-line leading-relaxed text-ink">
        {review.comment}
      </p>

      {/* Category Ratings */}
      {review.categories && (
        <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line pt-4 sm:grid-cols-2">
          {categoryRows.map(([key, label]) => review.categories[key] ? (
            <div key={key} className="flex items-center justify-between text-sm">
              <span className="text-ink-muted">{label}</span>
              <div className="flex items-center gap-0.5">
                {renderStars(review.categories[key], 'w-3.5 h-3.5')}
              </div>
            </div>
          ) : null)}
        </div>
      )}
    </article>
  );
}
