import type { RuntimeGrant } from "../storage/runtime-token-service.ts";
import type { RuntimeJwtVerifier } from "./runtime-jwt.ts";
import type { Context, MiddlewareHandler } from "hono";
/**
 * Optional API authentication for HTTP, web console, and MCP callers.
 */
export interface LocalAuthOptions {
    adminToken?: string;
    runtimeToken?: string;
    /** Keep runtime endpoints protected even when the last stored token is revoked. */
    requireRuntimeAuth?: boolean;
    hasRuntimeTokens?(): Promise<boolean>;
    resolveRuntimeToken?(token: string): Promise<RuntimeGrant | undefined>;
    verifyRuntimeJwt?: RuntimeJwtVerifier;
    /**
     * Which credentials the runtime scope (`/mcp`, `/v1`) accepts.
     * `runtime_token` (default) preserves the historical behavior exactly;
     * `oauth` accepts only OAuth access tokens; `mixed` accepts both;
     * `none` leaves runtime endpoints unauthenticated.
     */
    authMode?: "none" | "runtime_token" | "oauth" | "mixed";
    /** Resolves an OAuth access token (from the local authorization server) to its RuntimeGrant. */
    resolveOAuthToken?(token: string): Promise<RuntimeGrant | undefined>;
    /** RFC 9728 challenge emitted on runtime 401s when the OAuth AS is enabled. */
    oauthChallenge?: string;
}
export interface LocalAuthSession {
    adminAuthConfigured: boolean;
    authenticated: boolean;
}
export declare function hasAdminBearer(context: Context): boolean;
export declare function hasAdminAuth(context: Context): boolean;
export declare function readRuntimeGrant(context: Context): RuntimeGrant | undefined;
export declare function createLocalAuthMiddleware(options: LocalAuthOptions): MiddlewareHandler;
export declare function readLocalAuthSession(context: Context, options: LocalAuthOptions): Promise<LocalAuthSession>;
export declare function clearLocalAuthCookie(context: Context): void;
