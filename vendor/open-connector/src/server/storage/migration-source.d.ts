/**
 * Where runtime migrations come from. Validation and execution must read the same source so that
 * a migration cannot be required by one and invisible to the other.
 */
export interface MigrationSource {
    /** Migrations for one dialect, sorted by file name. Synchronous because SqliteRuntimeDatabase migrates inside its constructor. */
    readMigrations(dialect: "sqlite" | "postgresql"): {
        name: string;
        sql: string;
    }[];
}
/**
 * Directory layout: <directory>/*.sql = sqlite, <directory>/postgresql/*.sql = postgresql.
 * Construction performs no filesystem access; errors (ENOENT etc.) surface from readMigrations().
 * Accepts a directory path string only (no URL): a file: URL base without a trailing slash silently resolves against the
 * parent directory; not accepting URLs removes the trap by construction.
 */
export declare function createDirectoryMigrationSource(directory: string): MigrationSource;
/** The repository's migrations/ directory resolved relative to this module. Used by every Node (non-binary) entry point. */
export declare const defaultMigrationSource: MigrationSource;
