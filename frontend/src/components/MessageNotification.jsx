import React, { useEffect } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Avatar } from './ui';

export default function MessageNotification({ message, onClose, onClick }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 5000);

    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      onClick={onClick}
      role="status"
      className="fixed right-4 top-20 z-[70] w-full max-w-[20rem] cursor-pointer rounded-xl border border-line bg-white p-4 shadow-overlay transition-shadow hover:shadow-raised motion-safe:animate-slide-in-right"
      style={{ maxWidth: 'calc(100vw - 2rem)' }}
    >
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <Avatar
            src={message.sender?.profile?.avatar}
            name={message.sender?.name}
            alt={message.sender?.name}
            size="lg"
          />
          <span className="absolute -bottom-1 -right-1 rounded-full bg-brand-600 p-1 ring-2 ring-white">
            <MessageSquare className="h-3 w-3 text-white" />
          </span>
        </div>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-semibold text-ink">
                {message.sender?.name}
              </h4>
              <p className="truncate text-xs text-ink-subtle">
                {formatDistanceToNow(new Date(message.createdAt), { addSuffix: true })}
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-0.5 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2 line-clamp-2 break-words text-sm text-ink-muted">
            {message.text}
          </p>
        </div>
      </div>
    </div>
  );
}
