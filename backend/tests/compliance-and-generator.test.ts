import { describe, expect, it } from 'vitest';
import { GroqGenerator } from '../src/generators/groqGenerator';
import { TemplateGenerator } from '../src/generators/templateGenerator';
import { estimateRegistrations } from '../src/lib/channels';
import {
  checkAdCopyCompliance,
  checkAssetCompliance,
  checkLandingPageCompliance,
  checkRegistrationFormCompliance,
} from '../src/lib/compliance';

describe('Compliance Checks (Step 4)', () => {
  it('blocks Google Search headline exceeding 30 characters', () => {
    const violations = checkAdCopyCompliance('google_search', {
      headline: 'Join Connected University MBA Live!', // 35 chars
      description: 'Explore our Online MBA program and meet faculty live on Jan 14.',
      callToAction: 'Register',
    });
    expect(violations.some((v) => v.rule === 'CHARACTER_LIMIT' && v.field === 'headline' && v.limit === 30)).toBe(true);
  });

  it('blocks Google Search description exceeding 90 characters', () => {
    const violations = checkAdCopyCompliance('google_search', {
      headline: 'Online MBA Webinar',
      description:
        'Join Connected University on January 14 to explore our entire Online MBA curriculum, scholarship options, and application deadlines in detail.',
      callToAction: 'Register',
    });
    expect(violations.some((v) => v.rule === 'CHARACTER_LIMIT' && v.field === 'description' && v.limit === 90)).toBe(true);
  });

  it('passes Google Search copy within 30/90 limits and free of prohibited claims', () => {
    const violations = checkAdCopyCompliance('google_search', {
      headline: 'Online MBA Live Webinar', // 23 chars
      description: 'Join Connected Univ on Jan 14. Meet faculty and review admissions steps.', // 72 chars
      callToAction: 'Register',
    });
    expect(violations).toEqual([]);
  });

  it('blocks Meta and LinkedIn copy exceeding channel limits', () => {
    const meta = checkAdCopyCompliance('meta', {
      headline: 'A headline that is definitely way too long for Meta ads',
      description: 'Short valid description.',
      callToAction: 'Sign Up',
    });
    expect(meta.some((v) => v.rule === 'CHARACTER_LIMIT' && v.limit === 40)).toBe(true);

    const linkedin = checkAdCopyCompliance('linkedin', {
      headline: 'Valid headline',
      description: 'X'.repeat(151),
      callToAction: 'Register',
    });
    expect(linkedin.some((v) => v.rule === 'CHARACTER_LIMIT' && v.limit === 150)).toBe(true);
  });

  it('blocks text that promises admission or guaranteed outcomes', () => {
    const admission = checkAdCopyCompliance('meta', {
      headline: 'Guaranteed admission today',
      description: 'Apply now for our Online MBA.',
      callToAction: 'Apply',
    });
    expect(admission.some((v) => v.rule === 'PROHIBITED_CLAIM')).toBe(true);

    const outcomes = checkLandingPageCompliance({
      headline: 'Online MBA Info Session',
      subheadline: 'Meet faculty',
      body: 'Our graduates enjoy 100% placement and a guaranteed salary boost after graduation.',
      bulletPoints: ['Live Q&A'],
      callToAction: 'RSVP',
      footerDisclaimer: 'Fictional demo.',
    });
    const claimViolations = outcomes.filter((v) => v.rule === 'PROHIBITED_CLAIM');
    expect(claimViolations.length).toBeGreaterThanOrEqual(2);
  });

  it('blocks registration form when email-consent field is missing or optional', () => {
    const missing = checkRegistrationFormCompliance({
      title: 'Register for Webinar',
      subtitle: 'Join us live',
      hasEmailConsent: false,
      emailConsentLabel: '',
      fields: [
        { id: 'email', label: 'Email', name: 'email', type: 'email', required: true },
      ],
      submitLabel: 'Submit',
    });
    expect(missing.some((v) => v.rule === 'MISSING_EMAIL_CONSENT')).toBe(true);

    const optional = checkRegistrationFormCompliance({
      title: 'Register for Webinar',
      subtitle: 'Join us live',
      hasEmailConsent: true,
      emailConsentLabel: 'I consent to receive event emails from Connected University.',
      fields: [
        { id: 'email', label: 'Email', name: 'email', type: 'email', required: true },
        {
          id: 'emailConsent',
          label: 'I consent to receive event emails from Connected University.',
          name: 'emailConsent',
          type: 'checkbox',
          required: false,
        },
      ],
      submitLabel: 'Submit',
    });
    expect(optional.some((v) => v.rule === 'MISSING_EMAIL_CONSENT')).toBe(true);
  });

  it('passes registration form with required email-consent field and email input', () => {
    const ok = checkRegistrationFormCompliance({
      title: 'Register: Online MBA Webinar',
      subtitle: 'Save your seat',
      hasEmailConsent: true,
      emailConsentLabel: 'I consent to receive event reminders and admissions emails.',
      fields: [
        { id: 'email', label: 'Email Address', name: 'email', type: 'email', required: true },
        {
          id: 'emailConsent',
          label: 'I consent to receive event reminders and admissions emails.',
          name: 'emailConsent',
          type: 'checkbox',
          required: true,
        },
      ],
      submitLabel: 'Complete Registration',
    });
    expect(ok).toEqual([]);
  });
});

describe('TextGenerator Interface (Template & Groq)', () => {
  const sampleBrief = {
    eventType: 'Webinar',
    program: 'Online MBA',
    title: 'Online MBA Spring Cohort Info Session',
    eventDate: '2027-01-14T18:00',
    audience: 'Working professionals seeking flexible graduate business education',
    registrationGoal: 140,
    paidBudget: 4000,
  };

  it('TemplateGenerator returns 6 recommendations with valid budget ÷ CPR estimates', async () => {
    const gen = new TemplateGenerator();
    const recs = await gen.generateRecommendations(sampleBrief);
    expect(recs.length).toBe(6);
    for (const r of recs) {
      expect(r.costPerRegistration).toBeGreaterThan(0);
      expect(r.estimatedRegistrations).toBe(estimateRegistrations(r.budget, r.costPerRegistration));
    }
    const totalBudget = recs.reduce((s, r) => s + r.budget, 0);
    expect(totalBudget).toBe(sampleBrief.paidBudget);
  });

  it('TemplateGenerator drafts pass all compliance checks across every channel', async () => {
    const gen = new TemplateGenerator();
    const bundle = await gen.generateDrafts(sampleBrief, [
      'google_search',
      'meta',
      'linkedin',
      'retargeting',
      'organic',
      'email',
    ]);
    for (const ad of bundle.adCopies) {
      const violations = checkAssetCompliance('AD_COPY', ad.channel, ad.content);
      expect(violations, `Violations in ${ad.channel}: ${JSON.stringify(violations)}`).toEqual([]);
    }
    expect(checkAssetCompliance('LANDING_PAGE', null, bundle.landingPage.content)).toEqual([]);
    expect(checkAssetCompliance('REGISTRATION_FORM', null, bundle.registrationForm.content)).toEqual([]);
  });

  it('GroqGenerator falls back cleanly to TemplateGenerator when API key is missing or placeholder', async () => {
    const groq = new GroqGenerator('your_groq_api_key_here');
    expect(groq.isConfigured).toBe(false);
    const recs = await groq.generateRecommendations(sampleBrief);
    expect(recs.length).toBeGreaterThanOrEqual(4);
    const ad = await groq.regenerateAdCopy(sampleBrief, 'google_search', 0);
    expect(ad.headline.length).toBeLessThanOrEqual(30);
    expect(ad.description.length).toBeLessThanOrEqual(90);
  });

  it('TemplateGenerator parses natural language prompt for chat planner', async () => {
    const gen = new TemplateGenerator();
    const parsed = await gen.parseBriefFromPrompt('Plan a webinar for the Online MBA on Jan 14 with $4,000');
    expect(parsed.eventType).toBe('Webinar');
    expect(parsed.program).toBe('Online MBA');
    expect(parsed.paidBudget).toBe(4000);
    expect(parsed.eventDate).toContain('-01-14');
    expect(parsed.missingFields).toEqual([]);
  });
});
