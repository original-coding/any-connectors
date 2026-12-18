/** Type contracts for the unmounted runtime-token store rows retained by the SQLite runtime store. */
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
    /** Set for a scoped token created with `allowConnect`. */
    allowConnect?: boolean;
}
export {};
