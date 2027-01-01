import React from 'react';
import { Calendar, Wallet, Package, CheckCircle, Clock, FileText, Link as LinkIcon, Paperclip, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Badge, Button, Modal } from './ui';

const fileName = (file) => {
  const name = file.split(/[\\/]/).pop();
  try { return decodeURIComponent(name); } catch { return name; }
};

function OrderDetailsModal({ order, onClose }) {
  const formatDate = (date) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    return d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatCurrency = (amount) => {
    return `৳${amount?.toLocaleString() || 0}`;
  };

  const statusVariant = {
    pending: 'warning',
    activated: 'info',
    in_progress: 'brand',
    delivered: 'info',
    completed: 'success',
  }[order.status] || 'danger';

  const paymentVariant =
    order.paymentStatus === 'completed' ? 'success' : order.paymentStatus === 'pending' ? 'warning' : 'neutral';

  return (
    <Modal
      open
      onClose={onClose}
      title="Order details"
      description={<span className="font-mono text-xs">Order ID: {order._id}</span>}
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-5">
        {/* Order Info */}
        <Section icon={<Package className="h-4 w-4" />} title="Order information">
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoItem label="Title" value={order.title} />
            <InfoItem
              label="Status"
              value={<Badge variant={statusVariant} dot className="capitalize">{order.status}</Badge>}
            />
            <InfoItem label="Buyer" value={order.buyer?.name || 'N/A'} />
            <InfoItem label="Seller" value={order.seller?.name || 'N/A'} />
            <InfoItem label="Price" value={formatCurrency(order.price)} />
            <InfoItem label="Delivery Days" value={`${order.deliveryDays} days`} />
          </div>
        </Section>

        {/* Payment Information */}
        <Section icon={<Wallet className="h-4 w-4" />} title="Payment information">
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoItem
              label="Payment Status"
              value={<Badge variant={paymentVariant} dot className="capitalize">{order.paymentStatus}</Badge>}
            />
            <InfoItem
              label="Total Amount"
              value={order.totalAmount ? formatCurrency(order.totalAmount) : 'N/A'}
            />
            <InfoItem
              label="Commission (10%)"
              value={order.commission ? formatCurrency(order.commission) : 'N/A'}
            />
            <InfoItem
              label="Seller Amount (90%)"
              value={order.sellerAmount ? formatCurrency(order.sellerAmount) : 'N/A'}
            />
            {order.paymentCompletedAt && (
              <InfoItem
                label="Payment Cleared At"
                value={
                  <div className="flex items-start gap-2 text-emerald-700">
                    <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-medium">{formatDate(order.paymentCompletedAt)}</div>
                      <div className="text-xs font-normal text-ink-subtle">
                        {formatDistanceToNow(new Date(order.paymentCompletedAt), { addSuffix: true })}
                      </div>
                    </div>
                  </div>
                }
              />
            )}
            {order.paymentDeadline && order.paymentStatus !== 'completed' && (
              <InfoItem
                label="Payment Deadline"
                value={
                  <div className="flex items-start gap-2 text-amber-700">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-medium">{formatDate(order.paymentDeadline)}</div>
                      <div className="text-xs font-normal text-ink-subtle">
                        {formatDistanceToNow(new Date(order.paymentDeadline), { addSuffix: true })}
                      </div>
                    </div>
                  </div>
                }
              />
            )}
          </div>
        </Section>

        {/* Delivery Information */}
        {order.delivery && order.delivery.deliveredAt && (
          <Section icon={<Send className="h-4 w-4" />} title="Delivery information">
            <div className="space-y-4">
              <InfoItem
                label="Delivered At"
                value={
                  <div className="flex items-start gap-2 text-brand-700">
                    <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-medium">{formatDate(order.delivery.deliveredAt)}</div>
                      <div className="text-xs font-normal text-ink-subtle">
                        {formatDistanceToNow(new Date(order.delivery.deliveredAt), { addSuffix: true })}
                      </div>
                    </div>
                  </div>
                }
              />

              {order.delivery.description && (
                <div>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-subtle">
                    <FileText className="h-3.5 w-3.5" />
                    Work Description
                  </p>
                  <p className="whitespace-pre-wrap rounded-lg border border-line bg-white p-3 text-sm text-ink-muted">
                    {order.delivery.description}
                  </p>
                </div>
              )}

              {order.delivery.notes && (
                <div>
                  <p className="mb-1 text-xs font-medium text-ink-subtle">Additional Notes</p>
                  <p className="whitespace-pre-wrap rounded-lg border border-line bg-white p-3 text-sm text-ink-muted">
                    {order.delivery.notes}
                  </p>
                </div>
              )}

              {order.delivery.link && (
                <div>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-subtle">
                    <LinkIcon className="h-3.5 w-3.5" />
                    Work Link
                  </p>
                  <a
                    href={order.delivery.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800"
                  >
                    {order.delivery.link}
                  </a>
                </div>
              )}

              {order.delivery.files && order.delivery.files.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium text-ink-subtle">
                    Attached Files ({order.delivery.files.length})
                  </p>
                  <ul className="divide-y divide-line rounded-lg border border-line bg-white">
                    {order.delivery.files.map((file, index) => (
                      <li key={index} className="flex items-center gap-2 px-3 py-2 text-sm text-ink-muted">
                        <Paperclip className="h-4 w-4 shrink-0 text-ink-subtle" />
                        {/^https?:\/\//.test(file) ? (
                          <a
                            href={file}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="truncate font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800"
                          >
                            {fileName(file)}
                          </a>
                        ) : (
                          <span className="truncate">{fileName(file)}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Section>
        )}

        {/* Timeline */}
        <Section icon={<Calendar className="h-4 w-4" />} title="Timeline">
          <ol className="relative space-y-4 border-l border-line pl-5">
            <TimelineItem
              label="Order Created"
              date={order.createdAt}
              icon={<Package className="h-3.5 w-3.5" />}
            />
            {order.activatedAt && (
              <TimelineItem
                label="Order Activated"
                date={order.activatedAt}
                icon={<CheckCircle className="h-3.5 w-3.5" />}
              />
            )}
            {order.paymentCompletedAt && (
              <TimelineItem
                label="Payment Cleared"
                date={order.paymentCompletedAt}
                icon={<Wallet className="h-3.5 w-3.5" />}
              />
            )}
            {order.startDate && (
              <TimelineItem
                label="Work Started"
                date={order.startDate}
                icon={<Clock className="h-3.5 w-3.5" />}
              />
            )}
            {order.delivery?.deliveredAt && (
              <TimelineItem
                label="Order Delivered"
                date={order.delivery.deliveredAt}
                icon={<Send className="h-3.5 w-3.5" />}
              />
            )}
            {order.completionDate && (
              <TimelineItem
                label="Order Completed"
                date={order.completionDate}
                icon={<CheckCircle className="h-3.5 w-3.5" />}
              />
            )}
          </ol>
        </Section>
      </div>
    </Modal>
  );
}

function Section({ icon, title, children }) {
  return (
    <section className="rounded-xl border border-line bg-surface-muted/50 p-4">
      <h3 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-wide text-ink-muted">
        <span className="text-brand-600">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function InfoItem({ label, value }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-ink-subtle">{label}</p>
      <div className="text-sm font-medium text-ink">{value}</div>
    </div>
  );
}

function TimelineItem({ label, date, icon }) {
  const formatDate = (date) => {
    if (!date) return '';
    const d = new Date(date);
    return d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <li className="relative">
      <span className="absolute -left-[31px] top-0 flex h-5 w-5 items-center justify-center rounded-full bg-white text-brand-600 ring-1 ring-line">
        {icon}
      </span>
      <p className="text-sm font-medium text-ink">{label}</p>
      <p className="text-xs text-ink-muted">
        {formatDate(date)}{date && !isNaN(new Date(date).getTime()) && ` · ${formatDistanceToNow(new Date(date), { addSuffix: true })}`}
      </p>
    </li>
  );
}

export default OrderDetailsModal;
