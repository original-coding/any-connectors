import type { RuntimeLogger } from "../../../core/types.ts";
import type { IOAuthClientConfigStore, OAuthClientConfig } from "../../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../../secrets/secret-codec-core.ts";
import type { MigrationSource } from "../migration-source.ts";
import { DatabaseSync } from "node:sqlite";
import { ConnectionRequestStore } from "../connection-request-store.ts";
import { SqlConnectionStore } from "../connection-store.ts";
import { CustomMcpStore } from "../custom-mcp-store.ts";
import { SqlOAuthStateStore } from "../oauth-state-store.ts";
interface SqliteRuntimeDatabaseOptions {
    logger?: RuntimeLogger;
    secretCodec?: ISecretCodec;
    migrations?: MigrationSource;
}
/**
 * Shared SQLite connection for local runtime state.
 */
export declare class SqliteRuntimeDatabase {
    readonly customMcpStore: CustomMcpStore;
    readonly connectionRequestStore: ConnectionRequestStore;
    readonly connectionStore: SqlConnectionStore;
    readonly oauthClientConfigStore: SqliteOAuthClientConfigStore;
    readonly oauthStateStore: SqlOAuthStateStore;
    private readonly database;
    private readonly secretCodec;
    constructor(filename: string, options?: SqliteRuntimeDatabaseOptions);
    close(): void;
    private initialize;
}
export declare class SqliteOAuthClientConfigStore implements IOAuthClientConfigStore {
    private readonly database;
    private readonly secretCodec;
    constructor(database: DatabaseSync, secretCodec: ISecretCodec);
    get(service: string): Promise<OAuthClientConfig | undefined>;
    set(config: OAuthClientConfig): Promise<void>;
    delete(service: string): Promise<void>;
    list(excludedServices?: ReadonlySet<string>): Promise<OAuthClientConfig[]>;
}
export {};
