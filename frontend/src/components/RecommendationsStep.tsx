import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  DollarSign,
  Lock,
  RefreshCw,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { Campaign, ChannelRecommendation } from '../types';

interface RecommendationsStepProps {
  campaign: Campaign;
  loading: boolean;
  onRegenerate: () => Promise<void>;
  onUpdateRec: (recId: string, body: { budget?: number; isSelected?: boolean }) => Promise<void>;
  onApprovePlan: () => Promise<void>;
  onGoToDrafts: () => void;
}

export function RecommendationsStep({
  campaign,
  loading,
  onRegenerate,
  onUpdateRec,
  onApprovePlan,
  onGoToDrafts,
}: RecommendationsStepProps) {
  const isLocked = campaign.status === 'LAUNCHED';
  const [editingBudgets, setEditingBudgets] = useState<Record<string, string>>({});

  const selectedRecs = campaign.recommendations.filter((r) => r.isSelected);
  const selectedBudget = selectedRecs.reduce((sum, r) => sum + r.budget, 0);
  const selectedRegs = selectedRecs.reduce((sum, r) => sum + r.estimatedRegistrations, 0);
  const goalPct = campaign.registrationGoal > 0 ? Math.round((selectedRegs / campaign.registrationGoal) * 100) : 0;
  const overBudget = selectedBudget > campaign.paidBudget;
  const planApproved =
    campaign.status === 'PLAN_APPROVED' ||
    campaign.status === 'DRAFTS_READY' ||
    campaign.status === 'LAUNCHED';

  const commitBudget = async (rec: ChannelRecommendation) => {
    const raw = editingBudgets[rec.id];
    if (raw === undefined) return;
    const numeric = Math.max(0, Number(raw) || 0);
    setEditingBudgets((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });
    if (numeric !== rec.budget) {
      await onUpdateRec(rec.id, { budget: numeric });
    }
  };

  if (campaign.recommendations.length === 0) {
    return (
      <div className="card">
        <div className="card-body" style={{ textAlign: 'center', padding: 48 }}>
          <TrendingUp size={36} color="var(--primary)" style={{ marginBottom: 12 }} />
          <h3 style={{ fontSize: 19, marginBottom: 8 }}>No channel recommendations yet</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13.5, marginBottom: 20 }}>
            Generate 6 tailored campaign options from your event brief with editable budgets and cost-per-registration math.
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={onRegenerate} disabled={loading}>
            <RefreshCw size={15} />
            {loading ? 'Generating...' : 'Generate Recommendations'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-label">Selected Channels</div>
          <div className="metric-value tabular">
            {selectedRecs.length} <span style={{ fontSize: 15, color: 'var(--text-muted)', fontWeight: 500 }}>/ {campaign.recommendations.length}</span>
          </div>
          <div className="metric-foot">Pick channels to include in plan</div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Selected Budget</div>
          <div className="metric-value tabular" style={{ color: overBudget ? 'var(--danger)' : 'var(--text-primary)' }}>
            ${selectedBudget.toLocaleString()}
          </div>
          <div className="metric-foot tabular">
            Brief budget: ${campaign.paidBudget.toLocaleString()} {overBudget ? '(over!)' : ''}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Est. Registrations</div>
          <div className="metric-value tabular" style={{ color: selectedRegs >= campaign.registrationGoal ? 'var(--success)' : 'var(--text-primary)' }}>
            {selectedRegs.toLocaleString()}
          </div>
          <div className="metric-foot tabular">Goal: {campaign.registrationGoal.toLocaleString()} registrants</div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Goal Coverage</div>
          <div className="metric-value tabular">{goalPct}%</div>
          <div className="progress-track" style={{ marginTop: 8 }}>
            <div
              className={`progress-fill ${goalPct >= 100 ? 'good' : ''}`}
              style={{ width: `${Math.min(100, goalPct)}%` }}
            />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19 }}>2. Campaign Channel Recommendations</h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Each channel calculates estimated registrations as <strong>budget ÷ cost per registration</strong>.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {planApproved && (
            <span className="badge badge-success">
              <CheckCircle2 size={12} /> Plan Approved
            </span>
          )}
          {!isLocked && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRegenerate} disabled={loading}>
              <RefreshCw size={13} /> Regenerate All
            </button>
          )}
        </div>
      </div>

      <div className="rec-grid">
        {campaign.recommendations.map((rec) => {
          const displayedBudget = editingBudgets[rec.id] ?? String(rec.budget);
          const previewRegs = Math.floor((Math.max(0, Number(displayedBudget) || 0)) / rec.costPerRegistration);

          return (
            <div key={rec.id} className={`rec-card ${rec.isSelected ? 'selected' : ''}`}>
              <div className="rec-top">
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: isLocked ? 'default' : 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rec.isSelected}
                    disabled={isLocked}
                    onChange={(e) => onUpdateRec(rec.id, { isSelected: e.target.checked })}
                    style={{ width: 17, height: 17, marginTop: 2, accentColor: 'var(--primary)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                      {rec.channelLabel}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>
                      CPR: <strong className="tabular">${rec.costPerRegistration}</strong> / registration
                    </div>
                  </div>
                </label>

                <div style={{ display: 'flex', gap: 6 }}>
                  {rec.isApproved && <span className="badge badge-success">Approved</span>}
                  {!rec.isApproved && rec.isSelected && <span className="badge badge-primary">Selected</span>}
                </div>
              </div>

              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.48 }}>
                <div><strong>Audience:</strong> {rec.audience}</div>
                <div style={{ marginTop: 5 }}><strong>Why:</strong> {rec.reason}</div>
              </div>

              <div className="rec-footer">
                <div className="field">
                  <label htmlFor={`budget-${rec.id}`}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <DollarSign size={12} /> Budget (USD)
                    </span>
                  </label>
                  <input
                    id={`budget-${rec.id}`}
                    type="number"
                    min={0}
                    step={25}
                    className="input tabular"
                    value={displayedBudget}
                    disabled={isLocked}
                    onChange={(e) =>
                      setEditingBudgets((prev) => ({ ...prev, [rec.id]: e.target.value }))
                    }
                    onBlur={() => commitBudget(rec)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </div>

                <div style={{ padding: '9px 12px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    Est. Registrations
                  </div>
                  <div className="tabular" style={{ fontSize: 19, fontWeight: 800, color: 'var(--primary)' }}>
                    {previewRegs}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky-summary-bar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Selected Total</div>
            <div className="tabular" style={{ fontSize: 18, fontWeight: 800 }}>
              ${selectedBudget.toLocaleString()} <span style={{ fontSize: 13, fontWeight: 400, color: '#94a3b8' }}>/ ${campaign.paidBudget.toLocaleString()}</span>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Target size={12} /> Projected vs Goal
            </div>
            <div className="tabular" style={{ fontSize: 18, fontWeight: 800, color: selectedRegs >= campaign.registrationGoal ? '#6ee7b7' : '#fcd34d' }}>
              {selectedRegs} / {campaign.registrationGoal} regs ({goalPct}%)
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {isLocked ? (
            <button type="button" className="btn btn-secondary" onClick={onGoToDrafts}>
              <Lock size={14} /> View Approved Drafts
            </button>
          ) : (
            <>
              {planApproved && (
                <button type="button" className="btn btn-secondary" onClick={onGoToDrafts}>
                  Go to Drafts & Checks <ArrowRight size={14} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-success btn-lg"
                disabled={loading || selectedRecs.length === 0}
                onClick={onApprovePlan}
              >
                <CheckCircle2 size={16} />
                {loading ? 'Approving...' : planApproved ? 'Re-Approve & Generate Drafts' : 'Approve Plan & Generate Drafts'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
