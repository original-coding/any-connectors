import type { ExecutionFailureKind } from "../core/execution-error.ts";
import type { ProxyRequestInput, ProxyResponse } from "../core/types.ts";
import type { ManagedProject } from "../server/storage/saas-project-store.ts";
export interface SaasProviderConfig {
    id: string;
    service: string;
    displayName: string;
    callbackUrl: string;
    effectiveScopes: string[];
    actionIds: string[];
    proxyAvailable: boolean;
}
export interface SaasDiscovery {
    projectId: string;
    providerConfigs: SaasProviderConfig[];
}
export interface SaasAccount extends SaasAccountSelector {
    projectId: string;
    service: string;
    alias: string | null;
    status: "active" | "reauth_required" | "error" | "disconnected";
    providerAccountId: string | null;
    accountLabel: string | null;
    scopes: string[];
}
export interface SaasConnectionRequest {
    id: string;
    status: "initiated" | "connected" | "failed" | "expired";
    projectId: string;
    providerConfigId: string;
    externalUserId: string;
    service: string;
    alias: string | null;
    authorizationUrl: string;
    connectedAccountId: string | null;
    /** Set by current SaaS deployments; older ones omit it. Connect does not read it. */
    webhookId?: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    expiresAt: string;
    createdAt: number;
    updatedAt: number;
}
export declare class SaasError extends Error {
    readonly code: string;
    readonly status: 400 | 402 | 403 | 404 | 409 | 413 | 429 | 500 | 501 | 502 | 503 | 504;
    readonly retryAfter?: string;
    readonly reason?: string;
    connectionRequestId?: string;
    remoteExecutionId?: string;
    constructor(code: string, message: string, status?: SaasError["status"], retryAfter?: string, reason?: string);
}
export interface SaasAccountSelector {
    providerConfigId: string;
    externalUserId: string;
    connectedAccountId: string;
}
export interface SaasLinkInput {
    providerConfigId: string;
    externalUserId: string;
    alias: string;
    returnUri: string;
}
export interface SaasActionResult {
    executionId: string;
    actionId: string;
    output: unknown;
}
export interface SaasProxyResult {
    executionId: string;
    response: ProxyResponse;
}
/** Reject values that the project proxy protocol cannot represent before any remote request. */
export declare function parseSaasProxyRequest(input: unknown): Promise<ProxyRequestInput>;
/** The project API never supplies credentials to the local provider runtime. */
export declare class SaasClient {
    private readonly fetcher?;
    constructor(fetcher?: typeof fetch);
    discover(project: Pick<ManagedProject, "baseUrl" | "apiKey">, signal?: AbortSignal): Promise<SaasDiscovery>;
    getAccount(project: ManagedProject, selector: SaasAccountSelector, service: string, signal?: AbortSignal): Promise<SaasAccount>;
    getRequest(project: ManagedProject, id: string, signal?: AbortSignal): Promise<SaasConnectionRequest>;
    createLink(project: ManagedProject, input: SaasLinkInput, signal?: AbortSignal): Promise<SaasConnectionRequest>;
    deleteAccount(project: ManagedProject, selector: SaasAccountSelector, signal?: AbortSignal): Promise<void>;
    executeAction(project: ManagedProject, selector: SaasAccountSelector, actionId: string, input: unknown, signal?: AbortSignal): Promise<SaasActionResult>;
    executeProxy(project: ManagedProject, selector: SaasAccountSelector, service: string, request: ProxyRequestInput, signal?: AbortSignal): Promise<SaasProxyResult>;
    private request;
    private requestEnvelope;
}
export declare function normalizeSaasBaseUrl(value: string): string;
/** Translate the remote HTTP contract at the SaaS boundary. */
export declare function saasExecutionFailureKind(error: SaasError): ExecutionFailureKind;
