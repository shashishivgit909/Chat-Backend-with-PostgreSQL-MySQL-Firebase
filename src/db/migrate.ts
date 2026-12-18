import { loadEnv } from '../config/env';
import { createPostgresPool, runMigrations } from './postgres';

async function main(): Promise<void> {
  const env = loadEnv();
  const pool = createPostgresPool(env.DATABASE_URL);

  try {
    await runMigrations(pool);
    console.log('PostgreSQL schema migration completed successfully.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Migration failed:', error);
  process.exit(1);
});

