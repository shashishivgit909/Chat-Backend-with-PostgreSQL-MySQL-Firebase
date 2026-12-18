import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DataType, newDb } from 'pg-mem';
import type { PostgresPoolLike } from '../../src/db/postgres';

export async function createTestPostgresPool(): Promise<PostgresPoolLike> {
  const db = newDb({ autoCreateForeignKeyIndices: true });

  db.public.registerFunction({
    name: 'gen_random_uuid',
    returns: DataType.uuid,
    implementation: () => crypto.randomUUID(),
    impure: true,
  });

  const schemaPath = path.resolve(__dirname, '../../sql/schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf-8');
  db.public.none(schemaSql);

  const pgAdapter = db.adapters.createPg();
  return new pgAdapter.Pool() as unknown as PostgresPoolLike;
}

