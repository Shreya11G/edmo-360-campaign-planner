import { Prisma, UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { getProviderStatus } from '../generators';
import { logAudit } from '../lib/audit';
import {
  EmailDeliveryError,
  getEmailProviderStatus,
  isAllowedEmailDomain,
  isEduRestricted,
  sendVerificationEmail,
} from '../lib/email';
import { prisma } from '../lib/prisma';
import {
  generateSessionToken,
  generateVerificationCode,
  hashPassword,
  verifyCodeConstantTime,
  verifyPassword,
} from '../lib/security';
import { requireAuth } from '../middleware/auth';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  role: z.enum(['MARKETING', 'ADMISSIONS_ADVISOR']).default('MARKETING'),
  inviteCode: z.string().trim().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const verifySchema = z
  .object({
    code: z.string().trim().optional(),
    token: z.string().trim().optional(),
  })
  .refine((data) => Boolean(data.code || data.token), {
    message: 'Verification code or token is required.',
  });

function serializeUser(user: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  institution: string;
  emailVerified: boolean;
  createdAt?: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    institution: user.institution,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}

async function createSession(userId: string): Promise<string> {
  const { raw, hash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  await prisma.session.create({
    data: { tokenHash: hash, userId, expiresAt },
  });
  return raw;
}

router.get('/config', (_req, res) => {
  const emailStatus = getEmailProviderStatus();
  res.json({
    eduRestricted: isEduRestricted(),
    inviteCodeRequiredForMarketing: Boolean(process.env.MARKETING_INVITE_CODE?.trim()),
    emailConfigured: emailStatus.configured,
  });
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid registration data.',
      issues: parsed.error.issues,
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const domainCheck = isAllowedEmailDomain(email);
  if (!domainCheck.allowed) {
    res.status(400).json({ error: domainCheck.reason, code: 'EMAIL_DOMAIN_RESTRICTED' });
    return;
  }

  const requiredInvite = process.env.MARKETING_INVITE_CODE?.trim();
  if (parsed.data.role === 'MARKETING' && requiredInvite) {
    if (!parsed.data.inviteCode || parsed.data.inviteCode !== requiredInvite) {
      res.status(403).json({
        error: 'A valid Marketing invite code is required to register with the Marketing role.',
        code: 'INVALID_INVITE_CODE',
      });
      return;
    }
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({
      error: 'An account with this email already exists. Please sign in instead.',
      code: 'EMAIL_EXISTS',
    });
    return;
  }

  const passwordHash = hashPassword(parsed.data.password);
  const { code, codeHash, token, expiresAt } = generateVerificationCode();

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      passwordHash,
      role: parsed.data.role as UserRole,
      institution: 'Connected University',
      emailVerified: false,
      verificationCodeHash: codeHash,
      verificationToken: token,
      verificationExpiresAt: expiresAt,
    },
  });

  let deliveryProvider: 'resend' | 'smtp';
  try {
    const delivery = await sendVerificationEmail({
      to: user.email,
      name: user.name,
      code,
      token,
    });
    deliveryProvider = delivery.provider;
  } catch (err) {
    // Roll back user creation so the email isn't permanently stuck unverified
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
    if (err instanceof EmailDeliveryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }

  const sessionToken = await createSession(user.id);

  await logAudit({
    actor: user,
    action: 'USER_REGISTERED',
    entityType: 'USER',
    entityId: user.id,
    details: { role: user.role, emailVerified: false, emailProvider: deliveryProvider },
  });

  res.status(201).json({
    token: sessionToken,
    user: serializeUser(user),
    emailVerification: {
      required: true,
      expiresAt,
    },
    provider: getProviderStatus(),
  });
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    await logAudit({
      actor: { email, name: 'Unknown', role: 'ANONYMOUS' },
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      details: { reason: 'INVALID_CREDENTIALS' },
    });
    res.status(401).json({
      error: 'Invalid email or password.',
      code: 'INVALID_CREDENTIALS',
    });
    return;
  }

  const sessionToken = await createSession(user.id);
  await logAudit({
    actor: user,
    action: 'LOGIN_SUCCEEDED',
    entityType: 'AUTH',
    entityId: user.id,
    details: { role: user.role, emailVerified: user.emailVerified },
  });

  res.json({
    token: sessionToken,
    user: serializeUser(user),
    emailVerification: user.emailVerified
      ? { required: false }
      : {
          required: true,
          expiresAt: user.verificationExpiresAt,
        },
    provider: getProviderStatus(),
  });
});

router.post('/logout', requireAuth, async (req, res) => {
  if (req.sessionTokenHash) {
    await prisma.session.deleteMany({ where: { tokenHash: req.sessionTokenHash } });
  }
  if (req.user) {
    await logAudit({
      actor: req.user,
      action: 'LOGOUT',
      entityType: 'AUTH',
      entityId: req.user.id,
    });
  }
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(401).json({ error: 'User not found.' });
    return;
  }
  res.json({
    user: serializeUser(user),
    emailVerification: user.emailVerified
      ? { required: false }
      : {
          required: true,
          expiresAt: user.verificationExpiresAt,
        },
    provider: getProviderStatus(),
  });
});

// Verify via authenticated session (6-digit OTP code or token)
router.post('/verify-email', requireAuth, async (req, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid verification request.' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (user.emailVerified) {
    res.json({ user: serializeUser(user), alreadyVerified: true });
    return;
  }

  if (!user.verificationExpiresAt || user.verificationExpiresAt < new Date()) {
    res.status(400).json({
      error: 'Verification code has expired. Please request a new code.',
      code: 'CODE_EXPIRED',
    });
    return;
  }

  let matched = false;
  if (parsed.data.code && user.verificationCodeHash) {
    matched = verifyCodeConstantTime(parsed.data.code, user.verificationCodeHash);
  } else if (parsed.data.token && user.verificationToken) {
    matched = parsed.data.token.trim() === user.verificationToken;
  }

  if (!matched) {
    await logAudit({
      actor: user,
      action: 'EMAIL_VERIFICATION_FAILED',
      entityType: 'USER',
      entityId: user.id,
      details: { reason: 'INVALID_CODE' },
    });
    res.status(400).json({
      error: 'Invalid verification code. Please check your email and try again.',
      code: 'INVALID_CODE',
    });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      verificationCodeHash: null,
      verificationToken: null,
      verificationExpiresAt: null,
    },
  });

  await logAudit({
    actor: updated,
    action: 'EMAIL_VERIFIED',
    entityType: 'USER',
    entityId: updated.id,
    details: { verifiedAt: new Date().toISOString() } as Prisma.InputJsonValue as Record<string, unknown>,
  });

  res.json({
    user: serializeUser(updated),
    verified: true,
    message: 'Email verified successfully. You can now access the platform.',
  });
});

// Verify via one-click link opened from email (works even in a different tab/browser)
router.post('/verify-email-link', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    res.status(400).json({ error: 'Verification token is required.', code: 'MISSING_TOKEN' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { verificationToken: token } });
  if (!user) {
    res.status(400).json({
      error: 'Verification link is invalid or has already been used.',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  if (!user.verificationExpiresAt || user.verificationExpiresAt < new Date()) {
    res.status(400).json({
      error: 'Verification link has expired. Please sign in and request a new verification email.',
      code: 'CODE_EXPIRED',
    });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      verificationCodeHash: null,
      verificationToken: null,
      verificationExpiresAt: null,
    },
  });

  await logAudit({
    actor: updated,
    action: 'EMAIL_VERIFIED',
    entityType: 'USER',
    entityId: updated.id,
    details: { method: 'email_link', verifiedAt: new Date().toISOString() },
  });

  res.json({
    verified: true,
    user: serializeUser(updated),
    message: 'Email verified successfully. You can now sign in and use the planner.',
  });
});

router.post('/resend-verification', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (user.emailVerified) {
    res.json({ alreadyVerified: true, message: 'Email is already verified.' });
    return;
  }

  const { code, codeHash, token, expiresAt } = generateVerificationCode();

  let deliveryProvider: 'resend' | 'smtp';
  try {
    const delivery = await sendVerificationEmail({
      to: user.email,
      name: user.name,
      code,
      token,
    });
    deliveryProvider = delivery.provider;
  } catch (err) {
    if (err instanceof EmailDeliveryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      verificationCodeHash: codeHash,
      verificationToken: token,
      verificationExpiresAt: expiresAt,
    },
  });

  await logAudit({
    actor: user,
    action: 'VERIFICATION_RESENT',
    entityType: 'USER',
    entityId: user.id,
    details: { emailProvider: deliveryProvider },
  });

  res.json({
    sent: true,
    expiresAt,
    message: `A new verification code has been sent to ${user.email}.`,
  });
});

export default router;
