import type { RuntimeLogger } from "../../core/types.ts";
/**
 * Runtime configuration for the Node authorization server. Defaults reproduce
 * the Workers deployment (`src/server/cloudflare/mcp-oauth.ts`): one-hour access
 * tokens, thirty-day refresh tokens, sixty-second authorization codes.
 */
export interface OAuthServerConfig {
    issuer: string;
    accessTokenTtlSeconds: number;
    refreshTokenTtlSeconds: number;
    authorizationCodeTtlSeconds: number;
    allowDynamicRegistration: boolean;
    allowClientIdMetadataDocuments: boolean;
    logger?: RuntimeLogger;
}
export declare const defaultAccessTokenTtlSeconds: number;
export declare const defaultRefreshTokenTtlSeconds: number;
export declare const defaultAuthorizationCodeTtlSeconds: number;
/** The scopes this authorization server can grant; `requiredScopes` on the Workers side. */
export declare const accessScope: string;
/** Grants refresh tokens so clients survive access-token expiry. */
export declare const offlineAccessScope: string;
export declare const supportedScopes: readonly string[];
export interface OAuthServerConfigInput {
    issuer: string;
    accessTokenTtlSeconds?: number;
    refreshTokenTtlSeconds?: number;
    authorizationCodeTtlSeconds?: number;
    allowDynamicRegistration?: boolean;
    allowClientIdMetadataDocuments?: boolean;
    logger?: RuntimeLogger;
}
export declare function resolveOAuthServerConfig(input: OAuthServerConfigInput): OAuthServerConfig;
/** Scope string handling shared by the authorize, token, and registration endpoints. */
export declare function parseScope(value: string | null | undefined): string[];
