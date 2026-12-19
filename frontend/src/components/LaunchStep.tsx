import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  Rocket,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { Campaign } from '../types';

interface LaunchStepProps {
  campaign: Campaign;
  loading: boolean;
  onLaunch: () => Promise<void>;
  onGoToDrafts: () => void;
}

export function LaunchStep({ campaign, loading, onLaunch, onGoToDrafts }: LaunchStepProps) {
  const [confirmed, setConfirmed] = useState(false);

  const planApproved =
    campaign.status === 'PLAN_APPROVED' ||
    campaign.status === 'DRAFTS_READY' ||
    campaign.status === 'LAUNCHED';
  const hasAssets = campaign.assets.length > 0;
  const allApproved = campaign.summary.allAssetsApproved;
  const zeroViolations = campaign.summary.blockingIssues === 0;
  const readyToLaunch = planApproved && hasAssets && allApproved && zeroViolations;

  if (campaign.status === 'LAUNCHED') {
    const totalBudget = campaign.launchEntries.reduce((s, l) => s + l.budget, 0);
    const totalEstRegs = campaign.launchEntries.reduce((s, l) => s + l.estimatedRegistrations, 0);

    return (
      <div style={{ display: 'grid', gap: 18 }}>
        <div className="alert alert-success" style={{ padding: 18, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Rocket size={24} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                Campaigns are LIVE (Simulated Launch)
              </div>
              <div style={{ fontSize: 13 }}>
                Launched by <strong>{campaign.launchedBy}</strong> on{' '}
                {campaign.launchedAt ? new Date(campaign.launchedAt).toLocaleString() : '—'}. All assets are locked for audit compliance.
              </div>
            </div>
          </div>
          <span className="badge badge-success" style={{ fontSize: 12, padding: '5px 12px' }}>
            {campaign.launchEntries.length} Channels Live
          </span>
        </div>

        <div className="metrics-grid">
          <div className="metric-card">
            <div className="metric-label">Live Channels</div>
            <div className="metric-value tabular">{campaign.launchEntries.length}</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Committed Budget</div>
            <div className="metric-value tabular">${totalBudget.toLocaleString()}</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Projected Regs</div>
            <div className="metric-value tabular">{totalEstRegs.toLocaleString()}</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Audit Status</div>
            <div className="metric-value" style={{ fontSize: 18, color: 'var(--success)' }}>Locked & Logged</div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 style={{ fontSize: 16 }}>What Went Live</h3>
            <span className="badge badge-neutral">Simulated Ad Platforms</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>External Campaign ID</th>
                  <th>Budget</th>
                  <th>Est. Regs</th>
                  <th>Tracking URL</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {campaign.launchEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ fontWeight: 600 }}>{entry.channelLabel}</td>
                    <td><code style={{ fontSize: 12 }}>{entry.externalCampaignId}</code></td>
                    <td className="tabular">${entry.budget.toLocaleString()}</td>
                    <td className="tabular">{entry.estimatedRegistrations}</td>
                    <td>
                      <span style={{ fontSize: 12, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {entry.trackingUrl} <ExternalLink size={12} />
                      </span>
                    </td>
                    <td><span className="badge badge-success">{entry.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 style={{ fontSize: 19 }}>4. Pre-Launch Gate & Confirmation</h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
            Launch is strictly gated on the server until every single asset is approved and passes all compliance checks.
          </p>
        </div>
        <span className={`badge ${readyToLaunch ? 'badge-success' : 'badge-warning'}`}>
          {readyToLaunch ? 'Ready to Launch' : 'Gates Pending'}
        </span>
      </div>

      <div className="card-body" style={{ display: 'grid', gap: 18 }}>
        <div style={{ display: 'grid', gap: 10 }}>
          <CheckRow label="Channel plan approved by Marketing user" ok={planApproved} />
          <CheckRow label="Draft ad copy, landing page, and registration form generated" ok={hasAssets} />
          <CheckRow
            label={`Every asset approved (${campaign.summary.approvedAssets} / ${campaign.summary.totalAssets})`}
            ok={allApproved}
          />
          <CheckRow
            label={`Zero compliance violations (${campaign.summary.blockingIssues} found)`}
            ok={zeroViolations}
          />
        </div>

        {!readyToLaunch && (
          <div className="alert alert-warning" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Lock size={16} />
              <span>Complete all remaining asset approvals before launching. Server returns HTTP 422 if bypassed.</span>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToDrafts}>
              Review Pending Assets
            </button>
          </div>
        )}

        <div
          style={{
            padding: 18,
            borderRadius: 12,
            background: readyToLaunch ? 'var(--primary-soft)' : 'var(--bg-subtle)',
            border: `1px solid ${readyToLaunch ? 'var(--primary-border)' : 'var(--border)'}`,
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={17} color={readyToLaunch ? 'var(--primary)' : 'var(--text-muted)'} />
            Human-in-the-Loop Launch Confirmation
          </div>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: readyToLaunch ? 'pointer' : 'not-allowed', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!readyToLaunch}
              onChange={(e) => setConfirmed(e.target.checked)}
              style={{ width: 17, height: 17, marginTop: 2 }}
            />
            <span>
              I confirm that I have reviewed all approved Connected University campaign assets and authorize launching{' '}
              <strong>{campaign.summary.selectedCount} channel(s)</strong> (simulated) for{' '}
              <strong>${campaign.summary.selectedBudget.toLocaleString()}</strong>.
            </span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-success btn-lg"
              disabled={!readyToLaunch || !confirmed || loading}
              onClick={onLaunch}
            >
              <Rocket size={16} />
              {loading ? 'Launching Campaigns...' : 'Confirm & Launch Campaigns'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CheckRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '11px 14px',
        borderRadius: 8,
        border: `1px solid ${ok ? 'var(--success-border)' : 'var(--border)'}`,
        background: ok ? 'var(--success-soft)' : '#fff',
        fontSize: 13.5,
        fontWeight: 500,
      }}
    >
      {ok ? (
        <CheckCircle2 size={17} color="var(--success)" />
      ) : (
        <XCircle size={17} color="var(--danger)" />
      )}
      <span>{label}</span>
    </div>
  );
}
