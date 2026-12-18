import { constantTimeEqual } from "./auth-utils.js";
import { jsonError } from "./http-utils.js";
import { writeRuntimeFailure } from "./runtime-api.js";
const bearerScheme = "bearer";
/**
 * The minimal runtime has one local bearer token shared by the console API and
 * the agent-facing `/v1`, `/mcp` and `/openapi.json` endpoints. Only process
 * health and the provider OAuth callback stay public.
 */
export function createLocalAuthMiddleware(options = {}) {
    const tokens = [options.adminToken, options.runtimeToken]
        .map((value) => value?.trim())
        .filter((value) => Boolean(value));
    return async (context, next) => {
        if (isPublicPath(context.req.path))
            return next();
        const credential = readBearerCredential(context);
        if (credential && tokens.some((token) => constantTimeEqual(credential, token)))
            return next();
        context.header("WWW-Authenticate", "Bearer");
        if (context.req.path.startsWith("/v1/")) {
            return writeRuntimeFailure(context, {
                status: 401,
                errorCode: "unauthorized",
                message: "A valid local bearer token is required.",
            });
        }
        return jsonError(context, 401, "unauthorized", "A valid local bearer token is required.");
    };
}
/**
 * Retained as a no-op for modules that are no longer mounted by the minimal
 * runtime: scoped runtime grants do not exist in the single-token composition.
 */
export function readRuntimeGrant() {
    return undefined;
}
export function hasAdminBearer() {
    return false;
}
export function hasAdminAuth() {
    return false;
}
function isPublicPath(path) {
    return path === "/health" || path === "/oauth/callback" || path.startsWith("/oauth/callback/");
}
function readBearerCredential(context) {
    const authorization = context.req.header("authorization") ?? "";
    const separator = authorization.indexOf(" ");
    if (separator < 0 || authorization.slice(0, separator).toLowerCase() !== bearerScheme) {
        return "";
    }
    return authorization.slice(separator + 1);
}
