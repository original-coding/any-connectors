import type { TokenPolicy } from "../../../core/action-policy.ts";
import type { RuntimeLogger } from "../../../core/types.ts";
import type { IMarketplaceStore, ProviderPreference, StoredMarketplaceConfig } from "../../../marketplace/marketplace-service.ts";
import type { IOAuthClientConfigStore, OAuthClientConfig } from "../../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../../secrets/secret-codec-core.ts";
import type { CompleteIdempotencyInput, IdempotencyClaimInput, IdempotencyClaimResult, IIdempotencyStore } from "../idempotency-store.ts";
import type { MigrationSource } from "../migration-source.ts";
import type { IOAuthClientStore, IOAuthCodeStore, IOAuthSigningKeyStore, IOAuthTokenStore, OAuthAccessTokenRecord, OAuthAuthorizationCodeRecord, OAuthClientRecord, OAuthSigningKeyRecord } from "../oauth-as-stores.ts";
import type { RuntimeDatabase } from "../runtime-database.ts";
import type { IRuntimePolicyStore, RuntimePolicyRecord } from "../runtime-policy-store.ts";
import type { IRunLogStore, RunLog, RunLogListInput, RunLogPage, RunLogWriteResult } from "../runtime-store.ts";
import type { IRuntimeTokenStore, RuntimeTokenRecord } from "../runtime-token-service.ts";
import { DatabaseSync } from "node:sqlite";
import { ConnectionRequestStore } from "../connection-request-store.ts";
import { SqlConnectionStore } from "../connection-store.ts";
import { CustomMcpStore } from "../custom-mcp-store.ts";
import { SqlOAuthStateStore } from "../oauth-state-store.ts";
import { SaasProjectStore } from "../saas-project-store.ts";
import { SqlTriggerStore } from "../trigger-store.ts";
interface SqliteRuntimeDatabaseOptions {
    logger?: RuntimeLogger;
    runLimit?: number;
    secretCodec?: ISecretCodec;
    migrations?: MigrationSource;
}
/**
 * Shared SQLite connection for local runtime state.
 */
export declare class SqliteRuntimeDatabase implements RuntimeDatabase {
    readonly customMcpStore: CustomMcpStore;
    readonly saasProjectStore: SaasProjectStore;
    readonly connectionRequestStore: ConnectionRequestStore;
    readonly connectionStore: SqlConnectionStore;
    readonly triggerStore: SqlTriggerStore;
    readonly oauthClientConfigStore: SqliteOAuthClientConfigStore;
    readonly oauthStateStore: SqlOAuthStateStore;
    readonly runtimeTokenStore: SqliteRuntimeTokenStore;
    readonly runtimePolicyStore: SqliteRuntimePolicyStore;
    readonly runLogStore: SqliteRunLogStore;
    readonly idempotencyStore: SqliteIdempotencyStore;
    readonly marketplaceStore: SqliteMarketplaceStore;
    readonly oauthClientStore: SqliteOAuthClientStore;
    readonly oauthCodeStore: SqliteOAuthCodeStore;
    readonly oauthTokenStore: SqliteOAuthTokenStore;
    readonly oauthSigningKeyStore: SqliteOAuthSigningKeyStore;
    private readonly database;
    private readonly secretCodec;
    constructor(filename: string, options?: SqliteRuntimeDatabaseOptions);
    close(): void;
    rotateSecretCodec(nextSecretCodec: ISecretCodec): Promise<void>;
    resetRuntimeData(): void;
    private initialize;
}
export declare class SqliteMarketplaceStore implements IMarketplaceStore {
    private readonly database;
    constructor(database: DatabaseSync);
    getConfig(): Promise<StoredMarketplaceConfig | undefined>;
    setConfig(config: StoredMarketplaceConfig): Promise<void>;
    deleteConfig(): Promise<void>;
    listProviderPreferences(): Promise<ProviderPreference[]>;
    setProviderPreference(preference: ProviderPreference): Promise<void>;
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
export declare class SqliteRuntimeTokenStore implements IRuntimeTokenStore {
    private readonly database;
    private hasAnyStatement?;
    private findByHashStatement?;
    private markUsedStatement?;
    constructor(database: DatabaseSync);
    add(record: RuntimeTokenRecord): Promise<void>;
    list(): Promise<RuntimeTokenRecord[]>;
    hasAny(): Promise<boolean>;
    findByHash(tokenHash: string): Promise<RuntimeTokenRecord | undefined>;
    findById(id: string): Promise<RuntimeTokenRecord | undefined>;
    updatePolicy(id: string, policy: TokenPolicy): Promise<RuntimeTokenRecord | undefined>;
    revoke(id: string): Promise<boolean>;
    markUsed(id: string, usedAt: string): Promise<void>;
}
export declare class SqliteOAuthClientStore implements IOAuthClientStore {
    private readonly database;
    constructor(database: DatabaseSync);
    add(record: OAuthClientRecord): Promise<void>;
    get(clientId: string): Promise<OAuthClientRecord | undefined>;
    list(): Promise<OAuthClientRecord[]>;
    update(record: OAuthClientRecord): Promise<void>;
    delete(clientId: string): Promise<boolean>;
}
export declare class SqliteOAuthCodeStore implements IOAuthCodeStore {
    private readonly database;
    constructor(database: DatabaseSync);
    add(record: OAuthAuthorizationCodeRecord): Promise<void>;
    consume(codeHash: string): Promise<OAuthAuthorizationCodeRecord | undefined>;
    listByClient(clientId: string): Promise<OAuthAuthorizationCodeRecord[]>;
    deleteByClient(clientId: string): Promise<void>;
    deleteExpired(nowMs: number): Promise<void>;
}
export declare class SqliteOAuthTokenStore implements IOAuthTokenStore {
    private readonly database;
    constructor(database: DatabaseSync);
    add(record: OAuthAccessTokenRecord): Promise<void>;
    private insert;
    findByAccessTokenHash(tokenHash: string): Promise<OAuthAccessTokenRecord | undefined>;
    findByRefreshTokenHash(tokenHash: string): Promise<OAuthAccessTokenRecord | undefined>;
    rotateRefreshToken(oldRefreshTokenHash: string, successor: OAuthAccessTokenRecord): Promise<OAuthAccessTokenRecord | undefined>;
    listByClient(clientId: string): Promise<OAuthAccessTokenRecord[]>;
    revokeByGrant(clientId: string, runtimeTokenId: string): Promise<number>;
    deleteExpired(nowMs: number): Promise<void>;
}
export declare class SqliteOAuthSigningKeyStore implements IOAuthSigningKeyStore {
    private readonly database;
    constructor(database: DatabaseSync);
    add(record: OAuthSigningKeyRecord): Promise<void>;
    active(): Promise<OAuthSigningKeyRecord>;
    all(): Promise<OAuthSigningKeyRecord[]>;
    retire(kid: string): Promise<void>;
    private readActive;
}
export declare class SqliteRuntimePolicyStore implements IRuntimePolicyStore {
    private readonly database;
    constructor(database: DatabaseSync);
    get(): Promise<RuntimePolicyRecord | undefined>;
    set(record: RuntimePolicyRecord): Promise<void>;
}
export declare class SqliteIdempotencyStore implements IIdempotencyStore {
    private readonly database;
    private readonly secretCodec;
    constructor(database: DatabaseSync, secretCodec: ISecretCodec);
    claim(input: IdempotencyClaimInput): Promise<IdempotencyClaimResult>;
    complete(input: CompleteIdempotencyInput): Promise<boolean>;
}
export declare class SqliteRunLogStore implements IRunLogStore {
    private readonly database;
    private readonly limit;
    constructor(database: DatabaseSync, limit: number);
    add(run: RunLog): Promise<RunLogWriteResult>;
    get(id: string): Promise<RunLog | undefined>;
    list(input?: RunLogListInput): Promise<RunLogPage>;
    deleteByScope(scope: string): Promise<number>;
}
export {};
