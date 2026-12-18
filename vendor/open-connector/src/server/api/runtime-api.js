import { catalogSetupLabels } from "../../catalog-localization/localization.js";
import { optionalInteger, optionalString, optionalRecord, requiredRecord } from "../../core/cast.js";
import { connectionExecutionError } from "../../core/execution-error.js";
import { describeProviderAuth } from "../../core/provider-setup.js";
export function serializeRuntimeProvider(provider) {
    return {
        service: provider.service,
        displayName: provider.displayName,
        iconUrl: provider.iconUrl ?? null,
        homepageUrl: provider.homepageUrl ?? null,
        categories: provider.categories.map((category) => ({
            id: category,
            displayName: provider.categoryDisplayNames?.[category] ?? category,
        })),
        scenario: provider.scenario,
        authTypes: provider.authTypes,
    };
}
export function serializeRuntimeActionService(service) {
    return { service };
}
export function serializeRuntimeAction(action) {
    const metadata = {
        id: action.id,
        service: action.service,
        name: action.name,
        description: action.description,
        operationType: action.operationType,
        requiredScopes: action.requiredScopes,
        providerPermissions: action.providerPermissions,
        inputSchema: action.inputSchema,
        outputSchema: action.outputSchema,
        followUpActions: (action.followUpActions ?? []).map((actionId) => ({ actionId })),
        asyncLifecycle: action.asyncLifecycle ?? null,
        execution: action.execution,
    };
    return metadata;
}
export function serializeRuntimeConnectedApp(connection) {
    return {
        id: connection.id,
        providerAccountId: connection.profile.accountId,
        service: connection.service,
        status: connection.configured ? "active" : "disconnected",
        alias: connection.connectionName,
        authType: connection.authType,
        displayName: connection.profile.displayName,
        accountLabel: connection.profile.displayName,
        isDefault: connection.default,
        scopes: connection.profile.grantedScopes,
        marketplace: connection.marketplace,
        notion: connection.notion,
        ...(connection.scope === undefined ? {} : { scope: connection.scope }),
    };
}
export function writeRuntimeSuccess(context, data, meta) {
    const body = {
        success: true,
        message: "OK",
        data,
        meta: meta ?? {},
    };
    return context.json(body);
}
export function writeRuntimeFailure(context, input) {
    return writeRuntimeActionHttpResult(context, serializeRuntimeFailure(input));
}
/** Public 404 used when an action id is missing from the catalog. */
export function unknownActionFailure(actionId) {
    return {
        status: 404,
        errorCode: "unknown_action",
        message: `Unknown action: ${actionId}`,
        meta: { actionId },
    };
}
export function unknownServiceFailure(service) {
    return {
        status: 404,
        errorCode: "unknown_service",
        message: `Unknown service: ${service}.`,
        meta: { service },
    };
}
/** Build a runtime failure response without writing it to the HTTP context. */
export function serializeRuntimeFailure(input) {
    const body = {
        success: false,
        message: input.message,
        data: input.data ?? null,
        errorCode: input.errorCode,
        meta: input.meta ?? {},
    };
    return { status: input.status, body };
}
/** Build the persistable HTTP response for a completed action execution. */
export function serializeRuntimeActionResult(input) {
    const { actionId, executionId, auditPersisted, result } = input;
    const meta = { executionId, actionId, auditPersisted, remoteExecutionId: input.remoteExecutionId };
    if (result.ok) {
        return {
            status: 200,
            body: {
                success: true,
                message: "OK",
                data: result.output ?? null,
                meta,
            },
        };
    }
    return serializeRuntimeFailure({
        status: input.failureKind
            ? executionFailureStatus(input.failureKind)
            : mapExecutionErrorStatus(result.error?.code, result.error?.details),
        errorCode: result.error?.code ?? "provider_error",
        message: result.error?.message ?? "Action execution failed.",
        data: input.retryAfter ? { details: { retryAfter: input.retryAfter } } : (result.error?.details ?? null),
        meta,
    });
}
/** Validate an action response decoded from persistent storage. */
export function parseRuntimeActionHttpResult(value) {
    const invalid = (message) => new Error(`Invalid persisted action response: ${message}`);
    const result = requiredRecord(value, "response", invalid);
    const body = requiredRecord(result.body, "response.body", invalid);
    requiredRecord(body.meta, "response.body.meta", invalid);
    if (!("data" in body) || typeof body.message !== "string") {
        throw invalid("response.body must contain message and data");
    }
    if (result.status === 200 && body.success === true && body.message === "OK") {
        return { status: 200, body: body };
    }
    if (isRuntimeStatus(result.status) && body.success === false && typeof body.errorCode === "string") {
        return { status: result.status, body: body };
    }
    throw invalid("status and body envelope do not match");
}
/**
 * Write a newly serialized or replayed action response; runtime failures,
 * including proxy failures, go through here as well. A 429 whose provider
 * details carry `retryAfterSeconds` also answers with the `Retry-After`
 * header, so HTTP callers pace on the provider's own hint; the body keeps it,
 * which is what an idempotent replay re-emits the header from.
 */
export function writeRuntimeActionHttpResult(context, result) {
    const retryAfter = optionalString(optionalRecord(optionalRecord(result.body.data)?.details)?.retryAfter);
    if (result.status === 429 && retryAfter && (/^\d+$/.test(retryAfter) || Number.isFinite(Date.parse(retryAfter))))
        context.header("Retry-After", retryAfter);
    const retryAfterSeconds = readRuntimeRetryAfterSeconds(result);
    if (retryAfterSeconds !== undefined) {
        context.header("Retry-After", String(retryAfterSeconds));
    }
    return context.json(result.body, result.status);
}
function readRuntimeRetryAfterSeconds(result) {
    if (result.status !== 429) {
        return undefined;
    }
    const seconds = optionalInteger(optionalRecord(optionalRecord(result.body.data)?.details)?.retryAfterSeconds);
    // A safe integer is what keeps String() in plain delay-seconds digits: 1e21 would print as "1e+21".
    return seconds !== undefined && Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined;
}
export function mapConnectionErrorStatus(error) {
    return executionFailureStatus(connectionExecutionError(error).kind);
}
function mapExecutionErrorStatus(code, details, operation = "action") {
    const upstreamStatus = optionalInteger(optionalRecord(details)?.status);
    if (upstreamStatus === 413) {
        return 413;
    }
    if (code === "insufficient_credit") {
        return 402;
    }
    if (code === "invalid_input" && upstreamStatus === 404) {
        return 404;
    }
    // Proxy executor error envelopes historically use 400 for unclassified failures.
    // Runtime failures carry an explicit kind and do not enter this mapping.
    if (operation === "proxy" &&
        ![
            "insufficient_credit",
            "invalid_input",
            "authorization_failed",
            "connection_not_found",
            "rate_limited",
            "provider_error",
        ].includes(code ?? ""))
        return 400;
    if (code === "internal_error" || code === "provider_error" || code === "executor_unavailable") {
        return 500;
    }
    if (code === "oauth_token_expired" ||
        code === "oauth_reauth_required" ||
        code === "oauth_refresh_unavailable" ||
        code === "oauth_token_refresh_failed") {
        return 409;
    }
    if (code === "connection_not_found" || code === "unknown_service" || code === "unknown_action") {
        return 404;
    }
    if (code === "authorization_failed" || code === "connection_not_allowed") {
        return 403;
    }
    if (code === "rate_limited") {
        return 429;
    }
    return 400;
}
function isRuntimeStatus(value) {
    return (value === 400 ||
        value === 401 ||
        value === 402 ||
        value === 403 ||
        value === 404 ||
        value === 409 ||
        value === 413 ||
        value === 429 ||
        value === 502 ||
        value === 503 ||
        value === 504 ||
        value === 500 ||
        value === 501);
}
/** Management view adds stored account metadata without exposing credentials. */
export function serializeManagedConnection(connection) {
    return {
        ...serializeRuntimeConnectedApp(connection),
        status: connection.status,
        providerAccountId: connection.profile.accountId,
        comment: connection.comment,
    };
}
export function connectionManagementFailure(error) {
    const errorCode = error.code === "connection_not_found"
        ? "app_not_found"
        : error.code === "unknown_service" || error.code === "unsupported_auth_type"
            ? "invalid_input"
            : error.code === "connection_changed"
                ? "request_key_conflict"
                : error.code;
    return {
        status: errorCode === "app_not_found"
            ? 404
            : errorCode === "request_key_conflict" || errorCode === "connection_scope_conflict"
                ? 409
                : 400,
        errorCode,
        message: error.message,
    };
}
export function serializeRuntimeProviderSetup(provider, oauth, locale = "en") {
    return {
        service: provider.service,
        auth: provider.auth.map((auth) => describeProviderAuth(auth, catalogSetupLabels[locale])),
        oauthClient: oauth
            ? {
                configured: oauth.configured,
                customClientAvailable: oauth.customClientAvailable,
                expectedRedirectUri: oauth.expectedRedirectUri,
                missingFields: oauth.missingFields,
            }
            : undefined,
    };
}
export function serializeRuntimeTriggerPermissions(provider) {
    return (provider.triggerPermissions ?? []).map((permission) => ({
        ...permission,
        requiredScopes: permission.providerPermissions,
    }));
}
export function executionFailureStatus(kind) {
    const statuses = {
        invalid_input: 400,
        unauthorized: 401,
        payment_required: 402,
        forbidden: 403,
        not_found: 404,
        conflict: 409,
        too_large: 413,
        rate_limited: 429,
        internal: 500,
        unsupported: 501,
        upstream: 502,
        unavailable: 503,
        timeout: 504,
    };
    return statuses[kind];
}
export function serializeProxyFailure(failure) {
    return {
        status: failure.kind
            ? executionFailureStatus(failure.kind)
            : mapExecutionErrorStatus(failure.errorCode, failure.data, "proxy"),
        errorCode: failure.errorCode,
        message: failure.message,
        data: failure.data,
        meta: failure.meta,
    };
}
