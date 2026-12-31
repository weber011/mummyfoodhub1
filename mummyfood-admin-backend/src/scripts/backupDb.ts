import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is required for backup.');
  process.exit(1);
}

const outDir = path.join(process.cwd(), 'backups');
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join(outDir, `mummyfood_admin_${stamp}.dump`);

console.log(`Creating PostgreSQL custom-format backup at ${outFile}...`);
execFileSync('pg_dump', ['--format=custom', '--no-owner', '--no-acl', `--file=${outFile}`, databaseUrl], {
  stdio: 'inherit',
});
console.log('Backup completed successfully.');
