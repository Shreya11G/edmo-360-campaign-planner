import { useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, Mail, RefreshCw, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { EmailVerificationInfo, User } from '../types';

interface VerifyEmailScreenProps {
  user: User;
  verificationInfo: EmailVerificationInfo;
  onVerified: (user: User) => void;
  onUpdatedInfo: (info: EmailVerificationInfo) => void;
  onLogout: () => void;
}

export function VerifyEmailScreen({
  user,
  onVerified,
  onUpdatedInfo,
  onLogout,
}: VerifyEmailScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await api.verifyEmail({ code });
      onVerified(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const res = await api.resendVerification();
      onUpdatedInfo({
        required: true,
        expiresAt: res.expiresAt,
      });
      setNotice(res.message || `A fresh verification code has been emailed to ${user.email}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="center-gate">
      <div className="gate-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--primary-soft)', border: '1px solid var(--primary-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
            <Mail size={24} />
          </div>
          <span className="badge badge-warning">Verification Required</span>
        </div>

        <h2 style={{ fontSize: 24, marginBottom: 8 }}>Check your email inbox</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.55, marginBottom: 18 }}>
          Hi <strong>{user.name}</strong>, we sent a 6-digit verification code and confirmation link to{' '}
          <strong>{user.email}</strong>. Enter the code below (or click the link in your email) to unlock your account.
        </p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 14 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="alert alert-success" style={{ marginBottom: 14 }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleVerify} style={{ display: 'grid', gap: 14 }}>
          <div className="field">
            <label htmlFor="otp">6-Digit Verification Code</label>
            <input
              id="otp"
              className="input otp-input"
              maxLength={6}
              inputMode="numeric"
              placeholder="••••••"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={loading || code.length !== 6}>
            {loading ? 'Verifying...' : 'Verify Email & Continue'}
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleResend} disabled={resending}>
            <RefreshCw size={13} />
            {resending ? 'Sending...' : 'Resend Verification Email'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
            <LogOut size={13} />
            Sign Out
          </button>
        </div>

        <div style={{ marginTop: 14, fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
          <ShieldAlert size={13} />
          <span>Didn't see it? Check spam/junk. Codes expire after 15 minutes.</span>
        </div>
      </div>
    </div>
  );
}
