import { CHANNEL_LIST, ChannelKey, CHANNELS, estimateRegistrations } from '../lib/channels';
import {
  AdCopyContent,
  LandingPageContent,
  RegistrationFormContent,
} from '../lib/compliance';
import {
  BriefInput,
  GeneratedDraftBundle,
  GeneratedRecommendation,
  ParsedChatBriefIntent,
  TextGenerator,
} from './types';

function truncateClean(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const candidate = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return candidate.replace(/[.,;:\-]+$/, '').trim();
}

function shortProgram(program: string): string {
  return program
    .replace(/Master of Science in /i, 'MS ')
    .replace(/Master of Business Administration/i, 'MBA')
    .replace(/Bachelor of Science in /i, 'BS ')
    .replace(/Master of Public Health/i, 'MPH')
    .replace(/Master of /i, 'M. ')
    .trim();
}

function formatReadableDate(isoOrRaw: string): string {
  const parsed = new Date(isoOrRaw);
  if (Number.isNaN(parsed.getTime())) return isoOrRaw;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export class TemplateGenerator implements TextGenerator {
  readonly name = 'template' as const;

  async generateRecommendations(brief: BriefInput): Promise<GeneratedRecommendation[]> {
    const budget = Math.max(0, Number(brief.paidBudget) || 0);
    const shortProg = shortProgram(brief.program);

    const rationaleMap: Record<ChannelKey, { audience: string; reason: string }> = {
      google_search: {
        audience: `Active searchers comparing ${shortProg} ${brief.eventType.toLowerCase()}s & flexible US degrees`,
        reason: `Captures high-intent prospective students already researching ${brief.program}, driving the strongest conversion-to-attendance rate.`,
      },
      meta: {
        audience: `${brief.audience} (ages 23–44) engaged with career growth & higher education content`,
        reason: `Cost-efficient visual discovery across Instagram and Facebook ideal for filling top-of-funnel ${brief.eventType.toLowerCase()} seats quickly.`,
      },
      linkedin: {
        audience: `Mid-career professionals matching "${brief.audience}" with relevant job titles and education`,
        reason: `Reaches working professionals with verified career profiles; higher CPR but strong qualification for ${shortProg} admissions.`,
      },
      retargeting: {
        audience: `Recent Connected University website visitors and incomplete ${shortProg} inquiry form starters`,
        reason: `Converts warm prospects who already know the brand at the lowest paid cost per registration.`,
      },
      organic: {
        audience: `Connected University alumni, faculty followers, and current student networks`,
        reason: `Builds authentic social proof through faculty spotlights and student stories with minimal paid media spend.`,
      },
      email: {
        audience: `Opted-in CRM leads who requested ${shortProg} info in the past 6 months`,
        reason: `Highest ROI nurture channel; timely reminder sequences convert warm opted-in leads directly into registrants.`,
      },
    };

    // Allocate budget across channels, rounded to clean $10 increments where possible
    let remaining = budget;
    return CHANNEL_LIST.map((ch, idx) => {
      let allocated = 0;
      if (budget > 0) {
        if (idx === CHANNEL_LIST.length - 1) {
          allocated = Math.max(0, Math.round(remaining));
        } else {
          allocated = Math.round((budget * ch.defaultBudgetShare) / 10) * 10;
          allocated = Math.min(allocated, remaining);
          remaining -= allocated;
        }
      }
      const meta = rationaleMap[ch.key];
      const preselect = ch.key !== 'organic'; // Pre-select 5 strongest channels by default
      return {
        channel: ch.key,
        channelLabel: ch.label,
        audience: meta.audience,
        reason: meta.reason,
        costPerRegistration: ch.costPerRegistration,
        budget: allocated,
        estimatedRegistrations: estimateRegistrations(allocated, ch.costPerRegistration),
        isSelected: preselect,
      };
    });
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
    const prog = shortProgram(brief.program);
    const dateShort = formatReadableDate(brief.eventDate);
    const eventLower = brief.eventType.toLowerCase();
    const variant = previousVersion % 3;

    let headline = '';
    let description = '';
    let callToAction = 'Reserve Your Spot';
    let displayUrl = 'connected.example.edu/events';
    let platformNotes = '';

    switch (channel) {
      case 'google_search': {
        const headlines = [
          `${prog} ${brief.eventType}`,
          `Join ${prog} Live`,
          `Explore ${prog} Now`,
        ];
        const descriptions = [
          `Join Connected Univ on ${dateShort}. Meet ${prog} faculty, ask Q&As & review admissions steps.`,
          `Live ${eventLower} for ${prog}. Explore curriculum, tuition options & how to apply. Save seat.`,
          `Meet Connected Univ advisors on ${dateShort} to explore our ${prog} format and deadlines.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'Register Now';
        displayUrl = `connected.example.edu/${prog.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        platformNotes = 'Google Search limits: Headline ≤ 30 chars, Description ≤ 90 chars.';
        break;
      }
      case 'meta': {
        const headlines = [
          `Explore ${prog} at Connected U`,
          `Live ${prog} ${brief.eventType}`,
          `Shape Your Next Step: ${prog}`,
        ];
        const descriptions = [
          `Join our live ${eventLower} on ${dateShort}. Hear from ${prog} faculty and learn about scholarships and application timelines.`,
          `Curious about the ${brief.program}? Attend "${brief.title}" to preview coursework and connect with advisors.`,
          `Flexible pathways for ${brief.audience}. RSVP for our free ${dateShort} ${eventLower} to get all your questions answered.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'Sign Up';
        platformNotes = 'Meta Feed limits: Headline ≤ 40 chars, Primary Text ≤ 125 chars.';
        break;
      }
      case 'linkedin': {
        const headlines = [
          `Connected University ${prog}: Live ${brief.eventType} (${dateShort})`,
          `Advance Your Skills with ${brief.program} — Free ${brief.eventType}`,
          `Inside the ${prog} Curriculum: Meet Faculty & Advisors`,
        ];
        const descriptions = [
          `Designed for ${brief.audience}: join Connected University on ${dateShort} to explore our ${brief.program} structure, cohort network, and admissions criteria.`,
          `Considering a ${brief.program}? Connect directly with faculty and admissions staff during our live ${eventLower} to review coursework and flexible pacing.`,
          `Explore how Connected University supports working learners in the ${brief.program}. Save your seat for "${brief.title}" on ${dateShort}.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'Register';
        platformNotes = 'LinkedIn limits: Headline ≤ 70 chars, Intro Text ≤ 150 chars.';
        break;
      }
      case 'retargeting': {
        const headlines = [
          `Still Exploring ${prog}?`,
          `Don't Miss ${prog} Live`,
          `Finish Your ${prog} RSVP`,
        ];
        const descriptions = [
          `You checked out our ${prog} page—join our live ${dateShort} ${eventLower} to ask faculty your questions directly.`,
          `Seats are open for "${brief.title}" on ${dateShort}. Hear program highlights and application tips from Connected U.`,
          `Ready for a closer look at ${brief.program}? Register in 60 seconds for our upcoming ${eventLower}.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'Save My Seat';
        platformNotes = 'Retargeting limits: Headline ≤ 40 chars, Body ≤ 125 chars.';
        break;
      }
      case 'organic': {
        const headlines = [
          `You're Invited: ${brief.title} (${dateShort})`,
          `Go Inside Connected University's ${brief.program}`,
          `Live Q&A with ${prog} Faculty & Admissions Advisors`,
        ];
        const descriptions = [
          `Thinking about our ${brief.program}? Join Connected University on ${dateShort} for an interactive ${eventLower}. We'll cover curriculum highlights, flexible scheduling for ${brief.audience}, and key admissions dates. RSVP via the link in bio!`,
          `Meet the people behind Connected University's ${prog} community. During "${brief.title}" on ${dateShort}, faculty and current advisors will walk through coursework, tuition planning, and how to submit a strong application.`,
          `Have questions about balancing graduate study with daily life? Bring them to our ${dateShort} ${eventLower} for ${brief.program}. Reserve your spot today.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'RSVP Now';
        platformNotes = 'Organic Social limits: Title ≤ 80 chars, Caption ≤ 280 chars.';
        break;
      }
      case 'email': {
        const headlines = [
          `Join us ${dateShort}: ${brief.title}`,
          `Your invite to our ${prog} ${brief.eventType}`,
          `Questions about ${prog}? Ask our faculty live`,
        ];
        const descriptions = [
          `Hi there, you're invited to Connected University's upcoming ${eventLower}, "${brief.title}", on ${dateShort}. Discover how the ${brief.program} curriculum supports ${brief.audience}, explore financial aid resources, and review application deadlines with our admissions team during a live Q&A.`,
          `We're hosting a live ${eventLower} on ${dateShort} focused on our ${brief.program}. You'll get an inside look at course formats, advisor support, and tips for preparing your application materials. Save your spot today—we look forward to welcoming you.`,
          `Still weighing your next academic step? Join Connected University on ${dateShort} for "${brief.title}". Hear directly from ${prog} faculty and get clear answers on prerequisites, tuition options, and upcoming cohort start dates.`,
        ];
        headline = truncateClean(headlines[variant]!, config.maxHeadlineLength);
        description = truncateClean(descriptions[variant]!, config.maxDescriptionLength);
        callToAction = 'Reserve My Seat';
        platformNotes = 'Email limits: Subject ≤ 60 chars, Body ≤ 300 chars.';
        break;
      }
    }

    return { headline, description, callToAction, displayUrl, platformNotes };
  }

  async regenerateLandingPage(
    brief: BriefInput,
    previousVersion: number
  ): Promise<LandingPageContent> {
    const dateShort = formatReadableDate(brief.eventDate);
    const variant = previousVersion % 2;

    if (variant === 1) {
      return {
        headline: `Discover the ${brief.program} at Connected University`,
        subheadline: `Attend "${brief.title}" — ${brief.eventType} on ${dateShort}`,
        body: `Designed specifically for ${brief.audience}, this interactive ${brief.eventType.toLowerCase()} introduces Connected University's ${brief.program} curriculum, student support model, and upcoming application deadlines. Speak live with faculty and admissions advisors to evaluate whether this program fits your academic goals.`,
        bulletPoints: [
          `Overview of core courses, electives, and flexible pacing in ${brief.program}`,
          'Live Q&A with program faculty and dedicated admissions advisors',
          'Walkthrough of tuition, financial aid resources, and scholarship timelines',
          'Clear guidance on application materials and upcoming start dates',
        ],
        callToAction: 'Save Your Seat Today',
        footerDisclaimer:
          'Connected University is a fictional institution created for demonstration purposes. Attendance does not influence admissions decisions.',
      };
    }

    return {
      headline: brief.title,
      subheadline: `Connected University ${brief.eventType} · ${brief.program} · ${dateShort}`,
      body: `Join Connected University for a live ${brief.eventType.toLowerCase()} tailored to ${brief.audience}. You will explore how our ${brief.program} combines applied learning with flexible scheduling, hear real questions answered by faculty, and review the full admissions process step by step.`,
      bulletPoints: [
        `Inside look at the ${brief.program} curriculum and capstone experience`,
        'Meet faculty members and current academic support advisors',
        'Review admissions requirements, prerequisite guidance, and deadlines',
        'Explore financial aid, payment plans, and institutional resources',
      ],
      callToAction: 'Register for the Event',
      footerDisclaimer:
        'Connected University (example.edu) is a fictional university for EDMO 360 planning. Admission decisions are based on holistic review of completed applications.',
    };
  }

  async regenerateRegistrationForm(
    brief: BriefInput,
    previousVersion: number
  ): Promise<RegistrationFormContent> {
    const includePhone = previousVersion % 2 === 1;
    const fields: RegistrationFormContent['fields'] = [
      { id: 'firstName', label: 'First Name', name: 'firstName', type: 'text', required: true, placeholder: 'Alex' },
      { id: 'lastName', label: 'Last Name', name: 'lastName', type: 'text', required: true, placeholder: 'Rivera' },
      { id: 'email', label: 'Email Address', name: 'email', type: 'email', required: true, placeholder: 'alex.rivera@example.edu' },
      ...(includePhone
        ? [{ id: 'phone', label: 'Mobile Number (Optional)', name: 'phone', type: 'tel' as const, required: false, placeholder: '(555) 234-5678' }]
        : []),
      {
        id: 'startTerm',
        label: 'Target Start Term',
        name: 'startTerm',
        type: 'select',
        required: true,
        options: ['Spring 2027', 'Summer 2027', 'Fall 2027', 'Just Exploring'],
      },
      {
        id: 'emailConsent',
        label: `I consent to receive event reminders and ${brief.program} admissions emails from Connected University.`,
        name: 'emailConsent',
        type: 'checkbox',
        required: true,
      },
    ];

    return {
      title: `Register: ${brief.title}`,
      subtitle: `Reserve your spot for our ${brief.eventType.toLowerCase()} on ${formatReadableDate(brief.eventDate)}.`,
      fields,
      hasEmailConsent: true,
      emailConsentLabel: `I consent to receive event reminders and ${brief.program} admissions emails from Connected University.`,
      submitLabel: 'Complete Registration',
    };
  }

  async parseBriefFromPrompt(prompt: string): Promise<ParsedChatBriefIntent> {
    const text = prompt.trim();
    const lower = text.toLowerCase();

    // Event type
    let eventType: string | undefined;
    if (lower.includes('webinar')) eventType = 'Webinar';
    else if (lower.includes('info session') || lower.includes('information session')) eventType = 'Info Session';
    else if (lower.includes('open house')) eventType = 'Open House';
    else if (lower.includes('workshop')) eventType = 'Virtual Workshop';
    else if (lower.includes('campus tour') || lower.includes('tour')) eventType = 'Campus Tour';

    // Program
    let program: string | undefined;
    const knownPrograms = [
      'Online MBA',
      'MS Data Science',
      'BS Computer Science',
      'MS Cybersecurity',
      'Master of Public Health',
      'MBA',
      'MPH',
    ];
    for (const p of knownPrograms) {
      if (lower.includes(p.toLowerCase())) {
        program = p === 'MBA' ? 'Online MBA' : p === 'MPH' ? 'Master of Public Health' : p;
        break;
      }
    }
    if (!program) {
      const progMatch = text.match(/for (?:the |an? )?([A-Za-z0-9 &/-]{3,40}?)(?=\s+on\s|\s+with\s|\s+budget|\s+goal|[,.]|$)/i);
      if (progMatch?.[1]) {
        program = progMatch[1].trim();
      }
    }

    // Budget ($4,000 or 4000)
    let paidBudget: number | undefined;
    const budgetMatch = text.match(/\$\s?([\d,]+(?:\.\d{1,2})?)/);
    if (budgetMatch?.[1]) {
      paidBudget = Number(budgetMatch[1].replace(/,/g, ''));
    } else {
      const altBudget = text.match(/budget(?:\s+of)?\s+([\d,]+)/i);
      if (altBudget?.[1]) paidBudget = Number(altBudget[1].replace(/,/g, ''));
    }

    // Registration goal
    let registrationGoal: number | undefined;
    const goalMatch = text.match(/(\d{2,5})\s*(?:registrations|regs|attendees|sign[- ]?ups|leads)/i);
    if (goalMatch?.[1]) {
      registrationGoal = Number(goalMatch[1]);
    } else if (paidBudget) {
      registrationGoal = Math.max(40, Math.round(paidBudget / 28));
    }

    // Date (e.g., "Jan 14", "January 14", "2027-01-14")
    let eventDate: string | undefined;
    const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const monthMatch = text.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i);
    if (isoMatch?.[1]) {
      eventDate = `${isoMatch[1]}T18:00`;
    } else if (monthMatch) {
      const year = monthMatch[3] ? Number(monthMatch[3]) : new Date().getFullYear() + 1;
      const d = new Date(`${monthMatch[1]} ${monthMatch[2]}, ${year} 18:00:00`);
      if (!Number.isNaN(d.getTime())) {
        const pad = (n: number) => String(n).padStart(2, '0');
        eventDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T18:00`;
      }
    }

    const audience =
      program?.toLowerCase().includes('mba')
        ? 'Working professionals with 3+ years experience exploring flexible graduate degrees'
        : program?.toLowerCase().includes('bs')
        ? 'Prospective undergraduate & transfer students interested in technology'
        : 'Prospective graduate students and career-changers in the US';

    const title = program && eventType ? `${program} Live ${eventType}` : undefined;

    const missingFields: string[] = [];
    if (!eventType) missingFields.push('eventType');
    if (!program) missingFields.push('program');
    if (!eventDate) missingFields.push('eventDate');
    if (paidBudget === undefined) missingFields.push('paidBudget');

    const summary =
      missingFields.length === 0
        ? `Ready to create brief: "${title}" on ${formatReadableDate(eventDate!)} with $${paidBudget!.toLocaleString()} paid budget and ${registrationGoal} registration goal.`
        : `Parsed partial brief details. Still missing: ${missingFields.join(', ')}.`;

    return {
      eventType,
      program,
      title,
      eventDate,
      audience,
      registrationGoal,
      paidBudget,
      missingFields,
      summary,
    };
  }
}
