import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireMarketingAccess } from '../middleware/auth';

const router = Router();
router.use(...requireMarketingAccess);

router.get('/', async (req, res) => {
  const campaignId = typeof req.query.campaignId === 'string' && req.query.campaignId ? req.query.campaignId : undefined;
  const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
  const limitRaw = Number(req.query.limit) || 100;
  const limit = Math.min(Math.max(limitRaw, 1), 250);

  const logs = await prisma.auditLog.findMany({
    where: {
      ...(campaignId ? { campaignId } : {}),
      ...(action ? { action } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  res.json({ logs });
});

export default router;
