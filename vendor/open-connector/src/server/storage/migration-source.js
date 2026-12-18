import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
/**
 * Directory layout: <directory>/*.sql = sqlite, <directory>/postgresql/*.sql = postgresql.
 * Construction performs no filesystem access; errors (ENOENT etc.) surface from readMigrations().
 * Accepts a directory path string only (no URL): a file: URL base without a trailing slash silently resolves against the
 * parent directory; not accepting URLs removes the trap by construction.
 */
export function createDirectoryMigrationSource(directory) {
    return {
        readMigrations(dialect) {
            const dir = dialect === "sqlite" ? directory : join(directory, "postgresql");
            return readdirSync(dir, { withFileTypes: true })
                .filter((entry) => entry.isFile() && /^\d+_.*\.sql$/.test(entry.name))
                .map((entry) => entry.name)
                .sort()
                .map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8") }));
        },
    };
}
/** The repository's migrations/ directory resolved relative to this module. Used by every Node (non-binary) entry point. */
export const defaultMigrationSource = createDirectoryMigrationSource(fileURLToPath(new URL("../../../migrations/", import.meta.url)));
