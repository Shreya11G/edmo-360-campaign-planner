import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  MailCheck,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { AuthConfig, EmailVerificationInfo, ProviderStatus, User } from '../types';

interface AuthScreenProps {
  initialNotice?: { type: 'success' | 'error'; text: string } | null;
  onAuthenticated: (payload: {
    token: string;
    user: User;
    emailVerification: EmailVerificationInfo;
    provider: ProviderStatus;
  }) => void;
}

export function AuthScreen({ initialNotice, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'MARKETING' | 'ADMISSIONS_ADVISOR'>('MARKETING');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<AuthConfig>({
    eduRestricted: false,
    inviteCodeRequiredForMarketing: false,
    emailConfigured: true,
  });

  useEffect(() => {
    api
      .authConfig()
      .then((res) => setConfig(res))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        onAuthenticated(res);
      } else {
        const res = await api.register({
          name,
          email,
          password,
          role,
          ...(config.inviteCodeRequiredForMarketing && role === 'MARKETING'
            ? { inviteCode }
            : {}),
        });
        onAuthenticated(res);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach server. Check that the backend API is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div>
          <div className="brand-mark">
            <span className="brand-icon">
              <Sparkles size={19} />
            </span>
            <span>EDMO 360</span>
          </div>
          <p style={{ color: '#94a3b8', fontSize: 13, marginTop: 8 }}>
            Connected University · Agentic Admissions Marketing
          </p>
        </div>

        <div style={{ position: 'relative', zIndex: 2 }}>
          <span
            className="badge"
            style={{
              background: 'rgba(99,102,241,0.22)',
              color: '#c7d2fe',
              borderColor: 'rgba(165,180,252,0.3)',
              marginBottom: 18,
            }}
          >
            Human-in-the-Loop Governance
          </span>
          <h1 className="hero-headline">
            Turn event briefs into compliant, launch-ready campaigns.
          </h1>
          <p className="hero-sub">
            AI agents draft multi-channel plans, ad copy, landing pages, and registration forms. People review every compliance check, approve what matters, and control launch.
          </p>

          <div className="hero-features">
            <div className="hero-feature">
              <span className="hero-feature-icon"><MailCheck size={15} /></span>
              <span><strong>Verified Email Required</strong> — Real OTP & verification link sent via email before planner access.</span>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon"><Lock size={15} /></span>
              <span><strong>Role-Based Entry</strong> — Marketing gets full access; Admissions Advisors are strictly blocked in UI & API.</span>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon"><ShieldCheck size={15} /></span>
              <span><strong>Server Compliance Engine</strong> — Blocks character overages, admission promises, and missing email consent.</span>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon"><CheckCircle2 size={15} /></span>
              <span><strong>Pluggable LLM Layer</strong> — Works offline with templates or connects live to Groq via environment key.</span>
            </div>
          </div>
        </div>

        <p style={{ color: '#64748b', fontSize: 12 }}>
          Connected University · EDMO 360 Campaign Planner
        </p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 22 }}>
              {mode === 'login' ? 'Sign in to EDMO 360' : 'Create your account'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
              {mode === 'login'
                ? 'Access the Connected University campaign workspace.'
                : config.eduRestricted
                ? 'Only verified .edu email addresses can register.'
                : 'A verification code and link will be emailed to you.'}
            </p>
          </div>

          <div className="tabs-toggle">
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => { setMode('login'); setError(null); }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'active' : ''}
              onClick={() => { setMode('register'); setError(null); }}
            >
              Create Account
            </button>
          </div>

          {initialNotice && (
            <div
              className={`alert ${initialNotice.type === 'success' ? 'alert-success' : 'alert-danger'}`}
              style={{ marginBottom: 16 }}
            >
              {initialNotice.type === 'success' ? (
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <span>{initialNotice.text}</span>
            </div>
          )}

          {mode === 'register' && !config.emailConfigured && (
            <div className="alert alert-warning" style={{ marginBottom: 16 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Email delivery is not configured on the server yet. Add <code>RESEND_API_KEY</code> or SMTP credentials in <code>backend/.env</code> to enable account signups.
              </span>
            </div>
          )}

          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 16 }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
            {mode === 'register' && (
              <div className="field">
                <label htmlFor="name">Full Name</label>
                <input
                  id="name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">
                <span>Email Address</span>
                {config.eduRestricted && <span className="badge badge-warning">.edu only</span>}
              </label>
              <input
                id="email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={config.eduRestricted ? 'name@university.edu' : 'name@example.edu'}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                minLength={mode === 'register' ? 8 : 1}
                required
              />
            </div>

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="role">Institutional Role</label>
                <select
                  id="role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'MARKETING' | 'ADMISSIONS_ADVISOR')}
                >
                  <option value="MARKETING">Marketing User (Full Planner Access)</option>
                  <option value="ADMISSIONS_ADVISOR">Admissions Advisor (Restricted — Blocked)</option>
                </select>
              </div>
            )}

            {mode === 'register' && config.inviteCodeRequiredForMarketing && role === 'MARKETING' && (
              <div className="field">
                <label htmlFor="inviteCode">Marketing Team Invite Code</label>
                <input
                  id="inviteCode"
                  className="input"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter team invite code"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={loading}
              style={{ width: '100%', marginTop: 4 }}
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account & Verify Email'}
              <ArrowRight size={15} />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
