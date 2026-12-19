import { UserRole } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { logAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { sha256 } from '../lib/security';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  institution: string;
  emailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionTokenHash?: string;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      code: 'UNAUTHENTICATED',
    });
    return;
  }

  const tokenHash = sha256(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          institution: true,
          emailVerified: true,
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    }
    res.status(401).json({
      error: 'Session expired or invalid. Please sign in again.',
      code: 'SESSION_EXPIRED',
    });
    return;
  }

  req.user = session.user;
  req.sessionTokenHash = tokenHash;
  next();
}

export async function requireVerifiedEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    return;
  }
  if (!req.user.emailVerified) {
    await logAudit({
      actor: req.user,
      action: 'ACCESS_DENIED',
      entityType: 'AUTH',
      details: {
        reason: 'EMAIL_NOT_VERIFIED',
        method: req.method,
        path: req.originalUrl,
      },
    });
    res.status(403).json({
      error: 'Email verification required before accessing the campaign planner.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      await logAudit({
        actor: req.user,
        action: 'ACCESS_DENIED',
        entityType: 'AUTH',
        details: {
          reason: 'INSUFFICIENT_ROLE',
          requiredRoles: allowedRoles,
          userRole: req.user.role,
          method: req.method,
          path: req.originalUrl,
        },
      });
      res.status(403).json({
        error: 'Access denied. Admissions Advisors cannot access the EDMO 360 Campaign Planner.',
        code: 'FORBIDDEN_ROLE',
        role: req.user.role,
      });
      return;
    }

    next();
  };
}

export const requireMarketingAccess = [
  requireAuth,
  requireVerifiedEmail,
  requireRole(UserRole.MARKETING),
];
