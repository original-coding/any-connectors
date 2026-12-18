import type { OAuthClientRecord, IOAuthClientStore, IOAuthCodeStore, IOAuthSigningKeyStore } from "../storage/oauth-as-stores.ts";
import type { RuntimeTokenService } from "../storage/runtime-token-service.ts";
import type { CimdClient } from "./cimd-client.ts";
import type { OAuthServerConfig } from "./config.ts";
import type { Context } from "hono";
export interface AuthorizeDependencies {
    config: OAuthServerConfig;
    adminToken?: string;
    clients: IOAuthClientStore;
    codes: IOAuthCodeStore;
    keys: IOAuthSigningKeyStore;
    runtimeTokens: RuntimeTokenService;
    cimd?: CimdClient;
}
export interface AuthorizeRequest {
    clientId: string;
    redirectUri: string;
    scope: string[];
    state?: string;
    codeChallenge?: string;
    resource?: string;
}
export declare class AuthorizeError extends Error {
    readonly code: string;
    readonly redirectTo?: URL;
    constructor(code: string, message: string, redirectTo?: URL);
}
/** Validates an authorization request, resolving CIMD clients on first sight. */
export declare function parseAuthorizeRequest(query: URLSearchParams, deps: Pick<AuthorizeDependencies, "config" | "clients" | "cimd">): Promise<{
    request: AuthorizeRequest;
    client: OAuthClientRecord;
}>;
/** Looks up a registered client, auto-registering CIMD clients on first sight. */
export declare function resolveClient(clientId: string, deps: Pick<AuthorizeDependencies, "config" | "clients" | "cimd">): Promise<OAuthClientRecord | undefined>;
export declare function createConsentHandle(request: AuthorizeRequest, deps: AuthorizeDependencies): Promise<string>;
export declare function readConsentHandle(handle: string, deps: AuthorizeDependencies): Promise<AuthorizeRequest>;
export declare function handleAuthorizeGet(context: Context, deps: AuthorizeDependencies): Promise<Response>;
export declare function handleAuthorizePost(context: Context, deps: AuthorizeDependencies): Promise<Response>;
