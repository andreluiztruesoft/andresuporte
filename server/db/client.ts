import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let pooledSqlInstance: NeonQueryFunction<false, false> | null = null;
let unpooledSqlInstance: NeonQueryFunction<false, false> | null = null;

export class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

/**
 * Returns a Neon client using the pooled DATABASE_URL for normal application queries.
 */
export function getPooledSql(): NeonQueryFunction<false, false> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseConfigurationError(
      "DATABASE_URL não configurada no ambiente do servidor."
    );
  }
  if (!pooledSqlInstance) {
    pooledSqlInstance = neon(connectionString);
  }
  return pooledSqlInstance;
}

/**
 * Returns a Neon client using DATABASE_URL_UNPOOLED for direct connections (migrations).
 * Falls back to DATABASE_URL only if DATABASE_URL_UNPOOLED is not set.
 */
export function getUnpooledSql(): NeonQueryFunction<false, false> {
  const connectionString =
    process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseConfigurationError(
      "DATABASE_URL_UNPOOLED (ou DATABASE_URL) não configurada no ambiente do servidor."
    );
  }
  if (!unpooledSqlInstance) {
    unpooledSqlInstance = neon(connectionString);
  }
  return unpooledSqlInstance;
}
