import { useEffect, useState } from 'react';
import { ClipboardList, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { AuditLog } from '../types';

interface AuditLogViewProps {
  campaignId?: string | null;
}

const ACTION_BADGE: Record<string, string> = {
  CAMPAIGN_LAUNCHED: 'badge-success',
  ASSET_APPROVED: 'badge-success',
  PLAN_APPROVED: 'badge-primary',
  EMAIL_VERIFIED: 'badge-success',
  ASSET_APPROVAL_BLOCKED: 'badge-danger',
  LAUNCH_BLOCKED: 'badge-danger',
  ACCESS_DENIED: 'badge-danger',
  LOGIN_FAILED: 'badge-danger',
  ASSET_EDITED: 'badge-warning',
  ASSET_REGENERATED: 'badge-warning',
};

export function AuditLogView({ campaignId }: AuditLogViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState<'campaign' | 'all'>(campaignId ? 'campaign' : 'all');
  const [actionFilter, setActionFilter] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const res = await api.auditLogs({
        ...(scope === 'campaign' && campaignId ? { campaignId } : {}),
        ...(actionFilter ? { action: actionFilter } : {}),
      });
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, campaignId, actionFilter]);

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ClipboardList size={19} color="var(--primary)" />
          <div>
            <h2 style={{ fontSize: 18 }}>Immutable Audit Log</h2>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Every approval, edit, launch, verification, and denied access attempt with user, timestamp, and action.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {campaignId && (
            <select
              className="select"
              style={{ width: 'auto', padding: '6px 10px' }}
              value={scope}
              onChange={(e) => setScope(e.target.value as 'campaign' | 'all')}
            >
              <option value="campaign">This Campaign</option>
              <option value="all">All System Events</option>
            </select>
          )}
          <select
            className="select"
            style={{ width: 'auto', padding: '6px 10px' }}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="">All Actions</option>
            <option value="BRIEF_CREATED">Brief Created</option>
            <option value="RECOMMENDATION_UPDATED">Recommendation Updated</option>
            <option value="PLAN_APPROVED">Plan Approved</option>
            <option value="ASSET_EDITED">Asset Edited</option>
            <option value="ASSET_REGENERATED">Asset Regenerated</option>
            <option value="ASSET_APPROVAL_BLOCKED">Approval Blocked</option>
            <option value="ASSET_APPROVED">Asset Approved</option>
            <option value="CAMPAIGN_LAUNCHED">Campaign Launched</option>
            <option value="ACCESS_DENIED">Access Denied (403)</option>
            <option value="EMAIL_VERIFIED">Email Verified</option>
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadLogs} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Role</th>
              <th>Action</th>
              <th>Entity</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                  {loading ? 'Loading audit trail...' : 'No audit events match this filter.'}
                </td>
              </tr>
            )}
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="tabular" style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--text-muted)' }}>
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td>
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{log.userName}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{log.userEmail}</div>
                </td>
                <td>
                  <span className="badge badge-neutral" style={{ fontSize: 10 }}>
                    {log.userRole}
                  </span>
                </td>
                <td>
                  <span className={`badge ${ACTION_BADGE[log.action] ?? 'badge-neutral'}`}>
                    {log.action}
                  </span>
                </td>
                <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{log.entityType}</td>
                <td style={{ maxWidth: 320 }}>
                  <code style={{ fontSize: 11, color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                    {JSON.stringify(log.details)}
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
