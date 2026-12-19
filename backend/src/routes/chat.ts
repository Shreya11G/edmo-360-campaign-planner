import { AssetStatus, CampaignStatus, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { createTextGenerator } from '../generators';
import { logAudit } from '../lib/audit';
import { checkAssetCompliance } from '../lib/compliance';
import { prisma } from '../lib/prisma';
import { requireMarketingAccess } from '../middleware/auth';
import { fetchFullCampaign } from './campaigns';

const router = Router();
router.use(...requireMarketingAccess);

const messageSchema = z.object({
  message: z.string().trim().min(2).max(600),
  campaignId: z.string().optional().nullable(),
});

const confirmSchema = z.object({
  messageId: z.string().min(1),
  decision: z.enum(['confirm', 'cancel']),
});

interface PendingAction {
  type: 'CREATE_BRIEF' | 'GENERATE_RECOMMENDATIONS' | 'APPROVE_PLAN' | 'GENERATE_DRAFTS' | 'LAUNCH_CAMPAIGN';
  label: string;
  description: string;
  campaignId?: string;
  payload?: Record<string, unknown>;
  resolved?: 'confirmed' | 'cancelled';
}

router.get('/', async (req, res) => {
  const campaignId = typeof req.query.campaignId === 'string' && req.query.campaignId ? req.query.campaignId : undefined;
  const messages = await prisma.chatMessage.findMany({
    where: {
      userId: req.user!.id,
      ...(campaignId ? { OR: [{ campaignId }, { campaignId: null }] } : {}),
    },
    orderBy: { createdAt: 'asc' },
    take: 80,
  });
  res.json({ messages });
});

router.post('/message', async (req, res) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid chat message.' });
    return;
  }

  const text = parsed.data.message;
  const lower = text.toLowerCase();
  const campaignId = parsed.data.campaignId || null;

  await prisma.chatMessage.create({
    data: {
      userId: req.user!.id,
      campaignId,
      role: 'user',
      content: text,
    },
  });

  const generator = createTextGenerator();
  let assistantContent = '';
  let pendingAction: PendingAction | null = null;

  const activeCampaign = campaignId
    ? await prisma.campaign.findUnique({
        where: { id: campaignId },
        include: { recommendations: true, assets: true },
      })
    : null;

  if (lower.includes('launch') && activeCampaign) {
    const unapproved = activeCampaign.assets.filter((a) => a.status !== AssetStatus.APPROVED);
    if (activeCampaign.status === CampaignStatus.LAUNCHED) {
      assistantContent = `**${activeCampaign.title}** is already LIVE! Check the Launch tab to view live tracking links and simulated campaign IDs.`;
    } else if (activeCampaign.assets.length === 0) {
      assistantContent = `I can't launch **${activeCampaign.title}** yet because drafts haven't been generated. Approve the channel plan and generate drafts first.`;
    } else if (unapproved.length > 0) {
      assistantContent = `Launch is blocked for **${activeCampaign.title}**: ${unapproved.length} asset(s) still need review and approval (${unapproved.map((u) => u.title).join(', ')}). Approve each asset first, then ask me to launch.`;
    } else {
      assistantContent = `All ${activeCampaign.assets.length} assets for **${activeCampaign.title}** are approved and ready! Please confirm below to launch all selected channels (simulated).`;
      pendingAction = {
        type: 'LAUNCH_CAMPAIGN',
        label: 'Confirm & Launch Campaigns',
        description: `Launch ${activeCampaign.recommendations.filter((r) => r.isApproved).length} approved channels for "${activeCampaign.title}".`,
        campaignId: activeCampaign.id,
      };
    }
  } else if ((lower.includes('approve') && lower.includes('plan')) && activeCampaign) {
    const selected = activeCampaign.recommendations.filter((r) => r.isSelected);
    if (selected.length === 0) {
      assistantContent = `Select at least one channel recommendation for **${activeCampaign.title}** before approving the plan.`;
    } else {
      const budget = selected.reduce((s, r) => s + r.budget, 0);
      const regs = selected.reduce((s, r) => s + r.estimatedRegistrations, 0);
      assistantContent = `I'm ready to approve the channel plan for **${activeCampaign.title}**: ${selected.length} channels, $${budget.toLocaleString()} budget, ~${regs} projected registrations. Confirm below to lock in this plan.`;
      pendingAction = {
        type: 'APPROVE_PLAN',
        label: 'Confirm Plan Approval',
        description: `Approve ${selected.length} channels ($${budget.toLocaleString()} / ~${regs} regs).`,
        campaignId: activeCampaign.id,
      };
    }
  } else if ((lower.includes('draft') || lower.includes('ad copy') || lower.includes('landing page')) && activeCampaign) {
    if (activeCampaign.status !== CampaignStatus.PLAN_APPROVED && activeCampaign.status !== CampaignStatus.DRAFTS_READY) {
      assistantContent = `Before generating drafts, we need an approved channel plan for **${activeCampaign.title}**. Would you like me to prepare plan approval?`;
    } else {
      assistantContent = `Ready to generate ad copy for each approved channel, plus one landing page and one email-consent registration form for **${activeCampaign.title}** using the **${generator.name}** generator.`;
      pendingAction = {
        type: 'GENERATE_DRAFTS',
        label: 'Generate All Draft Assets',
        description: `Generate ad copy, landing page, and registration form for "${activeCampaign.title}".`,
        campaignId: activeCampaign.id,
      };
    }
  } else if ((lower.includes('recommend') || lower.includes('channel')) && activeCampaign) {
    assistantContent = `I can generate 6 channel recommendations (Google Search, Meta, LinkedIn, Retargeting, Organic, Email) tailored to **${activeCampaign.title}** ($${activeCampaign.paidBudget.toLocaleString()} budget). Confirm below to proceed.`;
    pendingAction = {
      type: 'GENERATE_RECOMMENDATIONS',
      label: 'Generate Recommendations',
      description: `Generate channel options from brief "${activeCampaign.title}".`,
      campaignId: activeCampaign.id,
    };
  } else {
    // Default: parse plain-language campaign brief (e.g. "Plan a webinar for the Online MBA on Jan 14 with $4,000")
    const intent = await generator.parseBriefFromPrompt(text);
    if (intent.missingFields.length === 0) {
      assistantContent = `${intent.summary}\n\nClick **Confirm & Create Brief** below to add this campaign and move straight to recommendations. (Nothing is approved or launched without your explicit confirmation.)`;
      pendingAction = {
        type: 'CREATE_BRIEF',
        label: 'Confirm & Create Brief',
        description: `${intent.title} · ${intent.program} · $${intent.paidBudget?.toLocaleString()} · Goal: ${intent.registrationGoal} regs`,
        payload: {
          eventType: intent.eventType,
          program: intent.program,
          title: intent.title,
          eventDate: intent.eventDate,
          audience: intent.audience,
          registrationGoal: intent.registrationGoal,
          paidBudget: intent.paidBudget,
        },
      };
    } else {
      assistantContent =
        `I parsed what I could! To create a brief, try including event type, program, date, and budget. For example:\n` +
        `> "Plan a webinar for the Online MBA on Jan 14 with $4,000"\n\n` +
        `Currently missing: **${intent.missingFields.join(', ')}**.`;
    }
  }

  const saved = await prisma.chatMessage.create({
    data: {
      userId: req.user!.id,
      campaignId,
      role: 'assistant',
      content: assistantContent,
      pendingAction: pendingAction ? (pendingAction as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });

  await logAudit({
    actor: req.user!,
    action: 'CHAT_PROMPT_PROCESSED',
    entityType: 'CHAT',
    campaignId,
    details: { generator: generator.name, proposedAction: pendingAction?.type ?? null },
  });

  res.json({ message: saved });
});

router.post('/confirm', async (req, res) => {
  const parsed = confirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid confirmation request.' });
    return;
  }

  const msg = await prisma.chatMessage.findFirst({
    where: { id: parsed.data.messageId, userId: req.user!.id },
  });
  if (!msg || !msg.pendingAction) {
    res.status(404).json({ error: 'Pending action not found.' });
    return;
  }

  const action = msg.pendingAction as unknown as PendingAction;
  if (action.resolved) {
    res.status(409).json({ error: `Action was already ${action.resolved}.` });
    return;
  }

  if (parsed.data.decision === 'cancel') {
    const updated = await prisma.chatMessage.update({
      where: { id: msg.id },
      data: {
        pendingAction: { ...action, resolved: 'cancelled' } as unknown as Prisma.InputJsonValue,
      },
    });
    res.json({ message: updated, cancelled: true });
    return;
  }

  // Execute action through the same strict server-side rules
  let resultCampaignId: string | null = action.campaignId ?? msg.campaignId ?? null;
  let feedbackText = '';

  if (action.type === 'CREATE_BRIEF' && action.payload) {
    const p = action.payload;
    const campaign = await prisma.campaign.create({
      data: {
        userId: req.user!.id,
        eventType: String(p.eventType),
        program: String(p.program),
        title: String(p.title),
        eventDate: String(p.eventDate),
        audience: String(p.audience),
        registrationGoal: Number(p.registrationGoal) || 100,
        paidBudget: Number(p.paidBudget) || 0,
        status: CampaignStatus.BRIEF_CREATED,
      },
    });
    resultCampaignId = campaign.id;

    // Immediately generate recommendations (safe non-approval step)
    const generator = createTextGenerator();
    const recs = await generator.generateRecommendations({
      eventType: campaign.eventType,
      program: campaign.program,
      title: campaign.title,
      eventDate: campaign.eventDate,
      audience: campaign.audience,
      registrationGoal: campaign.registrationGoal,
      paidBudget: campaign.paidBudget,
    });
    await prisma.$transaction([
      prisma.channelRecommendation.createMany({
        data: recs.map((r) => ({
          campaignId: campaign.id,
          ...r,
          isApproved: false,
        })),
      }),
      prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.RECOMMENDATIONS_READY, generatorUsed: generator.name },
      }),
    ]);

    await logAudit({
      actor: req.user!,
      action: 'BRIEF_CREATED',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      campaignId: campaign.id,
      details: { via: 'chat', title: campaign.title, paidBudget: campaign.paidBudget },
    });

    feedbackText = `Created **${campaign.title}** and generated ${recs.length} channel recommendations! Review them on the Recommendations step, then ask me to "approve plan" when ready.`;
  } else if (action.type === 'GENERATE_RECOMMENDATIONS' && resultCampaignId) {
    const campaign = await prisma.campaign.findUnique({ where: { id: resultCampaignId } });
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const generator = createTextGenerator();
    const recs = await generator.generateRecommendations(campaign);
    await prisma.$transaction([
      prisma.channelRecommendation.deleteMany({ where: { campaignId: campaign.id } }),
      prisma.channelRecommendation.createMany({
        data: recs.map((r) => ({ campaignId: campaign.id, ...r, isApproved: false })),
      }),
      prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.RECOMMENDATIONS_READY, generatorUsed: generator.name },
      }),
    ]);
    feedbackText = `Generated ${recs.length} fresh channel recommendations for **${campaign.title}**.`;
  } else if (action.type === 'APPROVE_PLAN' && resultCampaignId) {
    const campaign = await prisma.campaign.findUnique({
      where: { id: resultCampaignId },
      include: { recommendations: true },
    });
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const selected = campaign.recommendations.filter((r) => r.isSelected);
    if (selected.length === 0) {
      res.status(422).json({ error: 'Select at least one channel before approving.' });
      return;
    }
    await prisma.$transaction([
      prisma.channelRecommendation.updateMany({
        where: { campaignId: campaign.id, isSelected: true },
        data: { isApproved: true },
      }),
      prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.PLAN_APPROVED, planApprovedAt: new Date(), planApprovedBy: req.user!.email },
      }),
    ]);
    await logAudit({
      actor: req.user!,
      action: 'PLAN_APPROVED',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      campaignId: campaign.id,
      details: { via: 'chat', approvedChannels: selected.map((s) => s.channel) },
    });
    feedbackText = `Approved channel plan for **${campaign.title}** (${selected.length} channels). Say "generate drafts" to create ad copy, landing page, and registration form!`;
  } else if (action.type === 'GENERATE_DRAFTS' && resultCampaignId) {
    const campaign = await prisma.campaign.findUnique({
      where: { id: resultCampaignId },
      include: { recommendations: true },
    });
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const approvedRecs = campaign.recommendations.filter((r) => r.isApproved);
    if (approvedRecs.length === 0) {
      res.status(409).json({ error: 'Plan must be approved before generating drafts.' });
      return;
    }
    const generator = createTextGenerator();
    const bundle = await generator.generateDrafts(
      campaign,
      approvedRecs.map((r) => r.channel as Parameters<typeof generator.generateDrafts>[1][number])
    );
    const items = [
      ...bundle.adCopies.map((ad) => ({
        campaignId: campaign.id,
        recommendationId: approvedRecs.find((r) => r.channel === ad.channel)?.id ?? null,
        type: 'AD_COPY' as const,
        channel: ad.channel,
        title: ad.title,
        content: ad.content as unknown as Prisma.InputJsonValue,
        violations: checkAssetCompliance('AD_COPY', ad.channel, ad.content) as unknown as Prisma.InputJsonValue,
        status: AssetStatus.DRAFT,
        generatorUsed: generator.name,
      })),
      {
        campaignId: campaign.id,
        recommendationId: null,
        type: 'LANDING_PAGE' as const,
        channel: null,
        title: bundle.landingPage.title,
        content: bundle.landingPage.content as unknown as Prisma.InputJsonValue,
        violations: checkAssetCompliance('LANDING_PAGE', null, bundle.landingPage.content) as unknown as Prisma.InputJsonValue,
        status: AssetStatus.DRAFT,
        generatorUsed: generator.name,
      },
      {
        campaignId: campaign.id,
        recommendationId: null,
        type: 'REGISTRATION_FORM' as const,
        channel: null,
        title: bundle.registrationForm.title,
        content: bundle.registrationForm.content as unknown as Prisma.InputJsonValue,
        violations: checkAssetCompliance('REGISTRATION_FORM', null, bundle.registrationForm.content) as unknown as Prisma.InputJsonValue,
        status: AssetStatus.DRAFT,
        generatorUsed: generator.name,
      },
    ];
    await prisma.$transaction([
      prisma.asset.deleteMany({ where: { campaignId: campaign.id } }),
      prisma.asset.createMany({ data: items }),
      prisma.campaign.update({ where: { id: campaign.id }, data: { status: CampaignStatus.DRAFTS_READY } }),
    ]);
    await logAudit({
      actor: req.user!,
      action: 'DRAFTS_GENERATED',
      entityType: 'ASSET',
      campaignId: campaign.id,
      details: { via: 'chat', assetCount: items.length },
    });
    feedbackText = `Generated ${items.length} draft assets for **${campaign.title}**. Review, edit, and approve each asset on the Drafts & Checks step!`;
  } else if (action.type === 'LAUNCH_CAMPAIGN' && resultCampaignId) {
    const campaign = await prisma.campaign.findUnique({
      where: { id: resultCampaignId },
      include: { recommendations: true, assets: true },
    });
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const unapproved = campaign.assets.filter((a) => a.status !== AssetStatus.APPROVED);
    if (unapproved.length > 0 || campaign.assets.length === 0) {
      res.status(422).json({ error: 'Cannot launch until every asset is approved and compliant.' });
      return;
    }
    const approvedRecs = campaign.recommendations.filter((r) => r.isApproved);
    const now = new Date();
    const entries = approvedRecs.map((rec, i) => ({
      campaignId: campaign.id,
      channel: rec.channel,
      channelLabel: rec.channelLabel,
      externalCampaignId: `EDMO-${rec.channel.slice(0, 4).toUpperCase()}-C${i + 1}${now.getSeconds().toString().padStart(2, '0')}`,
      budget: rec.budget,
      estimatedRegistrations: rec.estimatedRegistrations,
      trackingUrl: `https://connected.example.edu/events/${campaign.id}?utm_source=${rec.channel}`,
      status: 'LIVE',
      launchedAt: now,
    }));
    await prisma.$transaction([
      prisma.launchEntry.createMany({ data: entries }),
      prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.LAUNCHED, launchedAt: now, launchedBy: req.user!.email },
      }),
    ]);
    await logAudit({
      actor: req.user!,
      action: 'CAMPAIGN_LAUNCHED',
      entityType: 'LAUNCH',
      entityId: campaign.id,
      campaignId: campaign.id,
      details: { via: 'chat', channels: entries.map((e) => e.channel) },
    });
    feedbackText = `Launched **${campaign.title}** across ${entries.length} channel(s)! (Simulated launch — view live URLs in the Launch tab.)`;
  }

  const updatedAction = await prisma.chatMessage.update({
    where: { id: msg.id },
    data: {
      pendingAction: { ...action, resolved: 'confirmed' } as unknown as Prisma.InputJsonValue,
      ...(resultCampaignId ? { campaignId: resultCampaignId } : {}),
    },
  });

  const followUp = await prisma.chatMessage.create({
    data: {
      userId: req.user!.id,
      campaignId: resultCampaignId,
      role: 'assistant',
      content: feedbackText,
    },
  });

  const campaign = resultCampaignId ? await fetchFullCampaign(resultCampaignId) : null;
  res.json({ updatedMessage: updatedAction, followUpMessage: followUp, campaign });
});

export default router;
