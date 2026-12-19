import { useState } from 'react';
import { Lock, LogOut, ShieldX, Terminal } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { User } from '../types';

interface RestrictedAdvisorScreenProps {
  user: User;
  onLogout: () => void;
}

export function RestrictedAdvisorScreen({ user, onLogout }: RestrictedAdvisorScreenProps) {
  const [probeResult, setProbeResult] = useState<{ status: number; body: string } | null>(null);
  const [probing, setProbing] = useState(false);

  const testApiRestriction = async () => {
    setProbing(true);
    try {
      await api.listCampaigns();
      setProbeResult({ status: 200, body: 'Unexpected success' });
    } catch (err) {
      if (err instanceof ApiError) {
        setProbeResult({
          status: err.status,
          body: JSON.stringify(
            { code: err.code, error: err.message, loggedToAudit: true },
            null,
            2
          ),
        });
      } else {
        setProbeResult({ status: 0, body: 'Network error' });
      }
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="center-gate">
      <div className="gate-card" style={{ maxWidth: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div style={{ width: 52, height: 52, borderRadius: 14, background: 'var(--danger-soft)', border: '1px solid var(--danger-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--danger)' }}>
            <ShieldX size={26} />
          </div>
          <span className="badge badge-danger">403 · Access Restricted</span>
        </div>

        <h2 style={{ fontSize: 24, marginBottom: 10 }}>Campaign Planner Unavailable</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6, marginBottom: 16 }}>
          You are signed in as <strong>{user.name}</strong> ({user.email}) with the role{' '}
          <span className="badge badge-neutral">ADMISSIONS_ADVISOR</span>.
        </p>

        <div className="alert alert-danger" style={{ marginBottom: 18 }}>
          <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Role-Based Policy:</strong> Only verified <strong>Marketing</strong> users can create briefs, approve plans, edit ad copy, launch campaigns, or view audit logs. Admissions Advisors are blocked at both the UI and API layers, and unauthorized attempts are recorded in the Audit Log.
          </div>
        </div>

        <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)', marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Terminal size={14} />
              <span>Verify server-side API enforcement</span>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={testApiRestriction} disabled={probing}>
              {probing ? 'Calling API...' : 'Call GET /api/campaigns'}
            </button>
          </div>
          {probeResult && (
            <pre
              style={{
                marginTop: 10,
                marginBottom: 0,
                padding: 12,
                borderRadius: 8,
                background: '#0f172a',
                color: '#fca5a5',
                fontSize: 12,
                overflowX: 'auto',
              }}
            >
              {`HTTP ${probeResult.status}\n${probeResult.body}`}
            </pre>
          )}
        </div>

        <button type="button" className="btn btn-primary" onClick={onLogout} style={{ width: '100%' }}>
          <LogOut size={15} />
          Sign Out & Switch Account
        </button>
      </div>
    </div>
  );
}
