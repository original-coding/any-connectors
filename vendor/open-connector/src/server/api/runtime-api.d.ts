import type { CatalogLocale } from "../../catalog-localization/localization.ts";
import type { RuntimeActionDefinition, RuntimeProviderDefinition } from "../../catalog-store.ts";
import type { ConnectionError } from "../../connection-error.ts";
import type { ConnectionSummary, ManagedConnectionSummary } from "../../connection-service.ts";
import type { ExecutionFailureKind } from "../../core/execution-error.ts";
import type { ProviderAuthSetup } from "../../core/provider-setup.ts";
import type { ExecutionResult, ProviderScenario } from "../../core/types.ts";
import type { OAuthClientConfigSummary } from "../../oauth/oauth-client-config-service.ts";
import type { TriggerPermission } from "../../triggers/metadata.ts";
import type { ProxyRunFailure } from "../proxy/proxy-runner.ts";
import type { Context } from "hono";
export type RuntimeStatus = 400 | 401 | 402 | 403 | 404 | 409 | 413 | 429 | 500 | 501 | 502 | 503 | 504;
export type RuntimeResponseMeta = Record<string, unknown>;
export interface RuntimeSuccessEnvelope<TData> {
    success: true;
    message: "OK";
    data: TData;
    meta: RuntimeResponseMeta;
}
export interface RuntimeFailureEnvelope<TData = unknown> {
    success: false;
    message: string;
    data: TData;
    errorCode: string;
    meta: RuntimeResponseMeta;
}
export interface RuntimeProviderMetadata {
    service: string;
    displayName: string;
    iconUrl: string | null;
    homepageUrl: string | null;
    categories: RuntimeProviderCategory[];
    scenario: ProviderScenario;
    authTypes: string[];
}
export interface RuntimeProviderCategory {
    id: string;
    displayName: string;
}
export interface RuntimeActionService {
    service: string;
}
export interface RuntimeActionFollowUp {
    actionId: string;
}
export interface RuntimeActionMetadata {
    id: string;
    service: string;
    name: string;
    description: string;
    operationType: RuntimeActionDefinition["operationType"];
    requiredScopes: string[];
    providerPermissions: string[];
    inputSchema: RuntimeActionDefinition["inputSchema"];
    outputSchema: RuntimeActionDefinition["outputSchema"];
    followUpActions: RuntimeActionFollowUp[];
    asyncLifecycle: RuntimeActionDefinition["asyncLifecycle"] | null;
    execution: RuntimeActionDefinition["execution"];
}
export interface RuntimeConnectedApp {
    id: string;
    providerAccountId: string;
    service: string;
    status: "active" | "disconnected";
    alias: string;
    authType: string;
    displayName: string;
    accountLabel: string;
    isDefault: boolean;
    scopes: string[];
    marketplace?: ConnectionSummary["marketplace"];
    notion?: ConnectionSummary["notion"];
    /** Isolation scope of the connection; absent when unscoped. */
    scope?: string;
}
export interface RuntimeFailureInput {
    status: RuntimeStatus;
    errorCode: string;
    message: string;
    data?: unknown;
    meta?: RuntimeResponseMeta;
}
export interface RuntimeActionResultInput {
    actionId: string;
    executionId: string;
    remoteExecutionId?: string;
    failureKind?: ExecutionFailureKind;
    retryAfter?: string;
    auditPersisted: boolean;
    result: ExecutionResult;
}
/** HTTP status and JSON envelope persisted for idempotent action replay. */
export type RuntimeActionHttpResult = {
    status: 200;
    body: RuntimeSuccessEnvelope<unknown>;
} | {
    status: RuntimeStatus;
    body: RuntimeFailureEnvelope;
};
export declare function serializeRuntimeProvider(provider: RuntimeProviderDefinition & {
    categoryDisplayNames?: Record<string, string>;
}): RuntimeProviderMetadata;
export declare function serializeRuntimeActionService(service: string): RuntimeActionService;
export declare function serializeRuntimeAction(action: RuntimeActionDefinition): RuntimeActionMetadata;
export declare function serializeRuntimeConnectedApp(connection: ConnectionSummary): RuntimeConnectedApp;
export declare function writeRuntimeSuccess<TData>(context: Context, data: TData, meta?: RuntimeResponseMeta): Response;
export declare function writeRuntimeFailure(context: Context, input: RuntimeFailureInput): Response;
/** Public 404 used when an action id is missing from the catalog. */
export declare function unknownActionFailure(actionId: string): RuntimeFailureInput;
export declare function unknownServiceFailure(service: string): RuntimeFailureInput;
/** Build a runtime failure response without writing it to the HTTP context. */
export declare function serializeRuntimeFailure(input: RuntimeFailureInput): RuntimeActionHttpResult;
/** Build the persistable HTTP response for a completed action execution. */
export declare function serializeRuntimeActionResult(input: RuntimeActionResultInput): RuntimeActionHttpResult;
/** Validate an action response decoded from persistent storage. */
export declare function parseRuntimeActionHttpResult(value: unknown): RuntimeActionHttpResult;
/**
 * Write a newly serialized or replayed action response; runtime failures,
 * including proxy failures, go through here as well. A 429 whose provider
 * details carry `retryAfterSeconds` also answers with the `Retry-After`
 * header, so HTTP callers pace on the provider's own hint; the body keeps it,
 * which is what an idempotent replay re-emits the header from.
 */
export declare function writeRuntimeActionHttpResult(context: Context, result: RuntimeActionHttpResult): Response;
export declare function mapConnectionErrorStatus(error: ConnectionError): RuntimeStatus;
/** Management view adds stored account metadata without exposing credentials. */
export declare function serializeManagedConnection(connection: ManagedConnectionSummary): Omit<RuntimeConnectedApp, "status"> & {
    status: ManagedConnectionSummary["status"];
    providerAccountId: string;
    comment: string | null;
};
export declare function connectionManagementFailure(error: {
    code: string;
    message: string;
}): RuntimeFailureInput;
/** Setup requirements and installation state, without provider protocol details or saved credentials. */
export interface RuntimeProviderSetup {
    service: string;
    auth: ProviderAuthSetup[];
    oauthClient?: RuntimeOAuthClientSetup;
}
interface RuntimeOAuthClientSetup {
    configured: boolean;
    customClientAvailable: boolean;
    /** Redirect URI to register with the provider: the configured override, else the runtime callback. */
    expectedRedirectUri: string;
    missingFields: string[];
}
export declare function serializeRuntimeProviderSetup(provider: RuntimeProviderDefinition, oauth?: Pick<OAuthClientConfigSummary, "configured" | "customClientAvailable" | "expectedRedirectUri" | "missingFields">, locale?: CatalogLocale): RuntimeProviderSetup;
export declare function serializeRuntimeTriggerPermissions(provider: RuntimeProviderDefinition): (TriggerPermission & {
    requiredScopes: readonly string[];
})[];
export declare function executionFailureStatus(kind: ExecutionFailureKind): RuntimeStatus;
export declare function serializeProxyFailure(failure: ProxyRunFailure): RuntimeFailureInput;
export {};
