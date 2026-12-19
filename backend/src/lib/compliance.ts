import { getChannelConfig } from './channels';

export type ViolationSeverity = 'ERROR' | 'WARNING';

export interface ComplianceViolation {
  rule: 'CHARACTER_LIMIT' | 'PROHIBITED_CLAIM' | 'MISSING_EMAIL_CONSENT' | 'INVALID_CONTENT';
  field: string;
  message: string;
  severity: ViolationSeverity;
  matchedText?: string;
  limit?: number;
  actual?: number;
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

interface ProhibitedPattern {
  regex: RegExp;
  label: string;
}

const PROHIBITED_PATTERNS: ProhibitedPattern[] = [
  { regex: /\bguaranteed?\s+(?:admission|acceptance|entry|enrollment|spot|seat|offer)\b/i, label: 'Guaranteed admission/acceptance claim' },
  { regex: /\bassured?\s+(?:admission|acceptance|entry|enrollment|placement|job)\b/i, label: 'Assured admission or placement claim' },
  { regex: /\bpromise[ds]?\s+(?:admission|acceptance|entry|placement|a\s+job|jobs|employment|success)\b/i, label: 'Promised admission or outcome claim' },
  { regex: /\b100%\s*(?:acceptance|admission|placement|employment|job|pass|hiring|visa|success|scholarship)\b/i, label: '100% outcome or admission claim' },
  { regex: /\bguaranteed?\s+(?:job|jobs|employment|placement|career|salary|income|roi|promotion|visa|scholarship|degree)\b/i, label: 'Guaranteed career, salary, or outcome claim' },
  { regex: /\b(?:will|you'?ll)\s+(?:definitely|certainly|absolutely)\s+(?:get\s+in|be\s+admitted|be\s+accepted|land\s+a\s+job|get\s+hired)\b/i, label: 'Definite admission or job outcome claim' },
  { regex: /\b(?:instant|automatic|auto)\s+(?:admission|acceptance|approval|enrollment)\b/i, label: 'Instant/automatic admission claim' },
  { regex: /\beveryone\s+(?:is\s+|gets\s+)?(?:accepted|admitted)\b/i, label: 'Universal acceptance claim' },
  { regex: /\bno[- ]rejection\b/i, label: 'No-rejection admission claim' },
  { regex: /\bdouble\s+your\s+salary\b/i, label: 'Unverified salary outcome promise' },
  { regex: /\b(?:get\s+a\s+job\s+or\s+your\s+money\s+back|money[- ]back\s+guarantee)\b/i, label: 'Job/money-back outcome guarantee' },
  { regex: /\bno[- ]risk\s+admission\b/i, label: 'No-risk admission claim' },
  { regex: /\bcertain\s+admission\b/i, label: 'Certain admission claim' },
];

function scanForProhibitedClaims(text: string, field: string): ComplianceViolation[] {
  if (!text || typeof text !== 'string') return [];
  const violations: ComplianceViolation[] = [];
  for (const pattern of PROHIBITED_PATTERNS) {
    const match = text.match(pattern.regex);
    if (match) {
      violations.push({
        rule: 'PROHIBITED_CLAIM',
        field,
        severity: 'ERROR',
        matchedText: match[0],
        message: `${pattern.label}: remove "${match[0]}". Admissions marketing cannot promise admission or guaranteed outcomes.`,
      });
    }
  }
  return violations;
}

export function checkAdCopyCompliance(
  channel: string | null | undefined,
  content: Partial<AdCopyContent>
): ComplianceViolation[] {
  const violations: ComplianceViolation[] = [];
  const config = getChannelConfig(channel);

  const headline = typeof content.headline === 'string' ? content.headline : '';
  const description = typeof content.description === 'string' ? content.description : '';
  const cta = typeof content.callToAction === 'string' ? content.callToAction : '';

  if (!headline.trim()) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'headline',
      severity: 'ERROR',
      message: 'Headline cannot be empty.',
    });
  }

  if (!description.trim()) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'description',
      severity: 'ERROR',
      message: 'Description cannot be empty.',
    });
  }

  if (config) {
    if (headline.length > config.maxHeadlineLength) {
      violations.push({
        rule: 'CHARACTER_LIMIT',
        field: 'headline',
        severity: 'ERROR',
        limit: config.maxHeadlineLength,
        actual: headline.length,
        message: `${config.label} ${config.headlineLabel.toLowerCase()} is ${headline.length} characters (max ${config.maxHeadlineLength}).`,
      });
    }
    if (description.length > config.maxDescriptionLength) {
      violations.push({
        rule: 'CHARACTER_LIMIT',
        field: 'description',
        severity: 'ERROR',
        limit: config.maxDescriptionLength,
        actual: description.length,
        message: `${config.label} ${config.descriptionLabel.toLowerCase()} is ${description.length} characters (max ${config.maxDescriptionLength}).`,
      });
    }
  }

  violations.push(...scanForProhibitedClaims(headline, 'headline'));
  violations.push(...scanForProhibitedClaims(description, 'description'));
  violations.push(...scanForProhibitedClaims(cta, 'callToAction'));

  return violations;
}

export function checkLandingPageCompliance(content: Partial<LandingPageContent>): ComplianceViolation[] {
  const violations: ComplianceViolation[] = [];
  const headline = typeof content.headline === 'string' ? content.headline : '';
  const subheadline = typeof content.subheadline === 'string' ? content.subheadline : '';
  const body = typeof content.body === 'string' ? content.body : '';
  const cta = typeof content.callToAction === 'string' ? content.callToAction : '';
  const disclaimer = typeof content.footerDisclaimer === 'string' ? content.footerDisclaimer : '';
  const bullets = Array.isArray(content.bulletPoints) ? content.bulletPoints : [];

  if (!headline.trim()) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'headline',
      severity: 'ERROR',
      message: 'Landing page headline cannot be empty.',
    });
  }
  if (!body.trim()) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'body',
      severity: 'ERROR',
      message: 'Landing page body copy cannot be empty.',
    });
  }

  violations.push(...scanForProhibitedClaims(headline, 'headline'));
  violations.push(...scanForProhibitedClaims(subheadline, 'subheadline'));
  violations.push(...scanForProhibitedClaims(body, 'body'));
  violations.push(...scanForProhibitedClaims(cta, 'callToAction'));
  violations.push(...scanForProhibitedClaims(disclaimer, 'footerDisclaimer'));
  bullets.forEach((b, idx) => {
    if (typeof b === 'string') {
      violations.push(...scanForProhibitedClaims(b, `bulletPoints[${idx}]`));
    }
  });

  return violations;
}

export function checkRegistrationFormCompliance(content: Partial<RegistrationFormContent>): ComplianceViolation[] {
  const violations: ComplianceViolation[] = [];
  const fields = Array.isArray(content.fields) ? content.fields : [];

  if (!content.title || !content.title.trim()) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'title',
      severity: 'ERROR',
      message: 'Registration form title cannot be empty.',
    });
  }

  const hasEmailField = fields.some((f) => f && f.type === 'email');
  if (!hasEmailField) {
    violations.push({
      rule: 'INVALID_CONTENT',
      field: 'fields',
      severity: 'ERROR',
      message: 'Registration form must include an email address field.',
    });
  }

  // Require BOTH the explicit email consent toggle AND an email-consent checkbox field with non-empty consent wording
  const consentField = fields.find(
    (f) =>
      f &&
      f.type === 'checkbox' &&
      (f.name.toLowerCase().includes('consent') || f.label.toLowerCase().includes('consent') || f.label.toLowerCase().includes('email'))
  );

  const consentText = (consentField?.label ?? content.emailConsentLabel ?? '').trim();

  if (!content.hasEmailConsent || !consentField) {
    violations.push({
      rule: 'MISSING_EMAIL_CONSENT',
      field: 'hasEmailConsent',
      severity: 'ERROR',
      message: 'Registration form must include a required email-consent checkbox field (CAN-SPAM / privacy compliance).',
    });
  } else if (!consentField.required) {
    violations.push({
      rule: 'MISSING_EMAIL_CONSENT',
      field: 'fields',
      severity: 'ERROR',
      message: 'The email-consent checkbox field must be marked as required before launch.',
    });
  } else if (consentText.length < 10) {
    violations.push({
      rule: 'MISSING_EMAIL_CONSENT',
      field: 'emailConsentLabel',
      severity: 'ERROR',
      message: 'Email-consent wording must clearly describe what communications the registrant agrees to receive.',
    });
  }

  violations.push(...scanForProhibitedClaims(content.title ?? '', 'title'));
  violations.push(...scanForProhibitedClaims(content.subtitle ?? '', 'subtitle'));
  violations.push(...scanForProhibitedClaims(content.emailConsentLabel ?? '', 'emailConsentLabel'));
  fields.forEach((f, idx) => {
    if (f?.label) {
      violations.push(...scanForProhibitedClaims(f.label, `fields[${idx}].label`));
    }
  });

  return violations;
}

export function checkAssetCompliance(
  type: 'AD_COPY' | 'LANDING_PAGE' | 'REGISTRATION_FORM',
  channel: string | null | undefined,
  content: unknown
): ComplianceViolation[] {
  const safeContent = (content && typeof content === 'object' ? content : {}) as Record<string, unknown>;
  switch (type) {
    case 'AD_COPY':
      return checkAdCopyCompliance(channel, safeContent as Partial<AdCopyContent>);
    case 'LANDING_PAGE':
      return checkLandingPageCompliance(safeContent as Partial<LandingPageContent>);
    case 'REGISTRATION_FORM':
      return checkRegistrationFormCompliance(safeContent as Partial<RegistrationFormContent>);
    default:
      return [
        {
          rule: 'INVALID_CONTENT',
          field: 'type',
          severity: 'ERROR',
          message: `Unknown asset type: ${String(type)}`,
        },
      ];
  }
}
