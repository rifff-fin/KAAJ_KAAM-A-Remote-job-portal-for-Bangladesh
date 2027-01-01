// frontend/src/components/FinancialStats.jsx
import React, { useState, useEffect } from 'react';
import { Wallet, TrendingUp, TrendingDown, Hourglass, Download, History } from 'lucide-react';
import API from '../api';
import WithdrawalModal from './WithdrawalModal';
import { Badge, Button, EmptyState, Modal, Skeleton } from './ui';

export default function FinancialStats({ isOwnProfile, userRole }) {
  const [financialData, setFinancialData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyData, setHistoryData] = useState([]);

  useEffect(() => {
    if (isOwnProfile) {
      fetchFinancialSummary();
    }
  }, [isOwnProfile]);

  const fetchFinancialSummary = async () => {
    try {
      setLoading(true);
      const response = await API.get('/withdrawals/summary');
      setFinancialData(response.data);
    } catch (error) {
      console.error('Error fetching financial summary:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchHistory = async () => {
    try {
      if (userRole === 'seller') {
        const response = await API.get('/withdrawals/history?limit=10');
        setHistoryData(response.data.withdrawals);
      } else {
        // Fetch payment history for buyers
        const response = await API.get('/payments/history?limit=10');
        setHistoryData(response.data.payments);
      }
      setShowHistory(true);
    } catch (error) {
      console.error('Error fetching history:', error);
    }
  };

  const handleWithdrawalSuccess = (newBalance) => {
    setFinancialData({
      ...financialData,
      currentBalance: newBalance
    });
    fetchFinancialSummary();
  };

  if (!isOwnProfile) return null;

  if (loading) {
    return (
      <div className="rounded-2xl border border-line bg-white p-6 shadow-card" aria-busy="true">
        <div className="space-y-4">
          <Skeleton className="h-6 w-1/3" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-24" rounded="xl" />
            <Skeleton className="h-24" rounded="xl" />
          </div>
        </div>
      </div>
    );
  }

  const statusVariant = (status) =>
    status === 'completed' ? 'success' : status === 'pending_otp' ? 'warning' : 'danger';

  const tileClass = 'rounded-xl bg-white/[0.07] p-4 ring-1 ring-inset ring-white/10';

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl bg-brand-800 p-5 text-white shadow-raised sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/30 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-inset ring-white/15">
                <Wallet className="h-5 w-5" />
              </span>
              Financial overview
            </h2>
            <button
              onClick={fetchHistory}
              className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3.5 py-2 text-sm font-medium text-white ring-1 ring-inset ring-white/15 transition-colors hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <History className="h-4 w-4" />
              {userRole === 'buyer' ? 'Payment History' : 'History'}
            </button>
          </div>

          {/* Main Balance Card - Sellers Only */}
          {userRole === 'seller' && (
            <div className="mb-4 flex flex-col gap-4 rounded-xl bg-white p-5 text-ink shadow-card sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-medium text-ink-muted">Available balance</p>
                <p className="mt-1 font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums sm:text-4xl">
                  ৳{financialData?.currentBalance?.toFixed(2) || '0.00'}
                </p>
                <p className="mt-1 text-xs text-ink-subtle">{financialData?.currency || 'BDT'} · Minimum withdrawal amount: ৳100</p>
              </div>
              <Button
                size="lg"
                onClick={() => setShowWithdrawalModal(true)}
                disabled={!financialData?.currentBalance || financialData?.currentBalance < 100}
                leftIcon={<Download className="h-5 w-5" />}
              >
                Withdraw
              </Button>
            </div>
          )}

          {/* Stats Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(userRole === 'seller' || userRole === 'freelancer') && (
              <div className={tileClass}>
                <p className="flex items-center gap-2 text-sm text-brand-100">
                  <TrendingUp className="h-4 w-4 text-brand-300" /> Total Earnings
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  ৳{financialData?.totalEarnings?.toFixed(2) || '0.00'}
                </p>
              </div>
            )}

            {(userRole === 'buyer' || userRole === 'client') && (
              <div className={tileClass}>
                <p className="flex items-center gap-2 text-sm text-brand-100">
                  <TrendingDown className="h-4 w-4 text-brand-300" /> Total Spending
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  ৳{financialData?.totalSpending?.toFixed(2) || '0.00'}
                </p>
              </div>
            )}

            {userRole === 'seller' && (
              <div className={tileClass}>
                <p className="flex items-center gap-2 text-sm text-brand-100">
                  <Download className="h-4 w-4 text-brand-300" /> Total Withdrawn
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  ৳{financialData?.totalWithdrawn?.toFixed(2) || '0.00'}
                </p>
              </div>
            )}

            {userRole === 'seller' && financialData?.pendingClearance > 0 && (
              <div className={tileClass}>
                <p className="flex items-center gap-2 text-sm text-brand-100">
                  <Hourglass className="h-4 w-4 text-amber-300" /> Pending Clearance
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  ৳{financialData?.pendingClearance?.toFixed(2) || '0.00'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Transaction History Modal */}
      <Modal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title={userRole === 'buyer' ? 'Payment history' : 'Withdrawal history'}
        size="lg"
      >
        {historyData.length === 0 ? (
          <EmptyState
            icon={<History size={26} />}
            title={userRole === 'buyer' ? 'No payment history yet' : 'No withdrawal history yet'}
          />
        ) : (
          <div className="divide-y divide-line rounded-xl border border-line">
            {historyData.map((item) => (
              <div key={item._id} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="font-display font-bold text-ink tabular-nums">৳{item.amount.toFixed(2)}</p>
                  <p className="text-xs text-ink-subtle">
                    <span className="capitalize">{item.method}</span> · {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                  {userRole === 'buyer' && item.order && (
                    <p className="mt-1 truncate text-xs text-ink-muted">
                      Order: {item.order.title || 'N/A'}
                    </p>
                  )}
                </div>
                <Badge variant={statusVariant(item.status)} dot className="capitalize">
                  {item.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Withdrawal Modal */}
      {showWithdrawalModal && (
        <WithdrawalModal
          balance={financialData?.currentBalance || 0}
          onClose={() => setShowWithdrawalModal(false)}
          onSuccess={handleWithdrawalSuccess}
        />
      )}
    </>
  );
}
