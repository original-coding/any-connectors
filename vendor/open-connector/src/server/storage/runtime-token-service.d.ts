import type { TokenPolicy } from "../../core/action-policy.ts";
import type { RuntimeLogger } from "../../core/types.ts";
export interface RuntimeTokenRecord {
    id: string;
    name: string;
    tokenHash: string;
    allowedActions: string[];
    blockedActions: string[];
    allowedProxies: string[];
    allowedConnections: string[];
    allowedTriggers?: string[];
    createdAt: string;
    lastUsedAt?: string;
    /** Immutable isolation scope. A token without one only sees unscoped connections, or nothing when scopes are required. */
    scope?: string;
    /** The token may start and read connections in its own scope through `/v1/connections`. Requires a scope. */
    allowConnect?: boolean;
}
export interface RuntimeTokenSummary {
    id: string;
    name: string;
    allowedActions: string[];
    blockedActions: string[];
    allowedProxies: string[];
    allowedConnections: string[];
    allowedTriggers?: string[];
    createdAt: string;
    lastUsedAt?: string;
    scope?: string;
    allowConnect?: boolean;
}
export interface RuntimeTokenCreation {
    token: string;
    record: RuntimeTokenRecord;
}
export interface IRuntimeTokenStore {
    add(record: RuntimeTokenRecord): Promise<void>;
    hasAny(): Promise<boolean>;
    list(): Promise<RuntimeTokenRecord[]>;
    findByHash(tokenHash: string): Promise<RuntimeTokenRecord | undefined>;
    findById(id: string): Promise<RuntimeTokenRecord | undefined>;
    updatePolicy(id: string, policy: TokenPolicy): Promise<RuntimeTokenRecord | undefined>;
    revoke(id: string): Promise<boolean>;
    markUsed(id: string, usedAt: string): Promise<void>;
}
export interface RuntimeGrant extends TokenPolicy {
    tokenId: string;
    /** Set for a scoped token created with `allowConnect`; see `CreateTokenOptions`. */
    allowConnect?: boolean;
}
interface CreateTokenOptions {
    /** Fixed for the life of the token; rotate the token to change it. */
    scope?: string;
    /** Lets the token start connections and read them in its own scope without the administrator token. */
    allowConnect?: boolean;
}
export declare class RuntimeTokenService {
    private readonly store;
    private readonly logger?;
    constructor(store: IRuntimeTokenStore, logger?: RuntimeLogger);
    createToken(name: string, policy?: TokenPolicy, options?: CreateTokenOptions): Promise<RuntimeTokenCreation>;
    listTokens(): Promise<RuntimeTokenSummary[]>;
    revokeToken(id: string): Promise<boolean>;
    updateTokenPolicy(id: string, policy: TokenPolicy): Promise<RuntimeTokenSummary | undefined>;
    resolveToken(token: string): Promise<RuntimeGrant | undefined>;
    verifyToken(token: string): Promise<boolean>;
    /**
     * `last_used_at` is best-effort audit metadata, so a failed write is logged
     * instead of turning an authenticated caller into a failed request.
     */
    private recordLastUsed;
}
export declare function hashRuntimeToken(token: string): string;
export declare function summarizeRuntimeToken(record: RuntimeTokenRecord): RuntimeTokenSummary;
export {};
