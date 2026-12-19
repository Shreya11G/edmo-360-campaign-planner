import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var __edmoPrisma: PrismaClient | undefined;
}

export const prisma =
  global.__edmoPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

// Reuse a single PrismaClient instance across hot reloads and warm serverless invocations
global.__edmoPrisma = prisma;
