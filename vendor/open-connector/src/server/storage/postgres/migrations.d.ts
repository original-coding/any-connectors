import type { RuntimeLogger } from "../../../core/types.ts";
import type { MigrationSource } from "../migration-source.ts";
import type { Pool } from "pg";
interface PostgresMigrationOptions {
    pool: Pool;
    logger?: RuntimeLogger;
    migrations?: MigrationSource;
}
export declare function migratePostgresDatabase(options: PostgresMigrationOptions): Promise<void>;
export declare function assertPostgresSchemaReady(pool: Pool, migrations?: MigrationSource): Promise<void>;
export {};
