import { getEnv } from '../config/env';
import { prisma } from '../db/prisma';
import { redisSyncWorker } from './redisSyncWorker';

async function main() {
  getEnv();
  await prisma.$connect();
  console.log('[Worker] Connected to PostgreSQL.');
  await redisSyncWorker.start();
}

main().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});

process.on('SIGINT', async () => {
  redisSyncWorker.stop();
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  redisSyncWorker.stop();
  await prisma.$disconnect();
  process.exit(0);
});
