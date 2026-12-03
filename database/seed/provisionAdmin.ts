import * as dotenv from 'dotenv';
import { pool } from '../../src/db/index.ts';
import { provisionInitialAdminFromEnv } from '../../server/services/authService.ts';

dotenv.config();

async function run() {
  const result = await provisionInitialAdminFromEnv();
  console.log('Provision result:', result);
}

run()
  .catch((err) => {
    console.error('Failed to provision initial admin:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
