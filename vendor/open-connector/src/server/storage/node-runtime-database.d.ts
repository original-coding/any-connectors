import type { RuntimeLogger } from "../../core/types.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { MigrationSource } from "./migration-source.ts";
import type { RuntimeDatabase } from "./runtime-database.ts";
export interface NodeRuntimeDatabase extends Pick<RuntimeDatabase, "customMcpStore" | "connectionRequestStore" | "connectionStore" | "oauthClientConfigStore" | "oauthStateStore"> {
    close(): void | Promise<void>;
    resetRuntimeData(): void | Promise<void>;
    rotateSecretCodec(nextSecretCodec: ISecretCodec): Promise<void>;
}
interface CommonOptions {
    logger?: RuntimeLogger;
    runLimit?: number;
    secretCodec?: ISecretCodec;
    migrations?: MigrationSource;
}
interface SqliteOptions extends CommonOptions {
    backend: "sqlite";
    path: string;
}
interface PostgresOptions extends CommonOptions {
    backend: "postgresql";
    connectionString: string;
    poolMax?: number;
    connectionTimeoutMs?: number;
}
type NodeRuntimeDatabaseOptions = SqliteOptions | PostgresOptions;
interface MigratePostgresRuntimeDatabaseOptions {
    connectionString: string;
    connectionTimeoutMs: number;
    logger?: RuntimeLogger;
    migrations?: MigrationSource;
}
export declare function createNodeRuntimeDatabase(options: NodeRuntimeDatabaseOptions): Promise<NodeRuntimeDatabase>;
/** What `migrate` entry points print without OOMOL_CONNECT_DATABASE_URL: SQLite has no explicit migrate step. */
export declare const sqliteMigrationsNotice = "SQLite migrations are applied automatically when the local runtime database opens.";
/** Validate the URL, open a single-connection pool named open-connector-migrate, apply pending migrations, and close the pool. */
export declare function migratePostgresRuntimeDatabase(options: MigratePostgresRuntimeDatabaseOptions): Promise<void>;
export {};
