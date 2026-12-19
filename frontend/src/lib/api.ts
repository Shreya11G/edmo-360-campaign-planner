import type {
  AuditLog,
  AuthConfig,
  BriefFormPayload,
  Campaign,
  ChannelConfig,
  ChatMessage,
  ComplianceViolation,
  EmailVerificationInfo,
  ProviderStatus,
  User,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:4000/api';
const TOKEN_KEY = 'edmo360_session_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  violations?: ComplianceViolation[];
  data?: Record<string, unknown>;

  constructor(message: string, status: number, payload?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = typeof payload?.code === 'string' ? payload.code : undefined;
    this.violations = Array.isArray(payload?.violations)
      ? (payload.violations as ComplianceViolation[])
      : undefined;
    this.data = payload;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof payload?.error === 'string' ? payload.error : `Request failed (${res.status})`,
      res.status,
      payload
    );
  }
  return payload as T;
}

export const api = {
  health: () =>
    request<{ status: string; eduRestricted: boolean; provider: ProviderStatus }>('/health'),

  authConfig: () => request<AuthConfig>('/auth/config'),

  register: (body: {
    name: string;
    email: string;
    password: string;
    role: 'MARKETING' | 'ADMISSIONS_ADVISOR';
    inviteCode?: string;
  }) =>
    request<{ token: string; user: User; emailVerification: EmailVerificationInfo; provider: ProviderStatus }>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User; emailVerification: EmailVerificationInfo; provider: ProviderStatus }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  me: () =>
    request<{ user: User; emailVerification: EmailVerificationInfo; provider: ProviderStatus }>('/auth/me'),

  verifyEmail: (body: { code: string }) =>
    request<{ user: User; verified: boolean; message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyEmailLink: (token: string) =>
    request<{ user: User; verified: boolean; message: string }>('/auth/verify-email-link', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: () =>
    request<{ sent: boolean; expiresAt: string; message: string }>(
      '/auth/resend-verification',
      { method: 'POST' }
    ),

  channels: () => request<{ channels: ChannelConfig[] }>('/channels'),

  listCampaigns: () =>
    request<{ campaigns: Campaign[]; provider: ProviderStatus }>('/campaigns'),

  getCampaign: (id: string) =>
    request<{ campaign: Campaign; provider: ProviderStatus }>(`/campaigns/${id}`),

  createCampaign: (brief: BriefFormPayload) =>
    request<{ campaign: Campaign }>('/campaigns', { method: 'POST', body: JSON.stringify(brief) }),

  updateCampaign: (id: string, patch: Partial<BriefFormPayload>) =>
    request<{ campaign: Campaign }>(`/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteCampaign: (id: string) =>
    request<{ deleted: boolean }>(`/campaigns/${id}`, { method: 'DELETE' }),

  generateRecommendations: (id: string) =>
    request<{ campaign: Campaign; provider: ProviderStatus }>(`/campaigns/${id}/recommendations`, {
      method: 'POST',
    }),

  updateRecommendation: (campaignId: string, recId: string, body: { budget?: number; isSelected?: boolean }) =>
    request<{ campaign: Campaign }>(`/campaigns/${campaignId}/recommendations/${recId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  approvePlan: (campaignId: string) =>
    request<{ campaign: Campaign }>(`/campaigns/${campaignId}/approve-plan`, { method: 'POST' }),

  generateDrafts: (campaignId: string) =>
    request<{ campaign: Campaign; provider: ProviderStatus }>(`/campaigns/${campaignId}/drafts`, {
      method: 'POST',
    }),

  updateAsset: (campaignId: string, assetId: string, content: Record<string, unknown>) =>
    request<{ campaign: Campaign; violations: ComplianceViolation[] }>(
      `/campaigns/${campaignId}/assets/${assetId}`,
      { method: 'PATCH', body: JSON.stringify({ content }) }
    ),

  regenerateAsset: (campaignId: string, assetId: string) =>
    request<{ campaign: Campaign; violations: ComplianceViolation[] }>(
      `/campaigns/${campaignId}/assets/${assetId}/regenerate`,
      { method: 'POST' }
    ),

  approveAsset: (campaignId: string, assetId: string) =>
    request<{ campaign: Campaign }>(`/campaigns/${campaignId}/assets/${assetId}/approve`, {
      method: 'POST',
    }),

  launchCampaign: (campaignId: string) =>
    request<{ launched: boolean; campaign: Campaign }>(`/campaigns/${campaignId}/launch`, {
      method: 'POST',
      body: JSON.stringify({ confirmed: true }),
    }),

  auditLogs: (params?: { campaignId?: string; action?: string }) => {
    const qs = new URLSearchParams();
    if (params?.campaignId) qs.set('campaignId', params.campaignId);
    if (params?.action) qs.set('action', params.action);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ logs: AuditLog[] }>(`/audit${suffix}`);
  },

  chatHistory: (campaignId?: string | null) => {
    const suffix = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
    return request<{ messages: ChatMessage[] }>(`/chat${suffix}`);
  },

  sendChatMessage: (message: string, campaignId?: string | null) =>
    request<{ message: ChatMessage }>('/chat/message', {
      method: 'POST',
      body: JSON.stringify({ message, campaignId: campaignId ?? null }),
    }),

  confirmChatAction: (messageId: string, decision: 'confirm' | 'cancel') =>
    request<{ updatedMessage: ChatMessage; followUpMessage: ChatMessage; campaign: Campaign | null }>(
      '/chat/confirm',
      { method: 'POST', body: JSON.stringify({ messageId, decision }) }
    ),
};
