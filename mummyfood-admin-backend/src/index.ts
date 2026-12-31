import { getEnv } from './config/env';
import { prisma } from './db/prisma';
import { createApp } from './server';
import { ensureInitialAdminFromEnv } from './services/authService';
import { redisSyncWorker } from './worker/redisSyncWorker';

async function main() {
  const env = getEnv();
  await prisma.$connect();
  console.log('[Backend] PostgreSQL connected.');

  const boot = await ensureInitialAdminFromEnv();
  if (boot.created) {
    console.log(`[Backend] Bootstrapped initial admin account "${boot.username}".`);
  } else if (boot.username) {
    console.log(`[Backend] Admin account "${boot.username}" verified.`);
  } else {
    console.warn(`[Backend] Admin bootstrap skipped: ${boot.reason}`);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[Backend] Listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  if (env.ENABLE_EMBEDDED_WORKER) {
    redisSyncWorker.start().catch((err) => {
      console.error('[Backend] Embedded worker start error:', err?.message);
    });
  }

  const shutdown = async () => {
    console.log('[Backend] Shutting down gracefully...');
    redisSyncWorker.stop();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Backend] Startup failed:', err);
  process.exit(1);
});
