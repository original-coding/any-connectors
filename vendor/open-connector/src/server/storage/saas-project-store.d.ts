import type { StoredSaasConnection } from "../../connection-store.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RequestStatement, RequestTransaction } from "./connection-request-store.ts";
import type { RuntimeRow } from "./runtime-sql.ts";
export interface ManagedProject {
    id: string;
    projectId: string;
    baseUrl: string;
    apiKey: string;
}
interface OAuthSourceRecord {
    service: string;
    managedProjectId: string;
    projectId: string;
    providerConfigId: string;
}
export interface SaasCleanup {
    id: string;
    managedProjectId: string;
    providerConfigId: string;
    externalUserId: string;
    remoteRequestId: string | null;
    connectedAccountId: string | null;
    leaseId: string;
    attempts: number;
    service: string | null;
    requestExpiresAt: string | null;
}
export interface InstanceSnapshot {
    instanceId: string;
    connections: number;
    requests: number;
    sources: number;
    projects: number;
    cleanup: number;
}
export interface ResetInstanceInput {
    expectedInstanceId: string;
    newInstanceId: string;
}
/** Queue references before removing their owning rows in the same transaction. */
export declare function queueSaasConnections(where: string, values: RequestStatement["values"]): RequestStatement;
export declare function queueSaasRequests(where: string, values: RequestStatement["values"]): RequestStatement;
/** Persistent project identity, default sources and ordinary account deletion work. */
export declare class SaasProjectStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    getInstanceId(): Promise<string>;
    getProject(): Promise<ManagedProject | undefined>;
    saveProject(project: ManagedProject): Promise<boolean>;
    deleteProject(id: string): Promise<boolean>;
    listSources(): Promise<OAuthSourceRecord[]>;
    getSource(service: string): Promise<{
        managedProjectId: string;
        providerConfigId: string;
    } | undefined>;
    setSource(service: string, source: {
        managedProjectId: string;
        providerConfigId: string;
    } | undefined): Promise<boolean>;
    getCleanupStats(): Promise<{
        pending: number;
        manual: number;
        paused: boolean;
    }>;
    claimCleanup(now: number, leaseMs?: number): Promise<SaasCleanup | undefined>;
    saveCleanupAccount(task: SaasCleanup, accountId: string): Promise<boolean>;
    pauseCleanup(task: SaasCleanup, rejectedKey: string): Promise<void>;
    inspectInstance(): Promise<InstanceSnapshot>;
    /** Offline clone maintenance: every delete is guarded by the old identity in the same atomic batch. */
    resetInstance(input: ResetInstanceInput): Promise<"reset" | "already_reset" | "conflict">;
    finishCleanup(task: SaasCleanup): Promise<boolean>;
    retryCleanup(task: SaasCleanup, nextAttemptAt: number, errorCode: string, manual?: boolean): Promise<boolean>;
}
export declare function readSaasConnection(row: RuntimeRow, codec: ISecretCodec): Promise<StoredSaasConnection>;
export {};
