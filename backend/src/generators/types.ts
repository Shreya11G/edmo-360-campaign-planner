import { ChannelKey } from '../lib/channels';
import {
  AdCopyContent,
  LandingPageContent,
  RegistrationFormContent,
} from '../lib/compliance';

export interface BriefInput {
  eventType: string;
  program: string;
  title: string;
  eventDate: string;
  audience: string;
  registrationGoal: number;
  paidBudget: number;
}

export interface GeneratedRecommendation {
  channel: ChannelKey;
  channelLabel: string;
  audience: string;
  reason: string;
  costPerRegistration: number;
  budget: number;
  estimatedRegistrations: number;
  isSelected: boolean;
}

export interface GeneratedDraftBundle {
  adCopies: Array<{
    channel: ChannelKey;
    title: string;
    content: AdCopyContent;
  }>;
  landingPage: {
    title: string;
    content: LandingPageContent;
  };
  registrationForm: {
    title: string;
    content: RegistrationFormContent;
  };
}

export interface ParsedChatBriefIntent {
  eventType?: string;
  program?: string;
  title?: string;
  eventDate?: string;
  audience?: string;
  registrationGoal?: number;
  paidBudget?: number;
  missingFields: string[];
  summary: string;
}

export type GeneratorProviderName = 'template' | 'groq';

export interface TextGenerator {
  readonly name: GeneratorProviderName;
  generateRecommendations(brief: BriefInput): Promise<GeneratedRecommendation[]>;
  generateDrafts(
    brief: BriefInput,
    selectedChannels: ChannelKey[]
  ): Promise<GeneratedDraftBundle>;
  regenerateAdCopy(
    brief: BriefInput,
    channel: ChannelKey,
    previousVersion: number
  ): Promise<AdCopyContent>;
  regenerateLandingPage(
    brief: BriefInput,
    previousVersion: number
  ): Promise<LandingPageContent>;
  regenerateRegistrationForm(
    brief: BriefInput,
    previousVersion: number
  ): Promise<RegistrationFormContent>;
  parseBriefFromPrompt(prompt: string): Promise<ParsedChatBriefIntent>;
}
