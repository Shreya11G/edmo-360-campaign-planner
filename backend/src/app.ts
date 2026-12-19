import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { getProviderStatus } from './generators';
import { CHANNEL_LIST } from './lib/channels';
import { getEmailProviderStatus, isEduRestricted } from './lib/email';
import { requireMarketingAccess } from './middleware/auth';
import auditRouter from './routes/audit';
import authRouter from './routes/auth';
import campaignsRouter from './routes/campaigns';
import chatRouter from './routes/chat';

export function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/$/, '');
        if (allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        if (
          !isProd &&
          (normalized.startsWith('http://localhost:') || normalized.startsWith('http://127.0.0.1:'))
        ) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const email = getEmailProviderStatus();
    res.json({
      status: 'ok',
      service: 'EDMO 360 Campaign Planner API',
      institution: 'Connected University',
      eduRestricted: isEduRestricted(),
      emailConfigured: email.configured,
      emailProvider: email.provider,
      provider: getProviderStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.get('/api/channels', ...requireMarketingAccess, (_req, res) => {
    res.json({ channels: CHANNEL_LIST });
  });
  app.get('/api/provider-status', ...requireMarketingAccess, (_req, res) => {
    res.json({ provider: getProviderStatus(), email: getEmailProviderStatus() });
  });
  app.use('/api/campaigns', campaignsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/chat', chatRouter);

  // Express 5 wildcard 404 handler
  app.use('/api/{*splat}', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(status).json({ error: status === 500 ? 'Internal server error' : message });
  });

  return app;
}
