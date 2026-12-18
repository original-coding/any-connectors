import { migratePostgresDatabase } from "./postgres/migrations.js";
import { SqliteRuntimeDatabase } from "./sqlite/runtime-store.js";
export async function createNodeRuntimeDatabase(options) {
    if (options.backend === "sqlite") {
        return new SqliteRuntimeDatabase(options.path, options);
    }
    const connectionString = options.connectionString.trim();
    assertPostgresDatabaseUrl(connectionString);
    // pg is loaded only when OOMOL_CONNECT_DATABASE_URL selects PostgreSQL; the SQLite default never pays for it.
    const { PostgresRuntimeDatabase } = await import("./postgres/runtime-store.js");
    return await PostgresRuntimeDatabase.open(connectionString, options);
}
/** What `migrate` entry points print without OOMOL_CONNECT_DATABASE_URL: SQLite has no explicit migrate step. */
export const sqliteMigrationsNotice = "SQLite migrations are applied automatically when the local runtime database opens.";
/** Validate the URL, open a single-connection pool named open-connector-migrate, apply pending migrations, and close the pool. */
export async function migratePostgresRuntimeDatabase(options) {
    assertPostgresDatabaseUrl(options.connectionString);
    const { Pool } = await import("pg");
    const pool = new Pool({
        application_name: "open-connector-migrate",
        connectionString: options.connectionString,
        connectionTimeoutMillis: options.connectionTimeoutMs,
        max: 1,
    });
    try {
        await migratePostgresDatabase({ pool, logger: options.logger, migrations: options.migrations });
    }
    finally {
        await pool.end();
    }
}
function assertPostgresDatabaseUrl(value) {
    let protocol;
    try {
        protocol = new URL(value).protocol;
    }
    catch {
        throw new Error("OOMOL_CONNECT_DATABASE_URL must be a valid PostgreSQL connection URL.");
    }
    if (protocol !== "postgres:" && protocol !== "postgresql:") {
        throw new Error("OOMOL_CONNECT_DATABASE_URL must use the postgres: or postgresql: scheme.");
    }
}
