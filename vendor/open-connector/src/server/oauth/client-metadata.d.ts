import type { OAuthTokenEndpointAuthMethod } from "../storage/oauth-as-stores.ts";
/**
 * Client metadata shared by dynamic registration (RFC 7591) and client ID
 * metadata documents. Only the fields this server acts on are kept; everything
 * else a client sends is ignored rather than stored.
 */
export interface OAuthClientMetadata {
    clientId?: string;
    clientName: string;
    redirectUris: string[];
    scopes: string[];
    tokenEndpointAuthMethod: OAuthTokenEndpointAuthMethod;
    grantTypes: string[];
    responseTypes: string[];
}
export declare class ClientMetadataError extends Error {
    readonly code: "invalid_client_metadata" | "invalid_redirect_uri";
    constructor(code: "invalid_client_metadata" | "invalid_redirect_uri", message: string);
}
/**
 * Validate and normalize raw client metadata. `clientId` is present only for
 * CIMD documents (where it must equal the document URL) and is rejected as a
 * registration field otherwise.
 */
export declare function normalizeClientMetadata(value: unknown): OAuthClientMetadata | undefined;
/**
 * RFC 8252 loopback redirect URIs may vary the port; every other redirect must
 * match the registered string exactly, so no prefix or wildcard matching exists.
 */
export declare function isValidRedirectUri(value: string): boolean;
/** Exact-match comparison with the single RFC 8252 loopback exception (any port). */
export declare function redirectUriMatches(registered: readonly string[], requested: string): boolean;
