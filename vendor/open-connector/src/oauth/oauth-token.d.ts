import type { OAuth2AuthDefinition } from "../core/types.ts";
import type { OAuthClientConfig } from "./oauth-client-config-service.ts";
/** Normalized provider token data returned to the shared OAuth lifecycle. */
export interface OAuthTokenResult {
    accessToken: string;
    refreshToken?: string;
    tokenType: string;
    expiresAt?: string;
    /** Provider-owned secret state that must follow token rotation. */
    providerSecret?: Record<string, unknown>;
    metadata: Record<string, unknown>;
}
export interface OAuthCodeExchangeInput {
    code: string;
    /** Verifier belonging to the claimed authorization state. */
    codeVerifier?: string;
    /** State already claimed by the shared OAuth lifecycle. */
    state?: string;
    /** Original query string, preserving duplicate parameters for signature verification. */
    callbackQuery?: string;
    /** Provider callback parameters other than code and state. */
    callbackParameters?: Record<string, string>;
    clientConfig: OAuthClientConfig;
    redirectUri: string;
    tokenUrl: string;
    fetcher: typeof fetch;
    signal?: AbortSignal;
    createError: OAuthTokenErrorFactory;
}
export interface OAuthAccessTokenRefreshInput {
    refreshToken: string;
    clientConfig: OAuthClientConfig;
    /** Metadata stored with the existing connection. */
    metadata: Record<string, unknown>;
    /** Provider-owned secret state stored with the existing connection. */
    providerSecret?: Record<string, unknown>;
    fetcher: typeof fetch;
    createError: OAuthTokenErrorFactory;
}
export interface OAuthTokenRevokeInput {
    accessToken: string;
    refreshToken?: string;
    providerMetadata?: Record<string, unknown>;
    clientConfig: OAuthClientConfig;
    fetcher: typeof fetch;
    createError: OAuthTokenErrorFactory;
}
/** Provider-local overrides for token protocols that do not follow the standard OAuth request shape. */
export interface ProviderOAuthRuntime {
    buildAuthorizationUrl?(input: {
        authorizationUrl: URL;
        clientConfig: OAuthClientConfig;
        now: Date;
    }): string | Promise<string>;
    exchangeCode?(input: OAuthCodeExchangeInput): Promise<OAuthTokenResult>;
    refreshAccessToken?(input: OAuthAccessTokenRefreshInput): Promise<OAuthTokenResult>;
    /** Revoke the supplied credential; the provider determines the upstream scope of revocation. */
    revokeAccessToken?(input: OAuthTokenRevokeInput): Promise<void>;
}
interface OAuthTokenRequestOptions {
    clientId: string;
    clientSecret: string;
    responseEnvelope?: OAuth2AuthDefinition["tokenResponseEnvelope"];
    tokenRequestFields?: OAuth2AuthDefinition["tokenRequestFields"];
    tokenEndpointAuthMethod: "client_secret_basic" | "client_secret_post" | "none";
    tokenRequestFormat?: "form" | "json";
    tokenUrl: string;
    signal?: AbortSignal;
}
interface AuthorizationCodeTokenRequest extends OAuthTokenRequestOptions {
    code: string;
    state?: string;
    redirectUri: string;
    extraFields?: Record<string, string>;
    createError: OAuthTokenErrorFactory;
}
interface RefreshTokenRequest extends OAuthTokenRequestOptions {
    refreshToken: string;
    extraFields?: Record<string, string>;
    createError: OAuthTokenErrorFactory;
}
export interface OAuthTokenFailure {
    status: number;
    errorCode?: string;
}
export type OAuthTokenErrorFactory = (message: string, failure?: OAuthTokenFailure) => Error;
interface TokenRevocationOptions {
    revocationUrl: string | URL;
    signal?: AbortSignal;
    fetcher?: typeof fetch;
    createError: OAuthTokenErrorFactory;
    /** Interpret a provider-specific success or already-revoked response. */
    isRevoked?: (response: Response) => boolean | Promise<boolean>;
}
interface StandardTokenRevocationRequest extends TokenRevocationOptions {
    token: string;
    tokenTypeHint: "access_token" | "refresh_token";
    clientId?: string;
    clientSecret?: string;
    tokenRequestFields?: OAuth2AuthDefinition["tokenRequestFields"];
    tokenEndpointAuthMethod: "client_secret_basic" | "client_secret_post" | "none";
}
interface TokenRevocationHttpRequest {
    method?: "POST" | "DELETE";
    headers?: HeadersInit;
    body?: string | URLSearchParams;
}
interface ProviderTokenRevocationRequest extends TokenRevocationOptions {
    /** Wire protocol for endpoints that do not accept the standard RFC 7009 request. */
    request: TokenRevocationHttpRequest;
}
type TokenRevocationRequest = StandardTokenRevocationRequest | ProviderTokenRevocationRequest;
/** Revoke using RFC 7009 or a provider's protocol, with one guarded transport and deadline. */
export declare function requestTokenRevocation(input: TokenRevocationRequest): Promise<void>;
/** Prefer the refresh token so the credential cannot mint another access token after revocation. */
export declare function selectOAuthRevocationToken(input: Pick<OAuthTokenRevokeInput, "accessToken" | "refreshToken">): {
    token: string;
    token_type_hint: string;
} | undefined;
/** Read provider revocation evidence within the same byte budget as other OAuth responses. */
export declare function readOAuthRevocationPayload(response: Response): Promise<Record<string, unknown> | undefined>;
export declare function requestAuthorizationCodeToken(input: AuthorizationCodeTokenRequest): Promise<OAuthTokenResult>;
export declare function requestRefreshToken(input: RefreshTokenRequest): Promise<OAuthTokenResult>;
/**
 * Describe a transport-level failure: the error name, its message, and the
 * platform `cause.code` (`ENOTFOUND`, `ECONNREFUSED`, `CERT_HAS_EXPIRED`, ...),
 * which is usually the part that identifies the failure.
 */
export declare function describeCause(error: unknown): string;
/**
 * Build the absolute expiry for an OAuth `expires_in` lifetime, or undefined when
 * the provider did not report a usable one.
 */
export declare function expiresAtFromLifetime(value: unknown): string | undefined;
export {};
