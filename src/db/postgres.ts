import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export interface SqlExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: ReadonlyArray<unknown>,
  ): Promise<QueryResult<T>>;
}

export interface PostgresPoolLike extends SqlExecutor {
  connect(): Promise<PoolClient>;
  end(): Promise<void>;
}

export function createPostgresPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export async function runMigrations(executor: SqlExecutor): Promise<void> {
  const schemaPath = path.resolve(__dirname, '../../sql/schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf-8');
  await executor.query(sql);
}

export async function checkPostgresHealth(executor: SqlExecutor): Promise<boolean> {
  try {
    await executor.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

