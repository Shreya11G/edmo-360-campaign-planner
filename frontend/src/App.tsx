import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Cpu,
  LogOut,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AuditLogView } from './components/AuditLogView';
import { AuthScreen } from './components/AuthScreen';
import { CampaignBriefStep } from './components/CampaignBriefStep';
import { ChatDrawer } from './components/ChatDrawer';
import { DraftsAndChecksStep } from './components/DraftsAndChecksStep';
import { LaunchStep } from './components/LaunchStep';
import { RecommendationsStep } from './components/RecommendationsStep';
import { RestrictedAdvisorScreen } from './components/RestrictedAdvisorScreen';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';
import { api, ApiError, getStoredToken, setStoredToken } from './lib/api';
import type {
  BriefFormPayload,
  Campaign,
  ChannelConfig,
  EmailVerificationInfo,
  ProviderStatus,
  User,
} from './types';

type ActiveStep = 'brief' | 'recommendations' | 'drafts' | 'launch' | 'audit';

const STATUS_SHORT: Record<string, string> = {
  BRIEF_CREATED: 'Brief',
  RECOMMENDATIONS_READY: 'Recs',
  PLAN_APPROVED: 'Plan OK',
  DRAFTS_READY: 'Drafts',
  LAUNCHED: 'Live',
};

export function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [verificationInfo, setVerificationInfo] = useState<EmailVerificationInfo>({ required: false });
  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [channels, setChannels] = useState<ChannelConfig[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeCampaign, setActiveCampaign] = useState<Campaign | null>(null);
  const [step, setStep] = useState<ActiveStep>('brief');
  const [loading, setLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'success' | 'error' } | null>(null);

  const showToast = useCallback((msg: string, type: 'info' | 'success' | 'error' = 'info') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  const loadPlannerData = useCallback(async (preferredId?: string | null) => {
    const [chRes, cmpRes] = await Promise.all([api.channels(), api.listCampaigns()]);
    setChannels(chRes.channels);
    setCampaigns(cmpRes.campaigns);
    setProvider(cmpRes.provider);

    const targetId = preferredId !== undefined ? preferredId : cmpRes.campaigns[0]?.id ?? null;
    if (targetId) {
      const detail = await api.getCampaign(targetId);
      setActiveCampaignId(targetId);
      setActiveCampaign(detail.campaign);
      if (detail.campaign.status === 'LAUNCHED') setStep('launch');
      else if (detail.campaign.status === 'DRAFTS_READY') setStep('drafts');
      else if (detail.campaign.status === 'PLAN_APPROVED') setStep('drafts');
      else if (detail.campaign.status === 'RECOMMENDATIONS_READY') setStep('recommendations');
      else setStep('brief');
    } else {
      setActiveCampaignId(null);
      setActiveCampaign(null);
      setStep('brief');
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verify_token');
    if (verifyToken) {
      // Remove token from URL immediately for hygiene
      window.history.replaceState({}, '', window.location.pathname);
      api
        .verifyEmailLink(verifyToken)
        .then((res) => {
          setAuthNotice({ type: 'success', text: res.message || 'Email verified! You can now sign in.' });
          setUser((curr) => (curr && curr.id === res.user.id ? res.user : curr));
        })
        .catch((err) => {
          setAuthNotice({
            type: 'error',
            text: err instanceof ApiError ? err.message : 'Verification link is invalid or expired.',
          });
        });
    }

    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then(async (res) => {
        setUser(res.user);
        setVerificationInfo(res.emailVerification);
        setProvider(res.provider);
        if (res.user.emailVerified && res.user.role === 'MARKETING') {
          await loadPlannerData();
        }
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [loadPlannerData]);

  const syncCampaign = useCallback((updated: Campaign) => {
    setActiveCampaign(updated);
    setActiveCampaignId(updated.id);
    setCampaigns((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
  }, []);

  const handleAuthenticated = async (payload: {
    token: string;
    user: User;
    emailVerification: EmailVerificationInfo;
    provider: ProviderStatus;
  }) => {
    setStoredToken(payload.token);
    setUser(payload.user);
    setVerificationInfo(payload.emailVerification);
    setProvider(payload.provider);
    if (payload.user.emailVerified && payload.user.role === 'MARKETING') {
      await loadPlannerData();
    }
  };

  const handleVerified = async (verifiedUser: User) => {
    setUser(verifiedUser);
    setVerificationInfo({ required: false });
    showToast('Email verified! Welcome to EDMO 360.', 'success');
    if (verifiedUser.role === 'MARKETING') {
      await loadPlannerData();
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setCampaigns([]);
    setActiveCampaign(null);
    setActiveCampaignId(null);
    setChatOpen(false);
  };

  const selectCampaign = async (id: string) => {
    setLoading(true);
    try {
      const detail = await api.getCampaign(id);
      syncCampaign(detail.campaign);
      if (detail.campaign.status === 'LAUNCHED') setStep('launch');
      else if (detail.campaign.status === 'DRAFTS_READY' || detail.campaign.status === 'PLAN_APPROVED') setStep('drafts');
      else if (detail.campaign.status === 'RECOMMENDATIONS_READY') setStep('recommendations');
      else setStep('brief');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load campaign.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const startNewBrief = () => {
    setActiveCampaignId(null);
    setActiveCampaign(null);
    setStep('brief');
  };

  const handleCreateBrief = async (brief: BriefFormPayload) => {
    setLoading(true);
    try {
      const created = await api.createCampaign(brief);
      const withRecs = await api.generateRecommendations(created.campaign.id);
      syncCampaign(withRecs.campaign);
      setProvider(withRecs.provider);
      setStep('recommendations');
      showToast('Brief saved & 6 campaign options generated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create brief.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateBriefAndRegen = async (id: string, brief: BriefFormPayload) => {
    setLoading(true);
    try {
      await api.updateCampaign(id, brief);
      const withRecs = await api.generateRecommendations(id);
      syncCampaign(withRecs.campaign);
      setProvider(withRecs.provider);
      setStep('recommendations');
      showToast('Brief updated & recommendations refreshed.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update brief.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCampaign = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteCampaign(id);
      const remaining = campaigns.filter((c) => c.id !== id);
      setCampaigns(remaining);
      if (activeCampaignId === id) {
        if (remaining[0]) {
          await selectCampaign(remaining[0].id);
        } else {
          startNewBrief();
        }
      }
      showToast('Draft campaign deleted.', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cannot delete campaign.', 'error');
    }
  };

  const handleRegenerateRecs = async () => {
    if (!activeCampaign) return;
    setLoading(true);
    try {
      const res = await api.generateRecommendations(activeCampaign.id);
      syncCampaign(res.campaign);
      setProvider(res.provider);
      showToast('Generated fresh channel recommendations.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate recommendations.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateRec = async (recId: string, body: { budget?: number; isSelected?: boolean }) => {
    if (!activeCampaign) return;
    try {
      const res = await api.updateRecommendation(activeCampaign.id, recId, body);
      syncCampaign(res.campaign);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update channel.', 'error');
    }
  };

  const handleApprovePlan = async () => {
    if (!activeCampaign) return;
    setLoading(true);
    try {
      await api.approvePlan(activeCampaign.id);
      const drafts = await api.generateDrafts(activeCampaign.id);
      syncCampaign(drafts.campaign);
      setProvider(drafts.provider);
      setStep('drafts');
      showToast('Plan approved & draft assets generated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not approve plan.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateDrafts = async () => {
    if (!activeCampaign) return;
    setLoading(true);
    try {
      const res = await api.generateDrafts(activeCampaign.id);
      syncCampaign(res.campaign);
      setProvider(res.provider);
      setStep('drafts');
      showToast('Draft ad copy, landing page, and registration form generated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not generate drafts.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsset = async (assetId: string, content: Record<string, unknown>) => {
    if (!activeCampaign) return;
    try {
      const res = await api.updateAsset(activeCampaign.id, assetId, content);
      syncCampaign(res.campaign);
      if (res.violations.length > 0) {
        showToast(`Saved with ${res.violations.length} compliance issue(s) to fix.`, 'error');
      } else {
        showToast('Saved & passed compliance check! Ready to approve.', 'success');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save asset.', 'error');
      throw err;
    }
  };

  const handleRegenerateAsset = async (assetId: string) => {
    if (!activeCampaign) return;
    try {
      const res = await api.regenerateAsset(activeCampaign.id, assetId);
      syncCampaign(res.campaign);
      showToast('Asset regenerated.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Regeneration failed.', 'error');
    }
  };

  const handleApproveAsset = async (assetId: string) => {
    if (!activeCampaign) return;
    try {
      const res = await api.approveAsset(activeCampaign.id, assetId);
      syncCampaign(res.campaign);
      showToast('Asset approved & logged to audit trail.', 'success');
    } catch (err) {
      if (err instanceof ApiError) {
        const refreshed = (err.data?.campaign as Campaign | undefined);
        if (refreshed) syncCampaign(refreshed);
        showToast(err.message, 'error');
      }
      throw err;
    }
  };

  const handleLaunch = async () => {
    if (!activeCampaign) return;
    setLoading(true);
    try {
      const res = await api.launchCampaign(activeCampaign.id);
      syncCampaign(res.campaign);
      showToast('Campaigns are now LIVE! (Simulated launch)', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Launch blocked.', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <div className="center-gate">
        <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          <Sparkles size={28} color="var(--primary)" style={{ marginBottom: 10 }} />
          <div style={{ fontWeight: 600 }}>Loading EDMO 360 Campaign Planner...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen initialNotice={authNotice} onAuthenticated={handleAuthenticated} />;
  }

  if (!user.emailVerified) {
    return (
      <VerifyEmailScreen
        user={user}
        verificationInfo={verificationInfo}
        onVerified={handleVerified}
        onUpdatedInfo={setVerificationInfo}
        onLogout={handleLogout}
      />
    );
  }

  if (user.role === 'ADMISSIONS_ADVISOR') {
    return <RestrictedAdvisorScreen user={user} onLogout={handleLogout} />;
  }

  const planDone =
    activeCampaign?.status === 'PLAN_APPROVED' ||
    activeCampaign?.status === 'DRAFTS_READY' ||
    activeCampaign?.status === 'LAUNCHED';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div style={{ padding: '4px 10px 14px', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>
          <div className="brand-mark" style={{ fontSize: 17 }}>
            <span className="brand-icon" style={{ width: 32, height: 32 }}>
              <Sparkles size={16} />
            </span>
            <span>EDMO 360</span>
          </div>
          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 6 }}>
            Connected University · Planner
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: 16, width: '100%' }}
          onClick={startNewBrief}
        >
          <Plus size={15} /> New Event Brief
        </button>

        <div className="sidebar-section-label">Campaigns ({campaigns.length})</div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {campaigns.length === 0 && (
            <div style={{ padding: '10px', fontSize: 12, color: '#64748b' }}>
              No campaigns yet. Create your first brief above or use Agent Chat.
            </div>
          )}
          {campaigns.map((c) => (
            <div
              key={c.id}
              className={`campaign-item ${activeCampaignId === c.id && step !== 'audit' ? 'active' : ''}`}
              onClick={() => selectCampaign(c.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && selectCampaign(c.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.title}
                </span>
                {c.status !== 'LAUNCHED' && (
                  <button
                    type="button"
                    aria-label="Delete campaign"
                    onClick={(e) => handleDeleteCampaign(c.id, e)}
                    style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: 2 }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>
                  {c.program} · ${c.paidBudget.toLocaleString()}
                </span>
                <span className={`sidebar-status-dot dot-${c.status}`}>
                  {STATUS_SHORT[c.status] ?? c.status}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="sidebar-section-label">Governance</div>
        <button
          type="button"
          className={`sidebar-nav-btn ${step === 'audit' ? 'active' : ''}`}
          onClick={() => setStep('audit')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ClipboardList size={15} /> Audit Log
          </span>
        </button>

        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(148,163,184,0.16)', fontSize: 12 }}>
          <div style={{ fontWeight: 600, color: '#f8fafc' }}>{user.name}</div>
          <div style={{ color: '#94a3b8', fontSize: 11 }}>{user.email}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <span className="badge" style={{ background: 'rgba(16,185,129,0.2)', color: '#6ee7b7', fontSize: 9.5 }}>
              Verified
            </span>
            <span className="badge" style={{ background: 'rgba(99,102,241,0.25)', color: '#c7d2fe', fontSize: 9.5 }}>
              Marketing
            </span>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {step === 'audit'
                ? 'System Audit Trail'
                : activeCampaign
                ? activeCampaign.title
                : 'New Campaign Brief'}
            </span>
            {activeCampaign && step !== 'audit' && (
              <span className={`badge ${activeCampaign.status === 'LAUNCHED' ? 'badge-success' : 'badge-primary'}`}>
                {activeCampaign.status.replace(/_/g, ' ')}
              </span>
            )}
          </div>

          <div className="topbar-right">
            {provider && (
              <span
                className={`provider-pill ${provider.active === 'groq' ? 'groq' : ''}`}
                title={provider.message}
              >
                <Cpu size={13} />
                {provider.active === 'groq' ? `Groq: ${provider.groqModel}` : 'Template (Offline)'}
              </span>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setChatOpen(true)}>
              <MessageSquareText size={14} />
              Agent Chat
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout}>
              <LogOut size={14} />
              Sign Out
            </button>
          </div>
        </header>

        <main className="workspace-content">
          <div className="stepper">
            <button
              type="button"
              className={`step-tab ${step === 'brief' ? 'active' : ''} ${activeCampaign ? 'done' : ''}`}
              onClick={() => setStep('brief')}
            >
              <span className="step-num">1</span>
              <div>
                <div className="step-title">Brief</div>
                <div className="step-sub">Event details</div>
              </div>
            </button>

            <button
              type="button"
              className={`step-tab ${step === 'recommendations' ? 'active' : ''} ${planDone ? 'done' : ''}`}
              disabled={!activeCampaign}
              onClick={() => setStep('recommendations')}
            >
              <span className="step-num">2</span>
              <div>
                <div className="step-title">Recommendations</div>
                <div className="step-sub">
                  {activeCampaign ? `${activeCampaign.summary.selectedCount} selected` : 'Budget & CPR'}
                </div>
              </div>
            </button>

            <button
              type="button"
              className={`step-tab ${step === 'drafts' ? 'active' : ''} ${activeCampaign?.summary.allAssetsApproved ? 'done' : ''}`}
              disabled={!activeCampaign}
              onClick={() => setStep('drafts')}
            >
              <span className="step-num">3</span>
              <div>
                <div className="step-title">Drafts & Checks</div>
                <div className="step-sub">
                  {activeCampaign && activeCampaign.summary.totalAssets > 0
                    ? `${activeCampaign.summary.approvedAssets}/${activeCampaign.summary.totalAssets} approved`
                    : 'Copy & consent'}
                </div>
              </div>
            </button>

            <button
              type="button"
              className={`step-tab ${step === 'launch' ? 'active' : ''} ${activeCampaign?.status === 'LAUNCHED' ? 'done' : ''}`}
              disabled={!activeCampaign}
              onClick={() => setStep('launch')}
            >
              <span className="step-num">4</span>
              <div>
                <div className="step-title">Launch</div>
                <div className="step-sub">
                  {activeCampaign?.status === 'LAUNCHED' ? 'Live!' : 'Confirm gate'}
                </div>
              </div>
            </button>

            <button
              type="button"
              className={`step-tab ${step === 'audit' ? 'active' : ''}`}
              onClick={() => setStep('audit')}
            >
              <span className="step-num">5</span>
              <div>
                <div className="step-title">Audit Log</div>
                <div className="step-sub">Full trace</div>
              </div>
            </button>
          </div>

          {step === 'brief' && (
            <CampaignBriefStep
              campaign={activeCampaign}
              loading={loading}
              onCreate={handleCreateBrief}
              onUpdateAndGenerate={handleUpdateBriefAndRegen}
              onNext={() => setStep('recommendations')}
            />
          )}

          {step === 'recommendations' && activeCampaign && (
            <RecommendationsStep
              campaign={activeCampaign}
              loading={loading}
              onRegenerate={handleRegenerateRecs}
              onUpdateRec={handleUpdateRec}
              onApprovePlan={handleApprovePlan}
              onGoToDrafts={() => setStep('drafts')}
            />
          )}

          {step === 'drafts' && activeCampaign && (
            <DraftsAndChecksStep
              campaign={activeCampaign}
              channels={channels}
              loading={loading}
              onGenerateDrafts={handleGenerateDrafts}
              onSaveAsset={handleSaveAsset}
              onRegenerateAsset={handleRegenerateAsset}
              onApproveAsset={handleApproveAsset}
              onGoToLaunch={() => setStep('launch')}
            />
          )}

          {step === 'launch' && activeCampaign && (
            <LaunchStep
              campaign={activeCampaign}
              loading={loading}
              onLaunch={handleLaunch}
              onGoToDrafts={() => setStep('drafts')}
            />
          )}

          {step === 'audit' && <AuditLogView campaignId={activeCampaignId} />}
        </main>
      </div>

      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        activeCampaignId={activeCampaignId}
        provider={provider}
        onCampaignChanged={(updated) => {
          syncCampaign(updated);
          if (updated.status === 'RECOMMENDATIONS_READY') setStep('recommendations');
          else if (updated.status === 'DRAFTS_READY') setStep('drafts');
          else if (updated.status === 'LAUNCHED') setStep('launch');
        }}
        onToast={showToast}
      />

      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : toast.type === 'error' ? <AlertCircle size={16} /> : null}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}

export default App;
