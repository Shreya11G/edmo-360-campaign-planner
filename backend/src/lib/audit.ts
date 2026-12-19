import { Prisma, UserRole } from '@prisma/client';
import { prisma } from './prisma';

export interface AuditActor {
  id?: string | null;
  email: string;
  name: string;
  role: UserRole | 'ANONYMOUS';
}

export async function logAudit(params: {
  actor: AuditActor;
  action: string;
  entityType: 'AUTH' | 'USER' | 'CAMPAIGN' | 'RECOMMENDATION' | 'ASSET' | 'LAUNCH' | 'CHAT';
  entityId?: string | null;
  campaignId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.actor.id ?? null,
        userEmail: params.actor.email,
        userName: params.actor.name,
        userRole: params.actor.role,
        campaignId: params.campaignId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    console.error('[AuditLog] Failed to write audit entry:', err);
  }
}
