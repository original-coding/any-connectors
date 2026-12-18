import { optionalString } from "../../core/cast.js";
/**
 * Read an optional JSON object request body.
 *
 * Empty bodies and non-JSON requests resolve to an empty object. Malformed
 * JSON is rejected before route handlers can accidentally execute actions with
 * a damaged request body.
 */
export async function readJsonBody(context, maxBytes) {
    const contentType = context.req.header("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
        return {};
    }
    try {
        const contentLength = Number(context.req.header("content-length"));
        if (maxBytes !== undefined && Number.isFinite(contentLength) && contentLength > maxBytes) {
            throw new HttpRequestError("payload_too_large", `Request body must not exceed ${maxBytes} bytes.`, 413);
        }
        let text;
        if (maxBytes === undefined) {
            text = await context.req.raw.text();
        }
        else if (!context.req.raw.body) {
            text = "";
        }
        else {
            const reader = context.req.raw.body.getReader();
            const decoder = new TextDecoder();
            let byteLength = 0;
            text = "";
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                        break;
                    }
                    byteLength += value.byteLength;
                    if (byteLength > maxBytes) {
                        await reader.cancel().catch(() => undefined);
                        throw new HttpRequestError("payload_too_large", `Request body must not exceed ${maxBytes} bytes.`, 413);
                    }
                    text += decoder.decode(value, { stream: true });
                }
                text += decoder.decode();
            }
            finally {
                reader.releaseLock();
            }
        }
        const body = text ? JSON.parse(text) : {};
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            throw new HttpRequestError("invalid_json", "Request body must be a JSON object.");
        }
        return body;
    }
    catch (error) {
        if (error instanceof HttpRequestError) {
            throw error;
        }
        throw new HttpRequestError("invalid_json", "Request body must be valid JSON.");
    }
}
/**
 * Write the standard JSON error envelope used by local HTTP routes.
 */
export function jsonError(context, status, code, message) {
    return context.json({
        error: {
            code,
            message,
        },
    }, status);
}
/**
 * Write the standard not-found response.
 */
export function notFound(context) {
    return jsonError(context, 404, "not_found", "Not found.");
}
/**
 * Write an unexpected server error without exposing stack traces.
 */
export function internalError(context, _error) {
    return jsonError(context, 500, "internal_error", "Internal server error.");
}
export class HttpRequestError extends Error {
    code;
    status;
    constructor(code, message, status = 400) {
        super(message);
        this.code = code;
        this.status = status;
    }
}
/**
 * The minimal runtime keeps one connection per provider: only the `default`
 * connection exists. Named connections and connection IDs are rejected instead
 * of silently selecting another account.
 */
export function readConnectionName(context, body) {
    const requested = optionalString(body?.connectionName) ??
        optionalString(body?.alias) ??
        optionalString(context.req.header("x-oo-connector-alias")) ??
        optionalString(context.req.query("connectionName")) ??
        optionalString(context.req.query("alias"));
    if (requested !== undefined && requested !== "default") {
        throw new HttpRequestError("unsupported_connection_name", "Only the default connection is supported.");
    }
    if (optionalString(context.req.header("x-oo-connector-app-id")) !== undefined) {
        throw new HttpRequestError("unsupported_connection_name", "Only the default connection is supported.");
    }
    if (optionalString(body?.connectionId) !== undefined || optionalString(context.req.query("connectionId")) !== undefined) {
        throw new HttpRequestError("unsupported_connection_name", "Only the default connection is supported.");
    }
    return requested;
}
