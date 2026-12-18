import type { RuntimeStatus } from "./runtime-api.ts";
import type { Context } from "hono";
/**
 * Loose JSON body shape accepted by local HTTP handlers.
 */
export type JsonRequestBody = {
    input?: unknown;
    values?: Record<string, unknown>;
    clientId?: unknown;
    clientSecret?: unknown;
    requestedScopes?: unknown;
    extra?: unknown;
    [key: string]: unknown;
};
/**
 * Read an optional JSON object request body.
 *
 * Empty bodies and non-JSON requests resolve to an empty object. Malformed
 * JSON is rejected before route handlers can accidentally execute actions with
 * a damaged request body.
 */
export declare function readJsonBody(context: Context, maxBytes?: number): Promise<JsonRequestBody>;
/**
 * Write the standard JSON error envelope used by local HTTP routes.
 */
export declare function jsonError(context: Context, status: RuntimeStatus, code: string, message: string): Response;
/**
 * Write the standard not-found response.
 */
export declare function notFound(context: Context): Response;
/**
 * Write an unexpected server error without exposing stack traces.
 */
export declare function internalError(context: Context, _error: unknown): Response;
export declare class HttpRequestError extends Error {
    readonly code: string;
    readonly status: RuntimeStatus;
    constructor(code: string, message: string, status?: RuntimeStatus);
}
/**
 * Read the default connection name. Named connections and connection IDs are
 * rejected with `unsupported_connection_name` in the single-connection runtime.
 */
export declare function readConnectionName(context: Context, body?: Record<string, unknown>): string | undefined;
