import type { ConnectionService } from "../connection-service.ts";
import type { StoredConnection } from "../connection-store.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { SaasOAuthService } from "../saas/saas-oauth-service.ts";
import type { ISecretCodec } from "../server/secrets/secret-codec-core.ts";
import type { ConnectionRequestStore, PendingConnectionRequest, ConnectionRequest } from "../server/storage/connection-request-store.ts";
import type { OAuthClientConfigInput, OAuthClientConfigService, OAuthClientSnapshot } from "./oauth-client-config-service.ts";
/**
 * Started OAuth authorization flow returned to the local console.
 */
export type OAuthAuthorizationStart = {
    authorizationUrl: string;
    state: string;
};
export interface OAuthAuthorizationStartInput {
    service: string;
    connectionName?: string;
    /** Stored with the pending state, so the callback can never choose or change the scope of the connection. */
    scope?: string;
    clientConfig?: OAuthClientConfigInput;
    authorizationOptionIds?: string[];
}
export interface OAuthAuthorizationCompleteInput {
    state: string;
    code: string;
    callbackParameters?: Record<string, string>;
    callbackQuery?: string;
    signal?: AbortSignal;
}
/**
 * Short-lived OAuth state stored while the browser completes authorization.
 */
export interface OAuthAuthorizationState {
    service: string;
    connectionName?: string;
    /** Isolation scope the saved connection will carry; fixed when authorization starts. */
    scope?: string;
    retirementGeneration: string;
    state: string;
    createdAt: string;
    pkceCodeVerifier?: string;
    authorizationScopes?: string[];
    issuer?: string;
    requireIssuer?: boolean;
    /**
     * `redirect_uri` the authorization request carried. The code exchange must
     * repeat it (RFC 6749 §4.1.3) even when the client config changes while the
     * browser is at the provider. Absent on states created before it was recorded.
     */
    redirectUri?: string;
    clientConfig?: OAuthClientSnapshot;
}
interface OAuthFlowServiceOptions {
    clientConfigs: OAuthClientConfigService;
    connections: ConnectionService;
    providerLoader: IProviderLoader;
    states: IOAuthStateStore;
    requests: ConnectionRequestStore;
    stateMaxAgeMs?: number;
    saasOAuth?: SaasOAuthService;
    secretCodec?: ISecretCodec;
    isCustomClientConfigAllowed?: (service: string) => boolean;
}
/**
 * Storage contract for pending OAuth authorization states.
 */
export interface IOAuthStateStore {
    /** Deletes states whose creation timestamp is earlier than the cutoff. */
    deleteCreatedBefore(cutoff: string): Promise<void>;
    set(state: OAuthAuthorizationState): Promise<void>;
    take(state: string): Promise<OAuthAuthorizationState | undefined>;
}
/**
 * Coordinates runtime OAuth authorization and token exchange.
 */
export declare class OAuthFlowService {
    private readonly clientConfigs;
    private readonly connections;
    private readonly providerLoader;
    private readonly states;
    private readonly requests;
    private readonly stateMaxAgeMs;
    private readonly saasOAuth?;
    private readonly secretCodec?;
    private readonly isCustomClientConfigAllowed;
    constructor(input: OAuthFlowServiceOptions);
    startAuthorization(input: OAuthAuthorizationStartInput): Promise<OAuthAuthorizationStart>;
    startConnectionRequest(input: OAuthConnectionRequestInput): Promise<OAuthConnectionRequestStart>;
    /** Omit `owner` for the operator view of every request. */
    getConnectionRequest(id: string, owner?: string): Promise<ConnectionRequest | undefined>;
    /** Fail every open request of one owner, including a callback already in flight, so it cannot store its connection. */
    cancelPendingRequests(owner: string): Promise<number>;
    rejectAuthorization(state: string, denied: boolean, issuer?: string): Promise<string | undefined>;
    /**
     * Ends a runtime authorization (`POST /api/oauth/authorizations`) that the
     * provider refused, so a later callback for the same state cannot complete
     * it. Returns false when no such authorization was pending (unknown, or
     * already completed or refused by another callback).
     */
    discardAuthorization(state: string, issuer?: string): Promise<boolean>;
    private prepareAuthorization;
    completeAuthorization(input: OAuthAuthorizationCompleteInput): Promise<{
        service: string;
        connected: true;
        returnUri?: string;
    }>;
    private resolveCustomClientConfig;
}
/**
 * Error with a stable code suitable for HTTP responses.
 */
export declare class OAuthFlowError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export interface OAuthConnectionRequestInput {
    connectionName?: string;
    service: string;
    owner: string;
    /** Isolation scope for the new connection. A reconnect keeps the scope of its target. */
    scope?: string;
    signal?: AbortSignal;
    target?: StoredConnection;
    returnUri?: string;
    authorizationOptionIds?: string[];
    extra?: Record<string, unknown>;
    secretExtra?: Record<string, string>;
}
export interface OAuthConnectionRequestStart {
    authorizationUrl: string;
    stateHandle: string;
    connectionRequestId: string;
    status: "initiated";
    expiresAt: string;
}
export declare function validateReturnUri(value?: string): void;
export declare class OAuthCallbackError extends OAuthFlowError {
    readonly returnUri?: string;
    constructor(code: string, message: string, returnUri: string | undefined, cause: unknown);
}
export declare function callbackReturnUri(pending: Pick<PendingConnectionRequest, "returnUri" | "service">, status: "success" | "error", code?: string, message?: string): string | undefined;
export {};
