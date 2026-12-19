export type ChannelKey =
  | 'google_search'
  | 'meta'
  | 'linkedin'
  | 'retargeting'
  | 'organic'
  | 'email';

export interface ChannelConfig {
  key: ChannelKey;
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

export const CHANNELS: Record<ChannelKey, ChannelConfig> = {
  google_search: {
    key: 'google_search',
    label: 'Google Search',
    costPerRegistration: 32,
    maxHeadlineLength: 30,
    maxDescriptionLength: 90,
    headlineLabel: 'Headline',
    descriptionLabel: 'Description',
    defaultBudgetShare: 0.30,
    isPaid: true,
    platformTag: 'High-Intent Search',
  },
  meta: {
    key: 'meta',
    label: 'Meta (Instagram & Facebook)',
    costPerRegistration: 24,
    maxHeadlineLength: 40,
    maxDescriptionLength: 125,
    headlineLabel: 'Headline',
    descriptionLabel: 'Primary Text',
    defaultBudgetShare: 0.25,
    isPaid: true,
    platformTag: 'Paid Social',
  },
  linkedin: {
    key: 'linkedin',
    label: 'LinkedIn',
    costPerRegistration: 45,
    maxHeadlineLength: 70,
    maxDescriptionLength: 150,
    headlineLabel: 'Headline',
    descriptionLabel: 'Introductory Text',
    defaultBudgetShare: 0.22,
    isPaid: true,
    platformTag: 'Professional Network',
  },
  retargeting: {
    key: 'retargeting',
    label: 'Retargeting Display',
    costPerRegistration: 18,
    maxHeadlineLength: 40,
    maxDescriptionLength: 125,
    headlineLabel: 'Headline',
    descriptionLabel: 'Body Copy',
    defaultBudgetShare: 0.13,
    isPaid: true,
    platformTag: 'Mid-Funnel Display',
  },
  organic: {
    key: 'organic',
    label: 'Organic Social',
    costPerRegistration: 8,
    maxHeadlineLength: 80,
    maxDescriptionLength: 280,
    headlineLabel: 'Post Title',
    descriptionLabel: 'Post Caption',
    defaultBudgetShare: 0.05,
    isPaid: false,
    platformTag: 'Organic & Community',
  },
  email: {
    key: 'email',
    label: 'Email Nurture',
    costPerRegistration: 5,
    maxHeadlineLength: 60,
    maxDescriptionLength: 300,
    headlineLabel: 'Subject Line',
    descriptionLabel: 'Email Body',
    defaultBudgetShare: 0.05,
    isPaid: false,
    platformTag: 'Owned CRM Audience',
  },
};

export const CHANNEL_LIST: ChannelConfig[] = Object.values(CHANNELS);

export function getChannelConfig(channel: string | null | undefined): ChannelConfig | null {
  if (!channel) return null;
  return (CHANNELS as Record<string, ChannelConfig>)[channel] ?? null;
}

export function estimateRegistrations(budget: number, costPerRegistration: number): number {
  if (!Number.isFinite(budget) || budget <= 0 || !Number.isFinite(costPerRegistration) || costPerRegistration <= 0) {
    return 0;
  }
  return Math.floor(budget / costPerRegistration);
}
