// frontend/src/components/WithdrawalModal.jsx
import React, { useState } from 'react';
import { CreditCard, Building2, Smartphone, ShieldCheck, ArrowLeft, Check, Lock } from 'lucide-react';
import API from '../api';
import { Alert, Badge, Button, Input, Modal, Select, cn } from './ui';

export default function WithdrawalModal({ balance, onClose, onSuccess }) {
  const [step, setStep] = useState(1); // 1: Method, 2: Details, 3: OTP
  const [method, setMethod] = useState('');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState({});
  const [withdrawalId, setWithdrawalId] = useState('');
  const [otp, setOtp] = useState('');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const methods = [
    { id: 'bank', name: 'Bank Transfer', icon: Building2, color: 'blue' },
    { id: 'card', name: 'Card', icon: CreditCard, color: 'purple' },
    { id: 'bkash', name: 'bKash', icon: Smartphone, color: 'pink' },
    { id: 'nagad', name: 'Nagad', icon: Smartphone, color: 'orange' }
  ];

  const handleMethodSelect = (methodId) => {
    setMethod(methodId);
    setStep(2);
    setError('');
  };

  const handleDetailsSubmit = async (e) => {
    e.preventDefault();
    
    if (!amount || parseFloat(amount) <= 0) {
      setError('Please enter a valid amount');
      return;
    }

    if (parseFloat(amount) > balance) {
      setError('Insufficient balance');
      return;
    }

    if (parseFloat(amount) < 100) {
      setError('Minimum withdrawal amount is ৳100');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await API.post('/withdrawals/request', {
        amount: parseFloat(amount),
        method,
        details
      });

      setWithdrawalId(response.data.withdrawalId);
      setGeneratedOtp(response.data.otp); // In production, this would be sent via SMS/Email
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to request withdrawal');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    
    if (otp.length !== 6) {
      setError('Please enter 6-digit OTP');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await API.post('/withdrawals/verify', {
        withdrawalId,
        otp
      });

      alert('Withdrawal successful! ৳' + amount + ' has been withdrawn.');
      onSuccess(response.data.newBalance);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid OTP');
    } finally {
      setLoading(false);
    }
  };

  const renderDetailsForm = () => {
    switch (method) {
      case 'bank':
        return (
          <>
            <Input
              label="Bank name"
              type="text"
              placeholder="Bank Name"
              value={details.bankName || ''}
              onChange={(e) => setDetails({ ...details, bankName: e.target.value })}
              required
            />
            <Input
              label="Account number"
              type="text"
              placeholder="Account Number"
              value={details.accountNumber || ''}
              onChange={(e) => setDetails({ ...details, accountNumber: e.target.value })}
              required
            />
            <Input
              label="Account holder name"
              type="text"
              placeholder="Account Holder Name"
              value={details.accountHolderName || ''}
              onChange={(e) => setDetails({ ...details, accountHolderName: e.target.value })}
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Branch name"
                type="text"
                placeholder="Branch Name"
                value={details.branchName || ''}
                onChange={(e) => setDetails({ ...details, branchName: e.target.value })}
              />
              <Input
                label="Routing number"
                type="text"
                placeholder="Optional"
                value={details.routingNumber || ''}
                onChange={(e) => setDetails({ ...details, routingNumber: e.target.value })}
              />
            </div>
          </>
        );

      case 'card':
        return (
          <>
            <Input
              label="Card number"
              type="text"
              placeholder="Card Number"
              maxLength="19"
              value={details.cardNumber || ''}
              onChange={(e) => setDetails({ ...details, cardNumber: e.target.value })}
              leftIcon={<CreditCard size={16} />}
              required
            />
            <Input
              label="Card holder name"
              type="text"
              placeholder="Card Holder Name"
              value={details.cardHolderName || ''}
              onChange={(e) => setDetails({ ...details, cardHolderName: e.target.value })}
              required
            />
          </>
        );

      case 'bkash':
      case 'nagad':
        return (
          <>
            <Input
              label="Phone number"
              type="tel"
              placeholder="01XXXXXXXXX"
              maxLength="11"
              value={details.phoneNumber || ''}
              onChange={(e) => setDetails({ ...details, phoneNumber: e.target.value })}
              leftIcon={<Smartphone size={16} />}
              required
            />
            <Select
              label="Account type"
              value={details.accountType || 'personal'}
              onChange={(e) => setDetails({ ...details, accountType: e.target.value })}
            >
              <option value="personal">Personal</option>
              <option value="agent">Agent</option>
              <option value="merchant">Merchant</option>
            </Select>
          </>
        );

      default:
        return null;
    }
  };

  const selected = methods.find((m) => m.id === method);
  const stepLabels = ['Method', 'Details', 'Verify'];

  return (
    <Modal
      open
      onClose={onClose}
      title="Withdraw funds"
      description={`Available: ৳${balance.toFixed(2)}`}
      size="md"
    >
      <div className="space-y-5">
        {/* Step indicator */}
        <ol className="flex items-center gap-2" aria-label="Withdrawal steps">
          {stepLabels.map((label, i) => {
            const n = i + 1;
            const done = step > n;
            const current = step === n;
            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    done && 'bg-brand-600 text-white',
                    current && 'bg-brand-50 text-brand-700 ring-2 ring-brand-500',
                    !done && !current && 'bg-surface-sunken text-ink-subtle'
                  )}
                  aria-current={current ? 'step' : undefined}
                >
                  {done ? <Check size={14} /> : n}
                </span>
                <span className={cn('text-xs font-medium', current ? 'text-ink' : 'text-ink-subtle')}>{label}</span>
                {n < stepLabels.length && <span className="h-px flex-1 bg-line" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>

        {/* Error Message */}
        {error && <Alert variant="error">{error}</Alert>}

        {/* Step 1: Select Method */}
        {step === 1 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-ink">Select withdrawal method</h3>
            <div className="grid grid-cols-2 gap-3">
              {methods.map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    onClick={() => handleMethodSelect(m.id)}
                    className="group flex flex-col items-center gap-2 rounded-xl border border-line bg-white p-4 text-center transition-all hover:border-brand-400 hover:bg-brand-50/50 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-muted text-brand-700 ring-1 ring-inset ring-line transition-colors group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-semibold text-ink">{m.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
              <Lock size={12} /> Payout details are encrypted before they are stored.
            </p>
          </div>
        )}

        {/* Step 2: Enter Details */}
        {step === 2 && (
          <form onSubmit={handleDetailsSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => setStep(1)}
                leftIcon={<ArrowLeft size={14} />}
              >
                Back to methods
              </Button>
              {selected && <Badge variant="brand">{selected.name}</Badge>}
            </div>

            <Input
              label="Amount (৳)"
              type="number"
              step="0.01"
              min="100"
              max={balance}
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="text-lg font-semibold tabular-nums"
              hint="Minimum: ৳100"
              required
            />

            <fieldset className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-4">
              <legend className="px-1 text-sm font-semibold text-ink">Payment details</legend>
              {renderDetailsForm()}
            </fieldset>

            <Button type="submit" disabled={loading} loading={loading} fullWidth size="lg">
              {loading ? 'Processing...' : 'Continue'}
            </Button>
          </form>
        )}

        {/* Step 3: OTP Verification */}
        {step === 3 && (
          <form onSubmit={handleOtpSubmit} className="space-y-4">
            <div className="text-center">
              <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
                <ShieldCheck className="h-7 w-7" />
              </span>
              <h3 className="font-display text-base font-semibold text-ink">Enter OTP</h3>
              <p className="mt-1 text-sm text-ink-muted">
                A 6-digit OTP has been sent to your registered email address
              </p>
            </div>

            <input
              type="text"
              maxLength="6"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit OTP"
              placeholder="••••••"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              className="h-14 w-full rounded-xl border border-line-strong bg-white px-4 text-center font-mono text-2xl font-bold tracking-[0.5em] text-ink placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
              required
            />

            <Button
              type="submit"
              disabled={loading || otp.length !== 6}
              loading={loading}
              fullWidth
              size="lg"
            >
              {loading ? 'Verifying...' : 'Verify & Withdraw'}
            </Button>

            <Button type="button" variant="ghost" fullWidth onClick={() => setStep(2)}>
              Back to details
            </Button>
          </form>
        )}
      </div>
    </Modal>
  );
}
