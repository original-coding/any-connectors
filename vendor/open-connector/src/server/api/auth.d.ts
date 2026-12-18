import type { RuntimeGrant } from "../storage/runtime-token-service.ts";
import type { Context, MiddlewareHandler } from "hono";
/**
 * Single local bearer token options for HTTP, console and MCP callers.
 * `adminToken` and `runtimeToken` are normally the same local token; the
 * runtime normalizes them to one value before constructing the server.
 */
export interface LocalAuthOptions {
    adminToken?: string;
    runtimeToken?: string;
}
export declare function hasAdminBearer(context: Context): boolean;
export declare function hasAdminAuth(context: Context): boolean;
/** Retained for unmounted scoped-token modules; the minimal runtime has no scoped grants. */
export declare function readRuntimeGrant(context: Context): RuntimeGrant | undefined;
export declare function createLocalAuthMiddleware(options: LocalAuthOptions): MiddlewareHandler;
export {};
