import type { StoredConnection, StoredSaasConnection } from "../../connection-store.ts";
import type { ResolvedCredential } from "../../core/types.ts";
import type { OAuthAuthorizationState } from "../../oauth/oauth-flow-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RuntimeRow } from "./runtime-sql.ts";
export interface ConnectionRequest {
    connectionRequestId: string;
    service: string;
    status: "initiated" | "connected" | "failed" | "expired";
    appId: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    expiresAt: string;
    createdAt: number;
    updatedAt: number;
}
export interface PendingConnectionRequest extends OAuthAuthorizationState {
    connectionName: string;
    connectionRequestId: string;
    owner: string;
    expiresAt: string;
    returnUri?: string;
    target?: Pick<StoredConnection, "id" | "revision">;
}
export interface RequestStatement {
    sql: string;
    values: (string | number | null)[];
}
export interface PendingSaasRequest {
    connectionRequestId: string;
    connectionId: string;
    owner: string;
    service: string;
    connectionName: string;
    managedProjectId: string;
    providerConfigId: string;
    externalUserId: string;
    createdAt: string;
    expiresAt: string;
    returnUri?: string;
    target?: Pick<StoredConnection, "id" | "revision">;
    comment?: string | null;
}
export interface SaasRequestLease {
    pending: PendingSaasRequest;
    leaseId: string;
    phase: "creating" | "pending" | "candidate";
    remoteRequestId: string | null;
    candidate?: SaasCandidate;
    pollAttempts: number;
}
export interface SaasCandidate {
    connectedAccountId: string;
    profile: StoredSaasConnection["profile"];
    status: StoredSaasConnection["status"];
    comment: string | null;
}
/** Executes all statements atomically; each result contains its RETURNING/SELECT rows. */
export type RequestTransaction = (statements: RequestStatement[]) => Promise<RuntimeRow[][]>;
/** Shared SQL lifecycle for SQLite, PostgreSQL and D1. Secrets use the runtime's codec. */
/** The owner of connection requests started for a scope, by its tenant token or by the admin. */
export declare function scopeOwner(scope: string): string;
export declare class ConnectionRequestStore {
    private readonly transaction;
    private readonly secretCodec;
    constructor(transaction: RequestTransaction, secretCodec: ISecretCodec);
    create(pending: PendingConnectionRequest): Promise<void>;
    get(id: string, owner?: string): Promise<ConnectionRequest | undefined>;
    claim(state: string): Promise<PendingConnectionRequest | undefined>;
    cancelPending(owner: string): Promise<number>;
    fail(id: string, errorCode: string, errorMessage: string): Promise<void>;
    complete(pending: PendingConnectionRequest, credential: ResolvedCredential, signal?: AbortSignal): Promise<string | undefined>;
    private retireRequests;
    createSaas(pending: PendingSaasRequest): Promise<SaasRequestLease>;
    claimSaas(id: string, owner: string, now?: number): Promise<SaasRequestLease | undefined>;
    saveSaasRequest(lease: SaasRequestLease, remoteRequestId: string, expiresAt?: string): Promise<boolean>;
    saveSaasCandidate(lease: SaasRequestLease, candidate: SaasCandidate): Promise<boolean>;
    releaseSaas(lease: SaasRequestLease, nextPollAt: number, failed?: boolean): Promise<boolean>;
    failSaas(lease: SaasRequestLease, code: string, message: string): Promise<boolean>;
    getSaasReturnUri(id: string, owner: string): Promise<string | undefined>;
    cancelSaas(id: string, owner: string): Promise<void>;
    expireSaas(now?: number): Promise<void>;
    completeSaas(lease: SaasRequestLease): Promise<"connected" | "conflict" | "lease_lost">;
}
