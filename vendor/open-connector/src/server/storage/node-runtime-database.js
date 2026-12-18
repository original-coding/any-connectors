import { SqliteRuntimeDatabase } from "./sqlite/runtime-store.js";
export async function createNodeRuntimeDatabase(options) {
    if (options.backend !== "sqlite") {
        throw new Error("Unsupported database backend. The minimal runtime uses the local SQLite database only.");
    }
    return new SqliteRuntimeDatabase(options.path, options);
}
/** What `migrate` entry points print without OOMOL_CONNECT_DATABASE_URL: SQLite has no explicit migrate step. */
export const sqliteMigrationsNotice = "SQLite migrations are applied automatically when the local runtime database opens.";
