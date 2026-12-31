import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { execFileSync } from 'child_process';

const databaseUrl = process.env.DATABASE_URL;
const dumpPath = process.argv[2];

if (!databaseUrl || !dumpPath) {
  console.error('Usage: tsx src/scripts/restoreDb.ts <path-to-dump-file> (requires DATABASE_URL)');
  process.exit(1);
}

console.log(`Restoring PostgreSQL backup from ${dumpPath}...`);
execFileSync('pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-acl', `--dbname=${databaseUrl}`, dumpPath], {
  stdio: 'inherit',
});
console.log('Restore completed successfully.');
