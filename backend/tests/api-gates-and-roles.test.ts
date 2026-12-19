import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Keep automated tests deterministic and avoid spending real Groq API quota
process.env.LLM_PROVIDER = 'template';

const { db, mockPrisma, resetDb, sentEmails, mockSendEmail } = vi.hoisted(() => {
  const sentEmails: Array<{ to: string; name: string; code: string; token: string }> = [];
  const mockSendEmail = vi.fn(async (params: { to: string; name: string; code: string; token: string }) => {
    sentEmails.push(params);
    return { delivered: true, provider: 'resend' as const, messageId: 'test-msg-id' };
  });

const db = {
  users: [] as any[],
  sessions: [] as any[],
  campaigns: [] as any[],
  recommendations: [] as any[],
  assets: [] as any[],
  launchEntries: [] as any[],
  auditLogs: [] as any[],
  chatMessages: [] as any[],
};

let seq = 1;
const nextId = (prefix: string) => `${prefix}_${seq++}`;

function resetDb() {
  db.users = [];
  db.sessions = [];
  db.campaigns = [];
  db.recommendations = [];
  db.assets = [];
  db.launchEntries = [];
  db.auditLogs = [];
  db.chatMessages = [];
  sentEmails.length = 0;
  mockSendEmail.mockClear();
  seq = 1;
}

function attachCampaignRelations(c: any, include?: any) {
  if (!c) return null;
  const out = { ...c };
  if (include?.recommendations) {
    out.recommendations = db.recommendations.filter((r) => r.campaignId === c.id);
  }
  if (include?.assets) {
    out.assets = db.assets.filter((a) => a.campaignId === c.id);
  }
  if (include?.launchEntries) {
    out.launchEntries = db.launchEntries.filter((l) => l.campaignId === c.id);
  }
  return out;
}

const mockPrisma = {
  $transaction: async (ops: any[]) => Promise.all(ops),
  user: {
    findUnique: async ({ where }: any) => {
      if (where.id) return db.users.find((u) => u.id === where.id) ?? null;
      if (where.email) return db.users.find((u) => u.email === where.email) ?? null;
      if (where.verificationToken) return db.users.find((u) => u.verificationToken === where.verificationToken) ?? null;
      return null;
    },
    delete: async ({ where }: any) => {
      db.users = db.users.filter((u) => u.id !== where.id);
    },
    create: async ({ data }: any) => {
      const row = { id: nextId('usr'), createdAt: new Date(), updatedAt: new Date(), ...data };
      db.users.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const u = db.users.find((x) => x.id === where.id);
      if (!u) throw new Error('User not found');
      Object.assign(u, data, { updatedAt: new Date() });
      return u;
    },
  },
  session: {
    create: async ({ data }: any) => {
      const row = { id: nextId('ses'), createdAt: new Date(), ...data };
      db.sessions.push(row);
      return row;
    },
    findUnique: async ({ where, include }: any) => {
      const s = db.sessions.find((x) => x.tokenHash === where.tokenHash);
      if (!s) return null;
      const user = db.users.find((u) => u.id === s.userId);
      return include?.user ? { ...s, user } : s;
    },
    delete: async ({ where }: any) => {
      db.sessions = db.sessions.filter((s) => s.id !== where.id);
    },
    deleteMany: async ({ where }: any) => {
      db.sessions = db.sessions.filter((s) => s.tokenHash !== where.tokenHash);
    },
  },
  campaign: {
    findMany: async ({ include }: any) =>
      [...db.campaigns].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => attachCampaignRelations(c, include)),
    findUnique: async ({ where, include }: any) => {
      const c = db.campaigns.find((x) => x.id === where.id);
      return attachCampaignRelations(c, include);
    },
    create: async ({ data }: any) => {
      const now = new Date();
      const row = {
        id: nextId('cmp'),
        generatorUsed: 'template',
        planApprovedAt: null,
        planApprovedBy: null,
        launchedAt: null,
        launchedBy: null,
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      db.campaigns.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const c = db.campaigns.find((x) => x.id === where.id);
      if (!c) throw new Error('Campaign not found');
      Object.assign(c, data, { updatedAt: new Date() });
      return c;
    },
    delete: async ({ where }: any) => {
      db.campaigns = db.campaigns.filter((x) => x.id !== where.id);
      db.recommendations = db.recommendations.filter((x) => x.campaignId !== where.id);
      db.assets = db.assets.filter((x) => x.campaignId !== where.id);
    },
  },
  channelRecommendation: {
    findFirst: async ({ where }: any) =>
      db.recommendations.find((r) => r.id === where.id && r.campaignId === where.campaignId) ?? null,
    createMany: async ({ data }: any) => {
      for (const d of data) {
        db.recommendations.push({
          id: nextId('rec'),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...d,
        });
      }
      return { count: data.length };
    },
    update: async ({ where, data }: any) => {
      const r = db.recommendations.find((x) => x.id === where.id);
      if (!r) throw new Error('Rec not found');
      Object.assign(r, data, { updatedAt: new Date() });
      return r;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const r of db.recommendations) {
        const matchCampaign = !where.campaignId || r.campaignId === where.campaignId;
        const matchSel = where.isSelected === undefined || r.isSelected === where.isSelected;
        if (matchCampaign && matchSel) {
          Object.assign(r, data, { updatedAt: new Date() });
          count++;
        }
      }
      return { count };
    },
    deleteMany: async ({ where }: any) => {
      db.recommendations = db.recommendations.filter((r) => r.campaignId !== where.campaignId);
    },
  },
  asset: {
    findFirst: async ({ where }: any) =>
      db.assets.find((a) => a.id === where.id && a.campaignId === where.campaignId) ?? null,
    createMany: async ({ data }: any) => {
      for (const d of data) {
        db.assets.push({
          id: nextId('ast'),
          version: 1,
          approvedAt: null,
          approvedBy: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...d,
        });
      }
      return { count: data.length };
    },
    update: async ({ where, data }: any) => {
      const a = db.assets.find((x) => x.id === where.id);
      if (!a) throw new Error('Asset not found');
      Object.assign(a, data, { updatedAt: new Date() });
      return a;
    },
    deleteMany: async ({ where }: any) => {
      db.assets = db.assets.filter((a) => a.campaignId !== where.campaignId);
    },
  },
  launchEntry: {
    createMany: async ({ data }: any) => {
      for (const d of data) {
        db.launchEntries.push({ id: nextId('lch'), ...d });
      }
      return { count: data.length };
    },
    deleteMany: async ({ where }: any) => {
      db.launchEntries = db.launchEntries.filter((l) => l.campaignId !== where.campaignId);
    },
  },
  auditLog: {
    create: async ({ data }: any) => {
      const row = { id: nextId('aud'), createdAt: new Date(), ...data };
      db.auditLogs.push(row);
      return row;
    },
    findMany: async ({ where, take }: any) => {
      let rows = [...db.auditLogs];
      if (where?.campaignId) rows = rows.filter((r) => r.campaignId === where.campaignId);
      if (where?.action) rows = rows.filter((r) => r.action === where.action);
      return rows.reverse().slice(0, take ?? 100);
    },
  },
  chatMessage: {
    findMany: async ({ where }: any) =>
      db.chatMessages.filter((m) => m.userId === where.userId),
    findFirst: async ({ where }: any) =>
      db.chatMessages.find((m) => m.id === where.id && m.userId === where.userId) ?? null,
    create: async ({ data }: any) => {
      const row = { id: nextId('msg'), createdAt: new Date(), ...data };
      db.chatMessages.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const m = db.chatMessages.find((x) => x.id === where.id);
      if (!m) throw new Error('Message not found');
      Object.assign(m, data);
      return m;
    },
  },
};

return { db, mockPrisma, resetDb, sentEmails, mockSendEmail };
});

vi.mock('../src/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/lib/email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/email')>();
  return {
    ...actual,
    getEmailProviderStatus: () => ({ configured: true, provider: 'resend' as const, from: 'test@example.edu' }),
    sendVerificationEmail: mockSendEmail,
  };
});

import { createApp } from '../src/app';

const app = createApp();

async function registerAndVerify(email: string, role: 'MARKETING' | 'ADMISSIONS_ADVISOR') {
  const reg = await request(app).post('/api/auth/register').send({
    name: role === 'MARKETING' ? 'Maya Patel' : 'Liam Chen',
    email,
    password: 'StrongPassword@123',
    role,
  });
  expect(reg.status).toBe(201);
  // Real app never exposes OTP in API response!
  expect(reg.body.emailVerification.devPreviewCode).toBeUndefined();
  const token = reg.body.token as string;
  const lastEmail = [...sentEmails].reverse().find((e) => e.to === email);
  expect(lastEmail).toBeTruthy();
  const ver = await request(app)
    .post('/api/auth/verify-email')
    .set('Authorization', `Bearer ${token}`)
    .send({ code: lastEmail!.code });
  expect(ver.status).toBe(200);
  return token;
}

describe('API Roles, Email Verification, Approval Gates & Audit Log', () => {
  beforeEach(() => {
    resetDb();
  });

  it('rejects unauthenticated access to planner routes with 401', async () => {
    const res = await request(app).get('/api/campaigns');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('blocks unverified users until they verify their 6-digit email code', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Jordan Brooks',
      email: 'jordan@example.edu',
      password: 'StrongPassword@123',
      role: 'MARKETING',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.emailVerification.devPreviewCode).toBeUndefined();
    const token = reg.body.token;
    const code = sentEmails[0]!.code;
    expect(code).toMatch(/^\d{6}$/);

    // Blocked before verification
    const blocked = await request(app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED');

    // Wrong code rejected
    const bad = await request(app)
      .post('/api/auth/verify-email')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: '000000' === code ? '111111' : '000000' });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_CODE');

    // Valid code unlocks planner
    const ok = await request(app)
      .post('/api/auth/verify-email')
      .set('Authorization', `Bearer ${token}`)
      .send({ code });
    expect(ok.status).toBe(200);
    expect(ok.body.user.emailVerified).toBe(true);

    const allowed = await request(app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${token}`);
    expect(allowed.status).toBe(200);
  });

  it('strictly blocks verified Admissions Advisors from all planner, audit, and chat APIs and logs ACCESS_DENIED', async () => {
    const advisorToken = await registerAndVerify('liam.chen@example.edu', 'ADMISSIONS_ADVISOR');

    const campaigns = await request(app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(campaigns.status).toBe(403);
    expect(campaigns.body.code).toBe('FORBIDDEN_ROLE');

    const audit = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(audit.status).toBe(403);

    const chat = await request(app)
      .post('/api/chat/message')
      .set('Authorization', `Bearer ${advisorToken}`)
      .send({ message: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' });
    expect(chat.status).toBe(403);

    const deniedLogs = db.auditLogs.filter((l) => l.action === 'ACCESS_DENIED');
    expect(deniedLogs.length).toBe(3);
  });

  it('enforces plan approval gate (no 0-channel approve, no drafts before plan approval)', async () => {
    const token = await registerAndVerify('maya.patel@example.edu', 'MARKETING');

    const created = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        eventType: 'Webinar',
        program: 'Online MBA',
        title: 'Online MBA Live Webinar',
        eventDate: '2027-01-14T18:00',
        audience: 'Working professionals',
        registrationGoal: 120,
        paidBudget: 4000,
      });
    expect(created.status).toBe(201);
    const id = created.body.campaign.id;

    // Cannot generate drafts before recommendations & plan approval
    const earlyDrafts = await request(app)
      .post(`/api/campaigns/${id}/drafts`)
      .set('Authorization', `Bearer ${token}`);
    expect(earlyDrafts.status).toBe(409);
    expect(earlyDrafts.body.code).toBe('PLAN_NOT_APPROVED');

    // Generate recommendations
    const recsRes = await request(app)
      .post(`/api/campaigns/${id}/recommendations`)
      .set('Authorization', `Bearer ${token}`);
    expect(recsRes.status).toBe(200);
    expect(recsRes.body.campaign.recommendations.length).toBe(6);

    // Deselect every channel -> block plan approval
    for (const r of recsRes.body.campaign.recommendations) {
      await request(app)
        .patch(`/api/campaigns/${id}/recommendations/${r.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isSelected: false });
    }
    const zeroApprove = await request(app)
      .post(`/api/campaigns/${id}/approve-plan`)
      .set('Authorization', `Bearer ${token}`);
    expect(zeroApprove.status).toBe(422);
    expect(zeroApprove.body.code).toBe('NO_CHANNELS_SELECTED');
  });

  it('blocks asset approval on server for length, outcome promises, and missing email consent', async () => {
    const token = await registerAndVerify('maya.patel@example.edu', 'MARKETING');

    const created = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        eventType: 'Webinar',
        program: 'Online MBA',
        title: 'Online MBA Spring Webinar',
        eventDate: '2027-01-14T18:00',
        audience: 'Working professionals',
        registrationGoal: 120,
        paidBudget: 4000,
      });
    const id = created.body.campaign.id;

    await request(app).post(`/api/campaigns/${id}/recommendations`).set('Authorization', `Bearer ${token}`);
    await request(app).post(`/api/campaigns/${id}/approve-plan`).set('Authorization', `Bearer ${token}`);
    const draftsRes = await request(app).post(`/api/campaigns/${id}/drafts`).set('Authorization', `Bearer ${token}`);
    const assets = draftsRes.body.campaign.assets as any[];

    const googleAd = assets.find((a) => a.channel === 'google_search');
    const regForm = assets.find((a) => a.type === 'REGISTRATION_FORM');

    // 1. Over-limit Google Search headline (> 30 chars)
    await request(app)
      .patch(`/api/campaigns/${id}/assets/${googleAd.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: {
          ...googleAd.content,
          headline: 'This Google headline is definitely too long for search',
        },
      });
    const blockedLen = await request(app)
      .post(`/api/campaigns/${id}/assets/${googleAd.id}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedLen.status).toBe(422);
    expect(blockedLen.body.violations.some((v: any) => v.rule === 'CHARACTER_LIMIT')).toBe(true);

    // 2. Prohibited admission promise
    await request(app)
      .patch(`/api/campaigns/${id}/assets/${googleAd.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: {
          ...googleAd.content,
          headline: 'Guaranteed admission now',
          description: 'Apply today for our Online MBA.',
        },
      });
    const blockedPromise = await request(app)
      .post(`/api/campaigns/${id}/assets/${googleAd.id}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedPromise.status).toBe(422);
    expect(blockedPromise.body.violations.some((v: any) => v.rule === 'PROHIBITED_CLAIM')).toBe(true);

    // 3. Missing email-consent field on registration form
    await request(app)
      .patch(`/api/campaigns/${id}/assets/${regForm.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: {
          ...regForm.content,
          hasEmailConsent: false,
          fields: regForm.content.fields.filter((f: any) => f.type !== 'checkbox'),
        },
      });
    const blockedForm = await request(app)
      .post(`/api/campaigns/${id}/assets/${regForm.id}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedForm.status).toBe(422);
    expect(blockedForm.body.violations.some((v: any) => v.rule === 'MISSING_EMAIL_CONSENT')).toBe(true);

    expect(db.auditLogs.filter((l) => l.action === 'ASSET_APPROVAL_BLOCKED').length).toBe(3);
  });

  it('blocks launch until every asset is approved, then launches cleanly and locks edits with full audit trail', async () => {
    const token = await registerAndVerify('maya.patel@example.edu', 'MARKETING');

    const created = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        eventType: 'Info Session',
        program: 'MS Data Science',
        title: 'MS Data Science Virtual Session',
        eventDate: '2027-02-05T19:00',
        audience: 'STEM graduates and analysts',
        registrationGoal: 100,
        paidBudget: 3500,
      });
    const id = created.body.campaign.id;

    await request(app).post(`/api/campaigns/${id}/recommendations`).set('Authorization', `Bearer ${token}`);
    await request(app).post(`/api/campaigns/${id}/approve-plan`).set('Authorization', `Bearer ${token}`);
    const draftsRes = await request(app).post(`/api/campaigns/${id}/drafts`).set('Authorization', `Bearer ${token}`);
    const assets = draftsRes.body.campaign.assets as any[];

    // Launch without confirmation rejected
    const noConfirm = await request(app)
      .post(`/api/campaigns/${id}/launch`)
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmed: false });
    expect(noConfirm.status).toBe(400);

    // Launch while assets are unapproved blocked
    const earlyLaunch = await request(app)
      .post(`/api/campaigns/${id}/launch`)
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmed: true });
    expect(earlyLaunch.status).toBe(422);
    expect(earlyLaunch.body.code).toBe('ASSETS_NOT_APPROVED');

    // Approve all assets
    for (const a of assets) {
      const ok = await request(app)
        .post(`/api/campaigns/${id}/assets/${a.id}/approve`)
        .set('Authorization', `Bearer ${token}`);
      expect(ok.status).toBe(200);
    }

    // Now launch succeeds
    const launched = await request(app)
      .post(`/api/campaigns/${id}/launch`)
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmed: true });
    expect(launched.status).toBe(200);
    expect(launched.body.launched).toBe(true);
    expect(launched.body.campaign.status).toBe('LAUNCHED');
    expect(launched.body.campaign.launchEntries.length).toBeGreaterThan(0);

    // Edits after launch are locked
    const postEdit = await request(app)
      .patch(`/api/campaigns/${id}/assets/${assets[0].id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content: assets[0].content });
    expect(postEdit.status).toBe(409);
    expect(postEdit.body.code).toBe('CAMPAIGN_LOCKED');

    // Audit log includes user, time, and actions
    const auditRes = await request(app)
      .get(`/api/audit?campaignId=${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.logs.map((l: any) => l.action);
    expect(actions).toContain('BRIEF_CREATED');
    expect(actions).toContain('PLAN_APPROVED');
    expect(actions).toContain('ASSET_APPROVED');
    expect(actions).toContain('CAMPAIGN_LAUNCHED');
    expect(auditRes.body.logs[0].userEmail).toBe('maya.patel@example.edu');
    expect(auditRes.body.logs[0].createdAt).toBeTruthy();
  });

  it('requires explicit confirm button before executing chat-proposed campaign creation', async () => {
    const token = await registerAndVerify('maya.patel@example.edu', 'MARKETING');

    const chatRes = await request(app)
      .post('/api/chat/message')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.message.pendingAction?.type).toBe('CREATE_BRIEF');

    // Nothing created before confirmation!
    expect(db.campaigns.length).toBe(0);

    const confirmRes = await request(app)
      .post('/api/chat/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ messageId: chatRes.body.message.id, decision: 'confirm' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.campaign.title).toContain('Online MBA');
    expect(confirmRes.body.campaign.recommendations.length).toBe(6);
  });

  it('verifies email via one-click link token and removes demo-accounts route', async () => {
    const demoRes = await request(app).get('/api/auth/demo-accounts');
    expect(demoRes.status).toBe(404);

    const reg = await request(app).post('/api/auth/register').send({
      name: 'Taylor Reed',
      email: 'taylor@example.edu',
      password: 'StrongPassword@123',
      role: 'MARKETING',
    });
    expect(reg.status).toBe(201);
    const linkToken = sentEmails[0]!.token;

    const verifyLink = await request(app)
      .post('/api/auth/verify-email-link')
      .send({ token: linkToken });
    expect(verifyLink.status).toBe(200);
    expect(verifyLink.body.verified).toBe(true);
    expect(verifyLink.body.user.emailVerified).toBe(true);

    // Token cannot be reused
    const reuse = await request(app)
      .post('/api/auth/verify-email-link')
      .send({ token: linkToken });
    expect(reuse.status).toBe(400);
  });
});
