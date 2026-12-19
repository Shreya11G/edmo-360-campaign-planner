import Groq from 'groq-sdk';
import { ChannelKey, CHANNELS, estimateRegistrations } from '../lib/channels';
import {
  AdCopyContent,
  LandingPageContent,
  RegistrationFormContent,
} from '../lib/compliance';
import { TemplateGenerator } from './templateGenerator';
import {
  BriefInput,
  GeneratedDraftBundle,
  GeneratedRecommendation,
  ParsedChatBriefIntent,
  TextGenerator,
} from './types';

function isValidGroqKey(key: string | undefined): key is string {
  if (!key) return false;
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed === 'your_groq_api_key_here') return false;
  if (trimmed.toLowerCase().includes('placeholder')) return false;
  return trimmed.length > 10;
}

export class GroqGenerator implements TextGenerator {
  readonly name = 'groq' as const;
  private readonly fallback = new TemplateGenerator();
  private readonly model: string;
  private readonly client: Groq | null;

  constructor(apiKey?: string, model?: string) {
    this.model = model || process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    this.client = isValidGroqKey(apiKey) ? new Groq({ apiKey }) : null;
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  private async askJson<T>(systemPrompt: string, userPrompt: string): Promise<T | null> {
    if (!this.client) return null;
    try {
      const completion = await this.client.chat.completions.create({
        model: this.model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });
      const raw = completion.choices[0]?.message?.content;
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (error) {
      console.warn('[GroqGenerator] API error, falling back to TemplateGenerator:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  async generateRecommendations(brief: BriefInput): Promise<GeneratedRecommendation[]> {
    const base = await this.fallback.generateRecommendations(brief);
    const result = await this.askJson<{
      recommendations: Array<{
        channel: string;
        audience: string;
        reason: string;
        budget: number;
        isSelected: boolean;
      }>;
    }>(
      'You are EDMO 360, an admissions campaign strategist for Connected University (fictional US university). Return JSON with key "recommendations" containing 4 to 6 items using channels from: google_search, meta, linkedin, retargeting, organic, email. Never promise admission or guaranteed outcomes.',
      JSON.stringify({ brief, totalPaidBudget: brief.paidBudget, channelCPRs: Object.values(CHANNELS).map((c) => ({ channel: c.key, cpr: c.costPerRegistration })) })
    );

    if (!result?.recommendations || !Array.isArray(result.recommendations) || result.recommendations.length < 4) {
      return base;
    }

    const mapped: GeneratedRecommendation[] = [];
    for (const item of result.recommendations.slice(0, 6)) {
      const config = (CHANNELS as Record<string, (typeof CHANNELS)[ChannelKey]>)[item.channel];
      if (!config) continue;
      const safeBudget = Math.max(0, Math.round(Number(item.budget) || 0));
      mapped.push({
        channel: config.key,
        channelLabel: config.label,
        audience: String(item.audience || '').slice(0, 220) || 'Prospective Connected University students',
        reason: String(item.reason || '').slice(0, 280) || 'Recommended based on event brief.',
        costPerRegistration: config.costPerRegistration,
        budget: safeBudget,
        estimatedRegistrations: estimateRegistrations(safeBudget, config.costPerRegistration),
        isSelected: Boolean(item.isSelected),
      });
    }

    return mapped.length >= 4 ? mapped : base;
  }

  async generateDrafts(
    brief: BriefInput,
    selectedChannels: ChannelKey[]
  ): Promise<GeneratedDraftBundle> {
    const adCopies = await Promise.all(
      selectedChannels.map(async (channel) => ({
        channel,
        title: `${CHANNELS[channel].label} Ad Copy`,
        content: await this.regenerateAdCopy(brief, channel, 0),
      }))
    );

    const landingPage = {
      title: `${brief.program} — Event Landing Page`,
      content: await this.regenerateLandingPage(brief, 0),
    };

    const registrationForm = {
      title: `${brief.eventType} Registration Form`,
      content: await this.regenerateRegistrationForm(brief, 0),
    };

    return { adCopies, landingPage, registrationForm };
  }

  async regenerateAdCopy(
    brief: BriefInput,
    channel: ChannelKey,
    previousVersion: number
  ): Promise<AdCopyContent> {
    const config = CHANNELS[channel];
    const result = await this.askJson<Partial<AdCopyContent>>(
      `You write compliant higher-education admissions ad copy for Connected University (fictional). Return JSON { "headline", "description", "callToAction", "displayUrl" }. Strictly obey limits: headline <= ${config.maxHeadlineLength} chars, description <= ${config.maxDescriptionLength} chars. NEVER promise admission, acceptance, jobs, salaries, or guaranteed outcomes.`,
      JSON.stringify({ brief, channel: config.label, variantSeed: previousVersion + 1 })
    );

    if (result?.headline && result?.description && result?.callToAction) {
      return {
        headline: String(result.headline),
        description: String(result.description),
        callToAction: String(result.callToAction),
        displayUrl: result.displayUrl ? String(result.displayUrl) : 'connected.example.edu/events',
        platformNotes: `${config.label} limits: ${config.headlineLabel} ≤ ${config.maxHeadlineLength} chars, ${config.descriptionLabel} ≤ ${config.maxDescriptionLength} chars.`,
      };
    }

    return this.fallback.regenerateAdCopy(brief, channel, previousVersion);
  }

  async regenerateLandingPage(
    brief: BriefInput,
    previousVersion: number
  ): Promise<LandingPageContent> {
    const result = await this.askJson<Partial<LandingPageContent>>(
      'Write a compliant university event landing page for Connected University (fictional). Return JSON { "headline", "subheadline", "body", "bulletPoints": string[], "callToAction", "footerDisclaimer" }. Never promise admission or guaranteed career outcomes.',
      JSON.stringify({ brief, variantSeed: previousVersion + 1 })
    );

    if (result?.headline && result?.body && Array.isArray(result?.bulletPoints)) {
      return {
        headline: String(result.headline),
        subheadline: String(result.subheadline ?? brief.program),
        body: String(result.body),
        bulletPoints: result.bulletPoints.map(String).slice(0, 6),
        callToAction: String(result.callToAction ?? 'Register Now'),
        footerDisclaimer: String(
          result.footerDisclaimer ??
            'Connected University is a fictional institution for demonstration purposes.'
        ),
      };
    }

    return this.fallback.regenerateLandingPage(brief, previousVersion);
  }

  async regenerateRegistrationForm(
    brief: BriefInput,
    previousVersion: number
  ): Promise<RegistrationFormContent> {
    // Form schema is safety-critical (email consent field); keep template structure reliable
    return this.fallback.regenerateRegistrationForm(brief, previousVersion);
  }

  async parseBriefFromPrompt(prompt: string): Promise<ParsedChatBriefIntent> {
    const fallback = await this.fallback.parseBriefFromPrompt(prompt);
    const result = await this.askJson<ParsedChatBriefIntent>(
      'Extract event campaign brief fields from the user message. Return JSON { "eventType", "program", "title", "eventDate" (YYYY-MM-DDTHH:mm if date mentioned), "audience", "registrationGoal" (number), "paidBudget" (number), "missingFields": string[], "summary": string }.',
      prompt
    );
    if (result && typeof result.summary === 'string' && Array.isArray(result.missingFields)) {
      return {
        eventType: result.eventType ?? fallback.eventType,
        program: result.program ?? fallback.program,
        title: result.title ?? fallback.title,
        eventDate: result.eventDate ?? fallback.eventDate,
        audience: result.audience ?? fallback.audience,
        registrationGoal: result.registrationGoal ?? fallback.registrationGoal,
        paidBudget: result.paidBudget ?? fallback.paidBudget,
        missingFields: result.missingFields,
        summary: result.summary,
      };
    }
    return fallback;
  }
}
