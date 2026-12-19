export type UserRole = 'MARKETING' | 'ADMISSIONS_ADVISOR';

export type CampaignStatus =
  | 'BRIEF_CREATED'
  | 'RECOMMENDATIONS_READY'
  | 'PLAN_APPROVED'
  | 'DRAFTS_READY'
  | 'LAUNCHED';

export type AssetType = 'AD_COPY' | 'LANDING_PAGE' | 'REGISTRATION_FORM';
export type AssetStatus = 'DRAFT' | 'APPROVED' | 'NEEDS_REVISION';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  institution: string;
  emailVerified: boolean;
  createdAt?: string;
}

export interface EmailVerificationInfo {
  required: boolean;
  expiresAt?: string | null;
}

export interface ProviderStatus {
  requested: 'template' | 'groq';
  active: 'template' | 'groq';
  groqKeyConfigured: boolean;
  groqModel: string;
  fallbackActive: boolean;
  message: string;
}

export interface AuthConfig {
  eduRestricted: boolean;
  inviteCodeRequiredForMarketing: boolean;
  emailConfigured: boolean;
}

export interface ChannelConfig {
  key: string;
  label: string;
  costPerRegistration: number;
  maxHeadlineLength: number;
  maxDescriptionLength: number;
  headlineLabel: string;
  descriptionLabel: string;
  defaultBudgetShare: number;
  isPaid: boolean;
  platformTag: string;
}

export interface ComplianceViolation {
  rule: 'CHARACTER_LIMIT' | 'PROHIBITED_CLAIM' | 'MISSING_EMAIL_CONSENT' | 'INVALID_CONTENT';
  field: string;
  message: string;
  severity: 'ERROR' | 'WARNING';
  matchedText?: string;
  limit?: number;
  actual?: number;
}

export interface ChannelRecommendation {
  id: string;
  campaignId: string;
  channel: string;
  channelLabel: string;
  audience: string;
  reason: string;
  costPerRegistration: number;
  budget: number;
  estimatedRegistrations: number;
  isSelected: boolean;
  isApproved: boolean;
}

export interface AdCopyContent {
  headline: string;
  description: string;
  callToAction: string;
  displayUrl?: string;
  platformNotes?: string;
}

export interface LandingPageContent {
  headline: string;
  subheadline: string;
  body: string;
  bulletPoints: string[];
  callToAction: string;
  footerDisclaimer: string;
}

export interface FormFieldDef {
  id: string;
  label: string;
  name: string;
  type: 'text' | 'email' | 'tel' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface RegistrationFormContent {
  title: string;
  subtitle: string;
  fields: FormFieldDef[];
  hasEmailConsent: boolean;
  emailConsentLabel: string;
  submitLabel: string;
}

export interface Asset {
  id: string;
  campaignId: string;
  recommendationId: string | null;
  type: AssetType;
  channel: string | null;
  title: string;
  content: AdCopyContent | LandingPageContent | RegistrationFormContent;
  status: AssetStatus;
  violations: ComplianceViolation[];
  generatorUsed: string;
  version: number;
  approvedAt: string | null;
  approvedBy: string | null;
  updatedAt: string;
}

export interface LaunchEntry {
  id: string;
  campaignId: string;
  channel: string;
  channelLabel: string;
  externalCampaignId: string;
  budget: number;
  estimatedRegistrations: number;
  trackingUrl: string;
  status: string;
  launchedAt: string;
}

export interface CampaignSummary {
  selectedCount: number;
  selectedBudget: number;
  budgetDelta: number;
  selectedEstimatedRegs: number;
  goalDelta: number;
  goalProgressPct: number;
  totalAssets: number;
  approvedAssets: number;
  allAssetsApproved: boolean;
  blockingIssues: number;
  canLaunch: boolean;
}

export interface Campaign {
  id: string;
  eventType: string;
  program: string;
  title: string;
  eventDate: string;
  audience: string;
  registrationGoal: number;
  paidBudget: number;
  status: CampaignStatus;
  generatorUsed: string;
  planApprovedAt: string | null;
  planApprovedBy: string | null;
  launchedAt: string | null;
  launchedBy: string | null;
  createdAt: string;
  updatedAt: string;
  recommendations: ChannelRecommendation[];
  assets: Asset[];
  launchEntries: LaunchEntry[];
  summary: CampaignSummary;
}

export interface AuditLog {
  id: string;
  userEmail: string;
  userName: string;
  userRole: string;
  campaignId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PendingAction {
  type: 'CREATE_BRIEF' | 'GENERATE_RECOMMENDATIONS' | 'APPROVE_PLAN' | 'GENERATE_DRAFTS' | 'LAUNCH_CAMPAIGN';
  label: string;
  description: string;
  campaignId?: string;
  payload?: Record<string, unknown>;
  resolved?: 'confirmed' | 'cancelled';
}

export interface ChatMessage {
  id: string;
  campaignId: string | null;
  role: 'user' | 'assistant';
  content: string;
  pendingAction: PendingAction | null;
  createdAt: string;
}

export interface BriefFormPayload {
  eventType: string;
  program: string;
  title: string;
  eventDate: string;
  audience: string;
  registrationGoal: number;
  paidBudget: number;
}
