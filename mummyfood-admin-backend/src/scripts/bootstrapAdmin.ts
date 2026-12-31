import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { getEnv } from '../config/env';
import { prisma } from '../db/prisma';
import { ensureInitialAdminFromEnv } from '../services/authService';

async function run() {
  getEnv();
  await prisma.$connect();
  const res = await ensureInitialAdminFromEnv();
  console.log('Bootstrap result:', res);
  await prisma.$disconnect();
}

run().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
