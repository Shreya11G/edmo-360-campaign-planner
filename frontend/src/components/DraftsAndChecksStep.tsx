import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Edit3,
  FileCheck2,
  FileText,
  Globe,
  Lock,
  Megaphone,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { ApiError } from '../lib/api';
import type {
  AdCopyContent,
  Asset,
  Campaign,
  ChannelConfig,
  ComplianceViolation,
  FormFieldDef,
  LandingPageContent,
  RegistrationFormContent,
} from '../types';

interface DraftsAndChecksStepProps {
  campaign: Campaign;
  channels: ChannelConfig[];
  loading: boolean;
  onGenerateDrafts: () => Promise<void>;
  onSaveAsset: (assetId: string, content: Record<string, unknown>) => Promise<void>;
  onRegenerateAsset: (assetId: string) => Promise<void>;
  onApproveAsset: (assetId: string) => Promise<void>;
  onGoToLaunch: () => void;
}

export function DraftsAndChecksStep({
  campaign,
  channels,
  loading,
  onGenerateDrafts,
  onSaveAsset,
  onRegenerateAsset,
  onApproveAsset,
  onGoToLaunch,
}: DraftsAndChecksStepProps) {
  const isLocked = campaign.status === 'LAUNCHED';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState<Record<string, unknown>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, ComplianceViolation[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const channelMap = Object.fromEntries(channels.map((c) => [c.key, c]));

  const startEdit = (asset: Asset) => {
    setEditingId(asset.id);
    setDraftContent(structuredClone(asset.content) as unknown as Record<string, unknown>);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftContent({});
  };

  const saveEdit = async (assetId: string) => {
    setBusyId(assetId);
    try {
      await onSaveAsset(assetId, draftContent);
      setEditingId(null);
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[assetId];
        return next;
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (assetId: string) => {
    setBusyId(assetId);
    try {
      await onApproveAsset(assetId);
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[assetId];
        return next;
      });
    } catch (err) {
      if (err instanceof ApiError && err.violations) {
        setServerErrors((prev) => ({ ...prev, [assetId]: err.violations! }));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerate = async (assetId: string) => {
    setBusyId(assetId);
    try {
      await onRegenerateAsset(assetId);
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[assetId];
        return next;
      });
      if (editingId === assetId) cancelEdit();
    } finally {
      setBusyId(null);
    }
  };

  if (campaign.assets.length === 0) {
    const planReady = campaign.status === 'PLAN_APPROVED' || campaign.status === 'DRAFTS_READY';
    return (
      <div className="card">
        <div className="card-body" style={{ textAlign: 'center', padding: 48 }}>
          <Sparkles size={36} color="var(--primary)" style={{ marginBottom: 12 }} />
          <h3 style={{ fontSize: 19, marginBottom: 8 }}>
            {planReady ? 'Ready to generate drafts' : 'Approve your channel plan first'}
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13.5, marginBottom: 20 }}>
            {planReady
              ? 'Generate compliant ad copy per approved channel, one landing page, and one email-consent registration form.'
              : 'Server gate requires an approved channel plan before draft assets can be generated.'}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!planReady || loading}
            onClick={onGenerateDrafts}
          >
            <Sparkles size={15} />
            {loading ? 'Generating Drafts...' : 'Generate All Draft Assets'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 19 }}>3. Drafts & Server Compliance Checks</h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
            Approved: <strong className="tabular">{campaign.summary.approvedAssets} / {campaign.summary.totalAssets}</strong> assets. Server blocks approval for character limits, admission/outcome promises, or missing email consent.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {!isLocked && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onGenerateDrafts} disabled={loading}>
              <RefreshCw size={13} /> Regenerate Bundle
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoToLaunch}>
            Proceed to Launch <ArrowRight size={14} />
          </button>
        </div>
      </div>

      <div className="assets-grid">
        {campaign.assets.map((asset) => {
          const isEditing = editingId === asset.id;
          const isBusy = busyId === asset.id;
          const violations = serverErrors[asset.id] ?? (Array.isArray(asset.violations) ? asset.violations : []);
          const hasViolations = violations.length > 0;
          const chConfig = asset.channel ? channelMap[asset.channel] : null;

          const Icon =
            asset.type === 'AD_COPY'
              ? Megaphone
              : asset.type === 'LANDING_PAGE'
              ? Globe
              : FileCheck2;

          return (
            <div
              key={asset.id}
              className={`asset-card ${
                asset.status === 'APPROVED' ? 'approved' : hasViolations ? 'violation' : ''
              }`}
            >
              <div className="asset-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Icon size={17} color="var(--primary)" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>{asset.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      v{asset.version} · Generator: <strong>{asset.generatorUsed}</strong>
                      {chConfig ? ` · Max ${chConfig.maxHeadlineLength} / ${chConfig.maxDescriptionLength} chars` : ''}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {asset.status === 'APPROVED' && (
                    <span className="badge badge-success">
                      <CheckCircle2 size={11} /> Approved
                    </span>
                  )}
                  {asset.status === 'NEEDS_REVISION' && (
                    <span className="badge badge-danger">
                      <ShieldAlert size={11} /> Blocked ({violations.length})
                    </span>
                  )}
                  {asset.status === 'DRAFT' && (
                    <span className="badge badge-warning">Draft</span>
                  )}

                  {!isLocked && !isEditing && (
                    <>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEdit(asset)} disabled={isBusy}>
                        <Edit3 size={13} /> Edit
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRegenerate(asset.id)} disabled={isBusy}>
                        <RefreshCw size={13} /> Regenerate
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${asset.status === 'APPROVED' ? 'btn-secondary' : 'btn-success'}`}
                        onClick={() => handleApprove(asset.id)}
                        disabled={isBusy || asset.status === 'APPROVED'}
                      >
                        <CheckCircle2 size={13} />
                        {asset.status === 'APPROVED' ? 'Approved' : 'Approve'}
                      </button>
                    </>
                  )}
                  {isLocked && (
                    <span className="badge badge-neutral">
                      <Lock size={11} /> Locked
                    </span>
                  )}
                </div>
              </div>

              <div className="asset-card-body">
                {hasViolations && (
                  <div className="violation-list">
                    <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertTriangle size={14} /> Compliance Check Blocked Approval
                    </div>
                    {violations.map((v, i) => (
                      <div key={i} className="violation-item">
                        <span>•</span>
                        <span>
                          <strong>[{v.rule}]</strong> {v.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {asset.type === 'AD_COPY' && (
                  <AdCopyBlock
                    content={(isEditing ? draftContent : asset.content) as unknown as AdCopyContent}
                    config={chConfig}
                    isEditing={isEditing}
                    onChange={(next) => setDraftContent(next as unknown as Record<string, unknown>)}
                  />
                )}

                {asset.type === 'LANDING_PAGE' && (
                  <LandingPageBlock
                    content={(isEditing ? draftContent : asset.content) as unknown as LandingPageContent}
                    isEditing={isEditing}
                    onChange={(next) => setDraftContent(next as unknown as Record<string, unknown>)}
                  />
                )}

                {asset.type === 'REGISTRATION_FORM' && (
                  <RegistrationFormBlock
                    content={(isEditing ? draftContent : asset.content) as unknown as RegistrationFormContent}
                    isEditing={isEditing}
                    onChange={(next) => setDraftContent(next as unknown as Record<string, unknown>)}
                  />
                )}

                {isEditing && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={cancelEdit}>
                      <X size={13} /> Cancel
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => saveEdit(asset.id)} disabled={isBusy}>
                      <Save size={13} /> {isBusy ? 'Saving...' : 'Save & Re-Check'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdCopyBlock({
  content,
  config,
  isEditing,
  onChange,
}: {
  content: AdCopyContent;
  config?: ChannelConfig | null;
  isEditing: boolean;
  onChange: (next: AdCopyContent) => void;
}) {
  const headlineLen = (content.headline ?? '').length;
  const descLen = (content.description ?? '').length;
  const maxH = config?.maxHeadlineLength ?? 80;
  const maxD = config?.maxDescriptionLength ?? 300;

  if (!isEditing) {
    return (
      <div className="ad-preview-box">
        <div className="ad-preview-url">{content.displayUrl || 'connected.example.edu/events'}</div>
        <div className="ad-preview-headline">{content.headline}</div>
        <div className="ad-preview-desc">{content.description}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 11.5, color: 'var(--text-muted)' }}>
          <span>CTA: <strong>{content.callToAction}</strong></span>
          <span className="tabular">
            <span className={`char-counter ${headlineLen > maxH ? 'over' : 'ok'}`}>
              {config?.headlineLabel ?? 'Headline'} {headlineLen}/{maxH}
            </span>
            {' · '}
            <span className={`char-counter ${descLen > maxD ? 'over' : 'ok'}`}>
              {config?.descriptionLabel ?? 'Description'} {descLen}/{maxD}
            </span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="field">
        <label>
          <span>{config?.headlineLabel ?? 'Headline'}</span>
          <span className={`char-counter ${headlineLen > maxH ? 'over' : headlineLen > maxH * 0.85 ? 'warn' : 'ok'}`}>
            {headlineLen} / {maxH}
          </span>
        </label>
        <input
          className={`input ${headlineLen > maxH ? 'error' : ''}`}
          value={content.headline ?? ''}
          onChange={(e) => onChange({ ...content, headline: e.target.value })}
        />
      </div>

      <div className="field">
        <label>
          <span>{config?.descriptionLabel ?? 'Description'}</span>
          <span className={`char-counter ${descLen > maxD ? 'over' : descLen > maxD * 0.85 ? 'warn' : 'ok'}`}>
            {descLen} / {maxD}
          </span>
        </label>
        <textarea
          className={`textarea ${descLen > maxD ? 'error' : ''}`}
          value={content.description ?? ''}
          onChange={(e) => onChange({ ...content, description: e.target.value })}
        />
      </div>

      <div className="form-grid-2">
        <div className="field">
          <label>Call to Action</label>
          <input
            className="input"
            value={content.callToAction ?? ''}
            onChange={(e) => onChange({ ...content, callToAction: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Display URL</label>
          <input
            className="input"
            value={content.displayUrl ?? ''}
            onChange={(e) => onChange({ ...content, displayUrl: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}

function LandingPageBlock({
  content,
  isEditing,
  onChange,
}: {
  content: LandingPageContent;
  isEditing: boolean;
  onChange: (next: LandingPageContent) => void;
}) {
  if (!isEditing) {
    return (
      <div style={{ padding: 18, borderRadius: 10, border: '1px solid var(--border)', background: '#fff' }}>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)', marginBottom: 4 }}>
          Connected University Event Page Preview
        </div>
        <h3 style={{ fontSize: 20, marginBottom: 4 }}>{content.headline}</h3>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 500, marginBottom: 10 }}>
          {content.subheadline}
        </div>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 12 }}>
          {content.body}
        </p>
        <ul style={{ margin: '0 0 14px 18px', padding: 0, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
          {(content.bulletPoints ?? []).map((b, idx) => (
            <li key={idx}>{b}</li>
          ))}
        </ul>
        <span className="btn btn-primary btn-sm" style={{ pointerEvents: 'none' }}>{content.callToAction}</span>
        <div style={{ marginTop: 12, fontSize: 11.5, color: 'var(--text-muted)', fontStyle: 'italic' }}>
          {content.footerDisclaimer}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="field">
        <label>Page Headline</label>
        <input className="input" value={content.headline ?? ''} onChange={(e) => onChange({ ...content, headline: e.target.value })} />
      </div>
      <div className="field">
        <label>Subheadline</label>
        <input className="input" value={content.subheadline ?? ''} onChange={(e) => onChange({ ...content, subheadline: e.target.value })} />
      </div>
      <div className="field">
        <label>Body Copy</label>
        <textarea className="textarea" style={{ minHeight: 96 }} value={content.body ?? ''} onChange={(e) => onChange({ ...content, body: e.target.value })} />
      </div>
      <div className="field">
        <label>Highlights (one per line)</label>
        <textarea
          className="textarea"
          value={(content.bulletPoints ?? []).join('\n')}
          onChange={(e) => onChange({ ...content, bulletPoints: e.target.value.split('\n').filter(Boolean) })}
        />
      </div>
      <div className="form-grid-2">
        <div className="field">
          <label>CTA Label</label>
          <input className="input" value={content.callToAction ?? ''} onChange={(e) => onChange({ ...content, callToAction: e.target.value })} />
        </div>
        <div className="field">
          <label>Footer Disclaimer</label>
          <input className="input" value={content.footerDisclaimer ?? ''} onChange={(e) => onChange({ ...content, footerDisclaimer: e.target.value })} />
        </div>
      </div>
    </div>
  );
}

function RegistrationFormBlock({
  content,
  isEditing,
  onChange,
}: {
  content: RegistrationFormContent;
  isEditing: boolean;
  onChange: (next: RegistrationFormContent) => void;
}) {
  const fields = Array.isArray(content.fields) ? content.fields : [];

  const toggleEmailConsent = (enabled: boolean) => {
    let nextFields: FormFieldDef[] = fields.filter((f) => f.name !== 'emailConsent');
    if (enabled) {
      nextFields = [
        ...nextFields,
        {
          id: 'emailConsent',
          label: content.emailConsentLabel || 'I consent to receive event reminders and admissions emails from Connected University.',
          name: 'emailConsent',
          type: 'checkbox',
          required: true,
        },
      ];
    }
    onChange({
      ...content,
      hasEmailConsent: enabled,
      fields: nextFields,
    });
  };

  if (!isEditing) {
    return (
      <div style={{ padding: 18, borderRadius: 10, border: '1px solid var(--border)', background: '#fff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h4 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileText size={15} color="var(--primary)" /> {content.title}
          </h4>
          <span className={`badge ${content.hasEmailConsent ? 'badge-success' : 'badge-danger'}`}>
            {content.hasEmailConsent ? 'Email Consent Included' : 'Missing Email Consent'}
          </span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>{content.subtitle}</p>
        <div style={{ display: 'grid', gap: 8 }}>
          {fields.map((f) => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 6, background: 'var(--bg-subtle)', border: '1px solid var(--border)', fontSize: 12.5 }}>
              <span>
                <strong>{f.label}</strong>{' '}
                <span style={{ color: 'var(--text-muted)' }}>({f.type})</span>
              </span>
              <span className={`badge ${f.required ? 'badge-primary' : 'badge-neutral'}`}>
                {f.required ? 'Required' : 'Optional'}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="form-grid-2">
        <div className="field">
          <label>Form Title</label>
          <input className="input" value={content.title ?? ''} onChange={(e) => onChange({ ...content, title: e.target.value })} />
        </div>
        <div className="field">
          <label>Submit Button Label</label>
          <input className="input" value={content.submitLabel ?? ''} onChange={(e) => onChange({ ...content, submitLabel: e.target.value })} />
        </div>
      </div>

      <div className="field">
        <label>Form Subtitle</label>
        <input className="input" value={content.subtitle ?? ''} onChange={(e) => onChange({ ...content, subtitle: e.target.value })} />
      </div>

      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: content.hasEmailConsent ? 'var(--success-soft)' : 'var(--danger-soft)',
          border: `1px solid ${content.hasEmailConsent ? 'var(--success-border)' : 'var(--danger-border)'}`,
          display: 'grid',
          gap: 10,
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
          <input
            type="checkbox"
            checked={Boolean(content.hasEmailConsent)}
            onChange={(e) => toggleEmailConsent(e.target.checked)}
            style={{ width: 16, height: 16 }}
          />
          Include required Email-Consent checkbox field (required for approval)
        </label>
        {content.hasEmailConsent && (
          <input
            className="input"
            value={content.emailConsentLabel ?? ''}
            onChange={(e) => {
              const label = e.target.value;
              onChange({
                ...content,
                emailConsentLabel: label,
                fields: fields.map((f) => (f.name === 'emailConsent' ? { ...f, label } : f)),
              });
            }}
          />
        )}
      </div>
    </div>
  );
}
