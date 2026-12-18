import type { MiddlewareHandler } from "hono";
/**
 * Single local bearer token options for HTTP, console and MCP callers.
 * `adminToken` and `runtimeToken` are the same local token in the minimal
 * runtime; configured values are compared in constant time as equivalent
 * local bearer credentials.
 */
export interface LocalAuthOptions {
    adminToken?: string;
    runtimeToken?: string;
}
export declare function createLocalAuthMiddleware(options: LocalAuthOptions): MiddlewareHandler;
export {};
