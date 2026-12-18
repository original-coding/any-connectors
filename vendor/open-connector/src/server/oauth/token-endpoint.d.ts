import type { OAuthClientRecord, IOAuthClientStore, IOAuthCodeStore, IOAuthTokenStore, IOAuthSigningKeyStore } from "../storage/oauth-as-stores.ts";
import type { RuntimeGrant, RuntimeTokenService, IRuntimeTokenStore } from "../storage/runtime-token-service.ts";
import type { OAuthServerConfig } from "./config.ts";
/**
 * The token endpoint (RFC 6749 section 3.2): `authorization_code` and
 * `refresh_token` grants. Access tokens are ES256 JWTs whose `aud` carries the
 * RFC 8707 `resource` (defaulting to this server's MCP resource URI); refresh
 * tokens are opaque and stored hashed. Every issued token is anchored to a
 * backing runtime token (`runtimeTokenId`) so revocation, policy, and audit
 * stay in the single existing enforcement engine.
 */
export interface TokenDependencies {
    config: OAuthServerConfig;
    clients: IOAuthClientStore;
    codes: IOAuthCodeStore;
    tokens: IOAuthTokenStore;
    keys: IOAuthSigningKeyStore;
    runtimeTokens: RuntimeTokenService;
    runtimeTokenStore: IRuntimeTokenStore;
}
export interface IssuedTokenResponse {
    access_token: string;
    token_type: "Bearer";
    expires_in: number;
    refresh_token?: string;
    scope: string;
}
export declare class TokenError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, message: string, status?: number);
}
export declare function handleTokenPost(form: URLSearchParams, deps: TokenDependencies, authorization?: string): Promise<IssuedTokenResponse>;
export declare function handleRevokePost(form: URLSearchParams, deps: TokenDependencies, authorization?: string): Promise<void>;
/** Client authentication per the registered token_endpoint_auth_method. */
export declare function authenticateClient(form: URLSearchParams, deps: TokenDependencies, authorization?: string): Promise<OAuthClientRecord>;
/**
 * Bridge used by the auth middleware: resolve an OAuth access token to the
 * RuntimeGrant of its backing runtime token. Signature and expiry are checked
 * cryptographically; revocation is the database lookup that must never be
 * skipped. Returns undefined for anything that is not a live, revoked-clean
 * access token anchored to an existing runtime token.
 */
export declare function resolveOAuthAccessToken(token: string, deps: Pick<TokenDependencies, "config" | "tokens" | "keys" | "clients"> & {
    runtimeTokenStore: IRuntimeTokenStore;
}): Promise<RuntimeGrant | undefined>;
