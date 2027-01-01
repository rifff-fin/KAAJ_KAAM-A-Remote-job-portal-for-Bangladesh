// frontend/src/components/PaymentModal.jsx
import React, { useState } from 'react';
import { CreditCard, Smartphone, Building2, Wallet, ShieldCheck, ArrowLeft, Lock } from 'lucide-react';
import API from '../api';
import { Alert, Badge, Button, Input, Modal } from './ui';

export default function PaymentModal({ isOpen, onClose, onSuccess, order, setToast }) {
  const [step, setStep] = useState(1); // 1: Payment Method, 2: Payment Details, 3: OTP
  const [method, setMethod] = useState('');
  const [details, setDetails] = useState({});
  const [paymentId, setPaymentId] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const paymentMethods = [
    { id: 'bkash', name: 'bKash', icon: '💳', color: 'bg-pink-500' },
    { id: 'nagad', name: 'Nagad', icon: '📱', color: 'bg-orange-500' },
    { id: 'card', name: 'Card', icon: '💳', color: 'bg-blue-500' },
    { id: 'bank', name: 'Bank Transfer', icon: '🏦', color: 'bg-green-500' }
  ];

  const handleMethodSelect = (methodId) => {
    setMethod(methodId);
    setDetails({});
    setError('');
    setStep(2);
  };

  const handleBack = () => {
    if (step === 2) {
      setStep(1);
      setMethod('');
      setDetails({});
      setError('');
    } else if (step === 3) {
      setStep(2);
      setOtp('');
      setError('');
    }
  };

  const handleSubmitDetails = async () => {
    setError('');
    
    // Validate details based on payment method
    if (method === 'bkash' || method === 'nagad') {
      if (!details.phoneNumber || details.phoneNumber.length !== 11) {
        setError('Please enter a valid 11-digit phone number');
        return;
      }
      if (!details.transactionId) {
        setError('Please enter transaction ID');
        return;
      }
    } else if (method === 'card') {
      if (!details.lastFourDigits || details.lastFourDigits.length !== 4) {
        setError('Please enter last 4 digits of card');
        return;
      }
      if (!details.transactionId) {
        setError('Please enter transaction ID');
        return;
      }
    } else if (method === 'bank') {
      if (!details.accountNumber) {
        setError('Please enter account number');
        return;
      }
      if (!details.transactionId) {
        setError('Please enter transaction ID');
        return;
      }
    }

    setLoading(true);
    try {
      const response = await API.post('/payments/request', {
        orderId: order._id,
        method,
        details
      });

      if (response.data.paymentId) {
        setPaymentId(response.data.paymentId);
        setError('');
        setStep(3);
      } else {
        setError('Failed to process payment request');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to process payment request');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    if (otp.length !== 6) {
      setError('Please enter 6-digit OTP');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await API.post('/payments/verify', {
        paymentId,
        otp
      });

      if (setToast) {
        setToast({ message: 'Payment completed successfully! The seller can now start working.', type: 'success' });
      }
      onSuccess(response.data.order);
      handleClose();
    } catch (err) {
      const errorMsg = err.response?.data?.message || 'Invalid OTP. Please try again.';
      setError(errorMsg);
      
      if (errorMsg.includes('failed') || errorMsg.includes('expired')) {
        if (setToast) {
          setToast({ message: errorMsg, type: 'error' });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setStep(1);
    setMethod('');
    setDetails({});
    setPaymentId('');
    setOtp('');
    setError('');
    setLoading(false);
    onClose();
  };

  if (!isOpen || !order) return null;

  const methodIcons = { bkash: Smartphone, nagad: Smartphone, card: CreditCard, bank: Building2 };
  const selectedMethod = paymentMethods.find((pm) => pm.id === method);

  return (
    <Modal open onClose={handleClose} title="Secure payment" size="md">
      <div className="space-y-5">
        {/* Order Summary */}
        <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Order</p>
          <p className="mt-0.5 font-semibold text-ink">{order.title}</p>
          <div className="mt-3 flex items-end justify-between gap-3 border-t border-brand-100 pt-3">
            <span className="text-sm text-ink-muted">Amount to pay</span>
            <span className="font-display text-2xl font-bold text-brand-700 tabular-nums">৳{order.price}</span>
          </div>
        </div>

        {/* Error Message */}
        {error && <Alert variant="error">{error}</Alert>}

        {/* Step 1: Select Payment Method */}
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-ink">Select payment method</p>
            <div className="grid grid-cols-2 gap-3">
              {paymentMethods.map((pm) => {
                const Icon = methodIcons[pm.id] || Wallet;
                return (
                  <button
                    key={pm.id}
                    onClick={() => handleMethodSelect(pm.id)}
                    className="group flex flex-col items-center gap-2 rounded-xl border border-line bg-white p-4 text-center transition-all hover:border-brand-400 hover:bg-brand-50/50 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-muted text-brand-700 ring-1 ring-inset ring-line transition-colors group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-semibold text-ink">{pm.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
              <Lock size={12} /> Held in escrow until you approve the delivery. Payment details are stored encrypted.
            </p>
          </div>
        )}

        {/* Step 2: Enter Payment Details */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Button variant="link" size="sm" onClick={handleBack} leftIcon={<ArrowLeft size={14} />}>
                Back
              </Button>
              <Badge variant="brand">Payment via {selectedMethod?.name || method.toUpperCase()}</Badge>
            </div>

            {(method === 'bkash' || method === 'nagad') && (
              <>
                <Input
                  label="Phone number"
                  type="tel"
                  value={details.phoneNumber || ''}
                  onChange={(e) => setDetails({ ...details, phoneNumber: e.target.value })}
                  placeholder="01XXXXXXXXX"
                  maxLength="11"
                  leftIcon={<Smartphone size={16} />}
                />
                <Input
                  label="Transaction ID"
                  type="text"
                  value={details.transactionId || ''}
                  onChange={(e) => setDetails({ ...details, transactionId: e.target.value })}
                  placeholder="Enter transaction ID"
                />
              </>
            )}

            {method === 'card' && (
              <>
                <Input
                  label="Last 4 digits of card"
                  type="text"
                  value={details.lastFourDigits || ''}
                  onChange={(e) => setDetails({ ...details, lastFourDigits: e.target.value })}
                  placeholder="1234"
                  maxLength="4"
                  leftIcon={<CreditCard size={16} />}
                />
                <Input
                  label="Transaction ID"
                  type="text"
                  value={details.transactionId || ''}
                  onChange={(e) => setDetails({ ...details, transactionId: e.target.value })}
                  placeholder="Enter transaction ID"
                />
              </>
            )}

            {method === 'bank' && (
              <>
                <Input
                  label="Account number"
                  type="text"
                  value={details.accountNumber || ''}
                  onChange={(e) => setDetails({ ...details, accountNumber: e.target.value })}
                  placeholder="Enter account number"
                  leftIcon={<Building2 size={16} />}
                />
                <Input
                  label="Transaction ID"
                  type="text"
                  value={details.transactionId || ''}
                  onChange={(e) => setDetails({ ...details, transactionId: e.target.value })}
                  placeholder="Enter transaction ID"
                />
              </>
            )}

            <Button onClick={handleSubmitDetails} disabled={loading} loading={loading} fullWidth size="lg">
              {loading ? 'Processing...' : 'Continue to OTP'}
            </Button>
          </div>
        )}

        {/* Step 3: OTP Verification */}
        {step === 3 && (
          <div className="space-y-4">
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
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              maxLength="6"
              className="h-14 w-full rounded-xl border border-line-strong bg-white px-4 text-center font-mono text-2xl font-bold tracking-[0.5em] text-ink placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />

            <Button
              onClick={handleVerifyOTP}
              disabled={loading || otp.length !== 6}
              loading={loading}
              fullWidth
              size="lg"
            >
              {loading ? 'Verifying...' : 'Verify & Complete Payment'}
            </Button>

            <Button variant="ghost" fullWidth onClick={handleBack} disabled={loading}>
              Back to Payment Details
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
