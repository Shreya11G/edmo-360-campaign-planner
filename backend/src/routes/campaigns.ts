import { AssetStatus, AssetType, CampaignStatus, Prisma } from '@prisma/client';
import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createTextGenerator, getProviderStatus } from '../generators';
import { logAudit } from '../lib/audit';
import { ChannelKey, CHANNELS, estimateRegistrations } from '../lib/channels';
import { checkAssetCompliance } from '../lib/compliance';
import { prisma } from '../lib/prisma';
import { requireMarketingAccess } from '../middleware/auth';

const router = Router();

// Every single route in this router enforces:
// 1. Valid authenticated session (401)
// 2. Verified email address (403 EMAIL_NOT_VERIFIED)
// 3. MARKETING role — ADMISSIONS_ADVISOR strictly blocked (403 FORBIDDEN_ROLE)
router.use(...requireMarketingAccess);

const briefSchema = z.object({
  eventType: z.string().trim().min(2, 'Event type is required').max(60),
  program: z.string().trim().min(2, 'Program is required').max(120),
  title: z.string().trim().min(3, 'Event title is required').max(160),
  eventDate: z.string().trim().min(4, 'Event date and time is required').max(80),
  audience: z.string().trim().min(3, 'Target audience is required').max(300),
  registrationGoal: z.coerce.number().int().min(1, 'Registration goal must be at least 1').max(100000),
  paidBudget: z.coerce.number().min(0, 'Budget cannot be negative').max(1000000),
});

const updateRecSchema = z.object({
  budget: z.coerce.number().min(0, 'Budget cannot be negative').max(1000000).optional(),
  isSelected: z.boolean().optional(),
});

const updateAssetSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  content: z.record(z.string(), z.unknown()),
});

const launchSchema = z.object({
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to launch campaigns.',
  }),
});

export function buildCampaignSummary(campaign: {
  registrationGoal: number;
  paidBudget: number;
  recommendations: Array<{ isSelected: boolean; isApproved: boolean; budget: number; estimatedRegistrations: number }>;
  assets: Array<{ status: AssetStatus; violations: unknown }>;
}) {
  const selectedRecs = campaign.recommendations.filter((r) => r.isSelected);
  const selectedBudget = selectedRecs.reduce((sum, r) => sum + r.budget, 0);
  const selectedEstimatedRegs = selectedRecs.reduce((sum, r) => sum + r.estimatedRegistrations, 0);
  const goalProgressPct =
    campaign.registrationGoal > 0
      ? Math.round((selectedEstimatedRegs / campaign.registrationGoal) * 100)
      : 0;
  const totalAssets = campaign.assets.length;
  const approvedAssets = campaign.assets.filter((a) => a.status === AssetStatus.APPROVED).length;
  const blockingIssues = campaign.assets.reduce((count, a) => {
    const list = Array.isArray(a.violations) ? a.violations : [];
    return count + list.length;
  }, 0);

  return {
    selectedCount: selectedRecs.length,
    selectedBudget,
    budgetDelta: selectedBudget - campaign.paidBudget,
    selectedEstimatedRegs,
    goalDelta: selectedEstimatedRegs - campaign.registrationGoal,
    goalProgressPct,
    totalAssets,
    approvedAssets,
    allAssetsApproved: totalAssets > 0 && approvedAssets === totalAssets,
    blockingIssues,
    canLaunch: totalAssets > 0 && approvedAssets === totalAssets && blockingIssues === 0,
  };
}

export async function fetchFullCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      recommendations: { orderBy: { createdAt: 'asc' } },
      assets: { orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] },
      launchEntries: { orderBy: { launchedAt: 'asc' } },
    },
  });
  if (!campaign) return null;
  return {
    ...campaign,
    summary: buildCampaignSummary(campaign),
  };
}

function makeSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
}

router.get('/', async (_req, res) => {
  const campaigns = await prisma.campaign.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      recommendations: {
        select: { isSelected: true, isApproved: true, budget: true, estimatedRegistrations: true },
      },
      assets: { select: { status: true, violations: true } },
      launchEntries: { select: { id: true, status: true } },
    },
  });

  res.json({
    campaigns: campaigns.map((c) => ({
      ...c,
      summary: buildCampaignSummary(c),
    })),
    provider: getProviderStatus(),
  });
});

router.post('/', async (req, res) => {
  const parsed = briefSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid campaign brief.',
      issues: parsed.error.issues,
    });
    return;
  }

  const campaign = await prisma.campaign.create({
    data: {
      ...parsed.data,
      userId: req.user!.id,
      status: CampaignStatus.BRIEF_CREATED,
    },
  });

  await logAudit({
    actor: req.user!,
    action: 'BRIEF_CREATED',
    entityType: 'CAMPAIGN',
    entityId: campaign.id,
    campaignId: campaign.id,
    details: {
      title: campaign.title,
      program: campaign.program,
      eventType: campaign.eventType,
      paidBudget: campaign.paidBudget,
      registrationGoal: campaign.registrationGoal,
    },
  });

  const full = await fetchFullCampaign(campaign.id);
  res.status(201).json({ campaign: full });
});

router.get('/:id', async (req, res) => {
  const campaign = await fetchFullCampaign(req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  res.json({ campaign, provider: getProviderStatus() });
});

router.patch('/:id', async (req, res) => {
  const existing = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (existing.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Launched campaigns are locked and cannot be edited.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const parsed = briefSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid brief updates.',
      issues: parsed.error.issues,
    });
    return;
  }

  await prisma.campaign.update({
    where: { id: existing.id },
    data: parsed.data,
  });

  await logAudit({
    actor: req.user!,
    action: 'BRIEF_UPDATED',
    entityType: 'CAMPAIGN',
    entityId: existing.id,
    campaignId: existing.id,
    details: parsed.data as Record<string, unknown>,
  });

  res.json({ campaign: await fetchFullCampaign(existing.id) });
});

router.delete('/:id', async (req, res) => {
  const existing = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (existing.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Launched campaigns cannot be deleted for audit compliance.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  await logAudit({
    actor: req.user!,
    action: 'CAMPAIGN_DELETED',
    entityType: 'CAMPAIGN',
    entityId: existing.id,
    details: { title: existing.title },
  });

  await prisma.campaign.delete({ where: { id: existing.id } });
  res.json({ deleted: true });
});

// Step 2: Generate 4 to 6 channel recommendations
router.post('/:id/recommendations', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Cannot regenerate recommendations for a launched campaign.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const generator = createTextGenerator();
  const generated = await generator.generateRecommendations({
    eventType: campaign.eventType,
    program: campaign.program,
    title: campaign.title,
    eventDate: campaign.eventDate,
    audience: campaign.audience,
    registrationGoal: campaign.registrationGoal,
    paidBudget: campaign.paidBudget,
  });

  await prisma.$transaction([
    prisma.channelRecommendation.deleteMany({ where: { campaignId: campaign.id } }),
    prisma.asset.deleteMany({ where: { campaignId: campaign.id } }),
    prisma.channelRecommendation.createMany({
      data: generated.map((r) => ({
        campaignId: campaign.id,
        channel: r.channel,
        channelLabel: r.channelLabel,
        audience: r.audience,
        reason: r.reason,
        costPerRegistration: r.costPerRegistration,
        budget: r.budget,
        estimatedRegistrations: r.estimatedRegistrations,
        isSelected: r.isSelected,
        isApproved: false,
      })),
    }),
    prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.RECOMMENDATIONS_READY,
        generatorUsed: generator.name,
        planApprovedAt: null,
        planApprovedBy: null,
      },
    }),
  ]);

  await logAudit({
    actor: req.user!,
    action: 'RECOMMENDATIONS_GENERATED',
    entityType: 'RECOMMENDATION',
    campaignId: campaign.id,
    details: { count: generated.length, generator: generator.name },
  });

  res.json({ campaign: await fetchFullCampaign(campaign.id), provider: getProviderStatus() });
});

// Edit budget or selection of a channel recommendation
router.patch('/:id/recommendations/:recId', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Launched campaigns are locked and cannot be modified.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const rec = await prisma.channelRecommendation.findFirst({
    where: { id: req.params.recId, campaignId: campaign.id },
  });
  if (!rec) {
    res.status(404).json({ error: 'Recommendation option not found.' });
    return;
  }

  const parsed = updateRecSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  const nextBudget = parsed.data.budget !== undefined ? Math.round(parsed.data.budget * 100) / 100 : rec.budget;
  const nextSelected = parsed.data.isSelected !== undefined ? parsed.data.isSelected : rec.isSelected;
  const nextEst = estimateRegistrations(nextBudget, rec.costPerRegistration);

  // If plan was previously approved and channels/budget changed, revert to RECOMMENDATIONS_READY
  const needsReapproval =
    campaign.status === CampaignStatus.PLAN_APPROVED || campaign.status === CampaignStatus.DRAFTS_READY;

  await prisma.$transaction([
    prisma.channelRecommendation.update({
      where: { id: rec.id },
      data: {
        budget: nextBudget,
        isSelected: nextSelected,
        estimatedRegistrations: nextEst,
        ...(needsReapproval ? { isApproved: false } : {}),
      },
    }),
    ...(needsReapproval && parsed.data.isSelected !== undefined
      ? [
          prisma.campaign.update({
            where: { id: campaign.id },
            data: { status: CampaignStatus.RECOMMENDATIONS_READY, planApprovedAt: null, planApprovedBy: null },
          }),
        ]
      : []),
  ]);

  await logAudit({
    actor: req.user!,
    action: 'RECOMMENDATION_UPDATED',
    entityType: 'RECOMMENDATION',
    entityId: rec.id,
    campaignId: campaign.id,
    details: {
      channel: rec.channel,
      previousBudget: rec.budget,
      newBudget: nextBudget,
      previousSelected: rec.isSelected,
      newSelected: nextSelected,
      estimatedRegistrations: nextEst,
    },
  });

  res.json({ campaign: await fetchFullCampaign(campaign.id) });
});

// Gate: Approve the channel plan
router.post('/:id/approve-plan', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({
    where: { id: req.params.id },
    include: { recommendations: true },
  });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({ error: 'Campaign is already launched.', code: 'CAMPAIGN_LOCKED' });
    return;
  }
  if (campaign.recommendations.length === 0) {
    res.status(409).json({
      error: 'Generate campaign recommendations before approving the plan.',
      code: 'NO_RECOMMENDATIONS',
    });
    return;
  }

  const selected = campaign.recommendations.filter((r) => r.isSelected);
  if (selected.length === 0) {
    res.status(422).json({
      error: 'Select at least one campaign channel before approving the plan.',
      code: 'NO_CHANNELS_SELECTED',
    });
    return;
  }

  const totalBudget = selected.reduce((sum, r) => sum + r.budget, 0);
  const totalEstRegs = selected.reduce((sum, r) => sum + r.estimatedRegistrations, 0);

  await prisma.$transaction([
    prisma.channelRecommendation.updateMany({
      where: { campaignId: campaign.id, isSelected: true },
      data: { isApproved: true },
    }),
    prisma.channelRecommendation.updateMany({
      where: { campaignId: campaign.id, isSelected: false },
      data: { isApproved: false },
    }),
    prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.PLAN_APPROVED,
        planApprovedAt: new Date(),
        planApprovedBy: req.user!.email,
      },
    }),
  ]);

  await logAudit({
    actor: req.user!,
    action: 'PLAN_APPROVED',
    entityType: 'CAMPAIGN',
    entityId: campaign.id,
    campaignId: campaign.id,
    details: {
      approvedChannels: selected.map((s) => s.channel),
      selectedBudget: totalBudget,
      estimatedRegistrations: totalEstRegs,
      goal: campaign.registrationGoal,
    },
  });

  res.json({ campaign: await fetchFullCampaign(campaign.id) });
});

// Step 3: Generate Drafts (ad copy per approved channel + landing page + registration form)
router.post('/:id/drafts', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({
    where: { id: req.params.id },
    include: { recommendations: true },
  });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Cannot regenerate drafts for a launched campaign.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const approvedChannels = campaign.recommendations.filter((r) => r.isApproved);
  if (
    approvedChannels.length === 0 ||
    (campaign.status !== CampaignStatus.PLAN_APPROVED && campaign.status !== CampaignStatus.DRAFTS_READY)
  ) {
    res.status(409).json({
      error: 'Plan must be approved with at least one selected channel before generating drafts.',
      code: 'PLAN_NOT_APPROVED',
    });
    return;
  }

  const generator = createTextGenerator();
  const bundle = await generator.generateDrafts(
    {
      eventType: campaign.eventType,
      program: campaign.program,
      title: campaign.title,
      eventDate: campaign.eventDate,
      audience: campaign.audience,
      registrationGoal: campaign.registrationGoal,
      paidBudget: campaign.paidBudget,
    },
    approvedChannels.map((c) => c.channel as ChannelKey)
  );

  const assetPayloads = [
    ...bundle.adCopies.map((ad) => {
      const rec = approvedChannels.find((r) => r.channel === ad.channel);
      const violations = checkAssetCompliance('AD_COPY', ad.channel, ad.content);
      return {
        campaignId: campaign.id,
        recommendationId: rec?.id ?? null,
        type: AssetType.AD_COPY,
        channel: ad.channel,
        title: ad.title,
        content: ad.content as unknown as Prisma.InputJsonValue,
        status: violations.length > 0 ? AssetStatus.NEEDS_REVISION : AssetStatus.DRAFT,
        violations: violations as unknown as Prisma.InputJsonValue,
        generatorUsed: generator.name,
      };
    }),
    {
      campaignId: campaign.id,
      recommendationId: null,
      type: AssetType.LANDING_PAGE,
      channel: null,
      title: bundle.landingPage.title,
      content: bundle.landingPage.content as unknown as Prisma.InputJsonValue,
      status:
        checkAssetCompliance('LANDING_PAGE', null, bundle.landingPage.content).length > 0
          ? AssetStatus.NEEDS_REVISION
          : AssetStatus.DRAFT,
      violations: checkAssetCompliance('LANDING_PAGE', null, bundle.landingPage.content) as unknown as Prisma.InputJsonValue,
      generatorUsed: generator.name,
    },
    {
      campaignId: campaign.id,
      recommendationId: null,
      type: AssetType.REGISTRATION_FORM,
      channel: null,
      title: bundle.registrationForm.title,
      content: bundle.registrationForm.content as unknown as Prisma.InputJsonValue,
      status:
        checkAssetCompliance('REGISTRATION_FORM', null, bundle.registrationForm.content).length > 0
          ? AssetStatus.NEEDS_REVISION
          : AssetStatus.DRAFT,
      violations: checkAssetCompliance(
        'REGISTRATION_FORM',
        null,
        bundle.registrationForm.content
      ) as unknown as Prisma.InputJsonValue,
      generatorUsed: generator.name,
    },
  ];

  await prisma.$transaction([
    prisma.asset.deleteMany({ where: { campaignId: campaign.id } }),
    prisma.asset.createMany({ data: assetPayloads }),
    prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.DRAFTS_READY,
        generatorUsed: generator.name,
      },
    }),
  ]);

  await logAudit({
    actor: req.user!,
    action: 'DRAFTS_GENERATED',
    entityType: 'ASSET',
    campaignId: campaign.id,
    details: {
      assetCount: assetPayloads.length,
      channels: approvedChannels.map((c) => c.channel),
      generator: generator.name,
    },
  });

  res.json({ campaign: await fetchFullCampaign(campaign.id), provider: getProviderStatus() });
});

// Edit an asset (always re-runs compliance check & resets approval)
router.patch('/:id/assets/:assetId', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Launched campaigns are locked. Assets cannot be edited after launch.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const asset = await prisma.asset.findFirst({
    where: { id: req.params.assetId, campaignId: campaign.id },
  });
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }

  const parsed = updateAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid asset content.' });
    return;
  }

  const violations = checkAssetCompliance(asset.type, asset.channel, parsed.data.content);
  const nextStatus = violations.length > 0 ? AssetStatus.NEEDS_REVISION : AssetStatus.DRAFT;

  const updated = await prisma.asset.update({
    where: { id: asset.id },
    data: {
      ...(parsed.data.title ? { title: parsed.data.title } : {}),
      content: parsed.data.content as Prisma.InputJsonValue,
      violations: violations as unknown as Prisma.InputJsonValue,
      status: nextStatus,
      approvedAt: null,
      approvedBy: null,
      version: asset.version + 1,
    },
  });

  await logAudit({
    actor: req.user!,
    action: 'ASSET_EDITED',
    entityType: 'ASSET',
    entityId: asset.id,
    campaignId: campaign.id,
    details: {
      assetType: asset.type,
      channel: asset.channel,
      version: updated.version,
      violationCount: violations.length,
    },
  });

  res.json({
    asset: updated,
    violations,
    campaign: await fetchFullCampaign(campaign.id),
  });
});

// Regenerate a single asset
router.post('/:id/assets/:assetId/regenerate', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Launched campaigns are locked. Assets cannot be regenerated after launch.',
      code: 'CAMPAIGN_LOCKED',
    });
    return;
  }

  const asset = await prisma.asset.findFirst({
    where: { id: req.params.assetId, campaignId: campaign.id },
  });
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }

  const generator = createTextGenerator();
  const brief = {
    eventType: campaign.eventType,
    program: campaign.program,
    title: campaign.title,
    eventDate: campaign.eventDate,
    audience: campaign.audience,
    registrationGoal: campaign.registrationGoal,
    paidBudget: campaign.paidBudget,
  };

  let newContent: unknown;
  if (asset.type === AssetType.AD_COPY && asset.channel) {
    newContent = await generator.regenerateAdCopy(brief, asset.channel as ChannelKey, asset.version);
  } else if (asset.type === AssetType.LANDING_PAGE) {
    newContent = await generator.regenerateLandingPage(brief, asset.version);
  } else {
    newContent = await generator.regenerateRegistrationForm(brief, asset.version);
  }

  const violations = checkAssetCompliance(asset.type, asset.channel, newContent);
  const updated = await prisma.asset.update({
    where: { id: asset.id },
    data: {
      content: newContent as Prisma.InputJsonValue,
      violations: violations as unknown as Prisma.InputJsonValue,
      status: violations.length > 0 ? AssetStatus.NEEDS_REVISION : AssetStatus.DRAFT,
      approvedAt: null,
      approvedBy: null,
      version: asset.version + 1,
      generatorUsed: generator.name,
    },
  });

  await logAudit({
    actor: req.user!,
    action: 'ASSET_REGENERATED',
    entityType: 'ASSET',
    entityId: asset.id,
    campaignId: campaign.id,
    details: {
      assetType: asset.type,
      channel: asset.channel,
      version: updated.version,
      generator: generator.name,
      violationCount: violations.length,
    },
  });

  res.json({
    asset: updated,
    violations,
    campaign: await fetchFullCampaign(campaign.id),
  });
});

// Check compliance without modifying status
router.post('/:id/assets/:assetId/check', async (req, res) => {
  const asset = await prisma.asset.findFirst({
    where: { id: req.params.assetId, campaignId: req.params.id },
  });
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  const contentToCheck = req.body?.content ?? asset.content;
  const violations = checkAssetCompliance(asset.type, asset.channel, contentToCheck);
  res.json({ compliant: violations.length === 0, violations });
});

// Step 4 Gate: Approve single asset (STRICT server-side compliance check)
router.post('/:id/assets/:assetId/approve', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({ where: { id: req.params.id } });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({ error: 'Campaign is already launched.', code: 'CAMPAIGN_LOCKED' });
    return;
  }

  const asset = await prisma.asset.findFirst({
    where: { id: req.params.assetId, campaignId: campaign.id },
  });
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }

  const violations = checkAssetCompliance(asset.type, asset.channel, asset.content);
  if (violations.length > 0) {
    await prisma.asset.update({
      where: { id: asset.id },
      data: {
        status: AssetStatus.NEEDS_REVISION,
        violations: violations as unknown as Prisma.InputJsonValue,
        approvedAt: null,
        approvedBy: null,
      },
    });

    await logAudit({
      actor: req.user!,
      action: 'ASSET_APPROVAL_BLOCKED',
      entityType: 'ASSET',
      entityId: asset.id,
      campaignId: campaign.id,
      details: {
        assetType: asset.type,
        channel: asset.channel,
        violations: violations.map((v) => ({ rule: v.rule, field: v.field, message: v.message })),
      },
    });

    res.status(422).json({
      error: `Approval blocked by ${violations.length} compliance check${violations.length === 1 ? '' : 's'}. Fix the highlighted issues first.`,
      code: 'COMPLIANCE_CHECK_FAILED',
      violations,
      campaign: await fetchFullCampaign(campaign.id),
    });
    return;
  }

  const updated = await prisma.asset.update({
    where: { id: asset.id },
    data: {
      status: AssetStatus.APPROVED,
      violations: [] as Prisma.InputJsonValue,
      approvedAt: new Date(),
      approvedBy: req.user!.email,
    },
  });

  await logAudit({
    actor: req.user!,
    action: 'ASSET_APPROVED',
    entityType: 'ASSET',
    entityId: asset.id,
    campaignId: campaign.id,
    details: { assetType: asset.type, channel: asset.channel, version: asset.version },
  });

  res.json({
    asset: updated,
    campaign: await fetchFullCampaign(campaign.id),
  });
});

// Step 5 Gate: Simulated Launch (requires ALL assets approved & compliant + confirmation)
router.post('/:id/launch', async (req, res) => {
  const parsed = launchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'You must explicitly confirm campaign launch.',
      code: 'CONFIRMATION_REQUIRED',
    });
    return;
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: req.params.id },
    include: { recommendations: true, assets: true },
  });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === CampaignStatus.LAUNCHED) {
    res.status(409).json({
      error: 'Campaign has already been launched.',
      code: 'ALREADY_LAUNCHED',
    });
    return;
  }

  const approvedRecs = campaign.recommendations.filter((r) => r.isApproved);
  if (approvedRecs.length === 0) {
    res.status(409).json({
      error: 'Cannot launch: channel plan has not been approved yet.',
      code: 'PLAN_NOT_APPROVED',
    });
    return;
  }

  if (campaign.assets.length === 0) {
    res.status(409).json({
      error: 'Cannot launch: no draft assets have been generated.',
      code: 'NO_ASSETS',
    });
    return;
  }

  const unapproved = campaign.assets.filter((a) => a.status !== AssetStatus.APPROVED);
  if (unapproved.length > 0) {
    await logAudit({
      actor: req.user!,
      action: 'LAUNCH_BLOCKED',
      entityType: 'LAUNCH',
      campaignId: campaign.id,
      details: {
        reason: 'UNAPPROVED_ASSETS',
        pendingAssets: unapproved.map((a) => a.title),
      },
    });
    res.status(422).json({
      error: `Launch blocked: ${unapproved.length} asset${unapproved.length === 1 ? ' is' : 's are'} not yet approved.`,
      code: 'ASSETS_NOT_APPROVED',
      pendingAssets: unapproved.map((a) => ({ id: a.id, title: a.title, status: a.status })),
    });
    return;
  }

  // Defense-in-depth: re-run all compliance checks server-side right before launch
  const complianceFailures = campaign.assets.flatMap((a) => {
    const v = checkAssetCompliance(a.type, a.channel, a.content);
    return v.length > 0 ? [{ assetId: a.id, title: a.title, violations: v }] : [];
  });
  if (complianceFailures.length > 0) {
    res.status(422).json({
      error: 'Launch blocked: one or more assets failed compliance re-verification.',
      code: 'COMPLIANCE_CHECK_FAILED',
      failures: complianceFailures,
    });
    return;
  }

  const slug = makeSlug(campaign.title);
  const now = new Date();
  const launchData = approvedRecs.map((rec) => {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const prefix = rec.channel.slice(0, 4).toUpperCase();
    return {
      campaignId: campaign.id,
      channel: rec.channel,
      channelLabel: CHANNELS[rec.channel as ChannelKey]?.label ?? rec.channelLabel,
      externalCampaignId: `EDMO-${prefix}-${code}`,
      budget: rec.budget,
      estimatedRegistrations: rec.estimatedRegistrations,
      trackingUrl: `https://connected.example.edu/events/${slug}?utm_source=${rec.channel}&utm_campaign=edmo-${code.toLowerCase()}`,
      status: 'LIVE',
      launchedAt: now,
    };
  });

  await prisma.$transaction([
    prisma.launchEntry.deleteMany({ where: { campaignId: campaign.id } }),
    prisma.launchEntry.createMany({ data: launchData }),
    prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.LAUNCHED,
        launchedAt: now,
        launchedBy: req.user!.email,
      },
    }),
  ]);

  await logAudit({
    actor: req.user!,
    action: 'CAMPAIGN_LAUNCHED',
    entityType: 'LAUNCH',
    entityId: campaign.id,
    campaignId: campaign.id,
    details: {
      channelsLaunched: launchData.map((l) => l.channel),
      externalIds: launchData.map((l) => l.externalCampaignId),
      totalBudget: launchData.reduce((s, l) => s + l.budget, 0),
      totalEstimatedRegistrations: launchData.reduce((s, l) => s + l.estimatedRegistrations, 0),
      simulated: true,
    },
  });

  res.json({
    launched: true,
    campaign: await fetchFullCampaign(campaign.id),
  });
});

export default router;
