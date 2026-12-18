import { ConnectionError } from "../../connection-error.js";
import { optionalRecord, requiredRecord, requiredString } from "../../core/cast.js";
import { connectionExecutionError, ExecutionError } from "../../core/execution-error.js";
import { measureExecutionPhase } from "../../core/execution-timing.js";
import { hasPathTraversalSegment } from "../../core/request.js";
import { withRuntimeExecution } from "../../core/runtime-execution.js";
import { resolveExecutionTarget } from "../../execution-target.js";
import { ProviderDispatchRequestError, toProviderExecutionError, withProviderHttpDispatchResult, } from "../../providers/provider-runtime.js";
import { SaasError, saasExecutionFailureKind } from "../../saas/saas-client.js";
class ProxyInputError extends Error {
}
const supportedProxyMethods = new Set(["DELETE", "GET", "HEAD", "PATCH", "POST", "PUT"]);
export class ProxyRunner {
    options;
    constructor(options) {
        this.options = options;
    }
    async run(input) {
        const provider = this.options.catalog.providers.find((candidate) => candidate.service === input.service);
        return withRuntimeExecution(this.options, { operation: "proxy", service: provider?.service }, () => this.runProxy(input));
    }
    async runProxy(input) {
        const provider = this.options.catalog.providers.find((candidate) => candidate.service === input.service);
        if (!provider) {
            return {
                ok: false,
                kind: "not_found",
                errorCode: "invalid_input",
                message: `unknown service: ${input.service}`,
                meta: { service: input.service },
            };
        }
        const decision = input.policy.evaluateProxy(provider.service);
        if (!decision.allowed) {
            return {
                ok: false,
                kind: "forbidden",
                errorCode: decision.code,
                message: decision.message,
                meta: { service: provider.service },
            };
        }
        const request = this.readProxyRequestInput(input.input);
        if (!request.ok) {
            return request;
        }
        const logContext = {
            service: provider.service,
            method: request.input.method,
            endpoint: loggableProxyEndpoint(request.input.endpoint),
            connectionName: input.connectionName,
        };
        const startedAtMs = Date.now();
        let executionId;
        try {
            const target = await resolveExecutionTarget({
                connections: this.options.connections,
                service: provider.service,
                connectionName: input.connectionName,
                connectionId: input.connectionId,
                operation: "proxy",
                policy: input.policy,
                signal: input.signal,
            });
            this.options.logger?.info(logContext, "proxy request started");
            if (target.kind === "saas") {
                executionId = crypto.randomUUID();
                input.signal?.throwIfAborted();
                if (!this.options.saas)
                    throw new SaasError("oauth_source_unavailable", "SaaS execution is unavailable.", 503);
                const { alias: _alias, connectionName: _connectionName, ...remoteRequest } = optionalRecord(input.input);
                remoteRequest.method = request.input.method;
                const remote = await measureExecutionPhase("providerMs", () => this.options.saas.executeProxy(target.reference, provider.service, remoteRequest, input.signal));
                input.signal?.throwIfAborted();
                this.options.logger?.info({
                    ...logContext,
                    executionId,
                    remoteExecutionId: remote.executionId,
                    durationMs: Date.now() - startedAtMs,
                    status: remote.response.status,
                }, "proxy request completed");
                return {
                    ok: true,
                    response: remote.response,
                    meta: { service: provider.service, executionId, remoteExecutionId: remote.executionId },
                };
            }
            const executor = await measureExecutionPhase("executorLoadMs", () => this.options.providerLoader.loadProxyExecutor(provider.service, provider.displayName));
            input.signal?.throwIfAborted();
            if (!executor)
                return {
                    ok: false,
                    kind: "unsupported",
                    errorCode: "proxy_not_supported",
                    message: `Proxy execution is not supported for ${provider.service}.`,
                    meta: { service: provider.service },
                };
            const result = await measureExecutionPhase("providerMs", () => withProviderHttpDispatchResult({
                operation: "proxy",
                service: provider.service,
                connectionId: target.summary?.id,
                connectionName: target.summary?.connectionName,
            }, () => executor(request.input, {
                getCredential: target.getCredential,
                signal: input.signal,
            }), this.options.providerHttpDispatch));
            input.signal?.throwIfAborted();
            const durationMs = Date.now() - startedAtMs;
            if (result.ok) {
                this.options.logger?.info({ ...logContext, durationMs, status: result.response.status }, "proxy request completed");
                return {
                    ok: true,
                    response: result.response,
                };
            }
            const failure = {
                ok: false,
                errorCode: result.error.code,
                message: result.error.message,
                data: result.error.details ?? null,
                meta: { service: provider.service },
            };
            this.options.logger?.warn({ ...logContext, durationMs, errorCode: failure.errorCode }, "proxy request failed");
            return failure;
        }
        catch (error) {
            const durationMs = Date.now() - startedAtMs;
            if (input.signal?.aborted)
                return {
                    ok: false,
                    kind: "invalid_input",
                    errorCode: "execution_cancelled",
                    message: "Proxy execution was cancelled.",
                    meta: { service: provider.service, executionId },
                };
            if (error instanceof SaasError) {
                this.options.logger?.warn({ ...logContext, durationMs, executionId, errorCode: error.code, remoteExecutionId: error.remoteExecutionId }, "proxy request failed");
                return {
                    ok: false,
                    kind: saasExecutionFailureKind(error),
                    errorCode: error.code,
                    message: error.message,
                    data: error.retryAfter ? { details: { retryAfter: error.retryAfter } } : undefined,
                    meta: { service: provider.service, executionId, remoteExecutionId: error.remoteExecutionId },
                };
            }
            if (error instanceof ProviderDispatchRequestError) {
                return {
                    ok: false,
                    kind: "rate_limited",
                    errorCode: "rate_limited",
                    message: error.message,
                    data: toProviderExecutionError(error, error.message).error?.details,
                    meta: { service: provider.service },
                };
            }
            if (error instanceof ExecutionError) {
                return {
                    ok: false,
                    kind: error.kind,
                    errorCode: error.code,
                    message: error.message,
                    meta: { service: provider.service },
                };
            }
            if (error instanceof ConnectionError) {
                const failure = {
                    ok: false,
                    kind: connectionExecutionError(error).kind,
                    errorCode: error.code,
                    message: error.message,
                    meta: { service: provider.service },
                };
                this.options.logger?.warn({ ...logContext, durationMs, errorCode: failure.errorCode }, "proxy request failed");
                return failure;
            }
            this.options.logger?.warn({ ...logContext, durationMs, errorCode: "internal_error" }, "proxy request failed");
            return {
                ok: false,
                kind: "internal",
                errorCode: "internal_error",
                message: "Proxy request failed unexpectedly.",
                meta: { service: provider.service },
            };
        }
    }
    readProxyRequestInput(input) {
        try {
            const body = optionalRecord(input);
            if (!body) {
                throw new ProxyInputError("Proxy request body must be a JSON object.");
            }
            const endpoint = requiredString(body.endpoint, "endpoint", (message) => new ProxyInputError(message));
            this.assertRelativeEndpoint(endpoint);
            const method = requiredString(body.method, "method", (message) => new ProxyInputError(message)).toUpperCase();
            if (!supportedProxyMethods.has(method)) {
                throw new ProxyInputError("method must be one of DELETE, GET, HEAD, PATCH, POST, or PUT.");
            }
            if ((method === "GET" || method === "HEAD") && "body" in body) {
                throw new ProxyInputError("GET and HEAD proxy requests must not include a body.");
            }
            const request = {
                endpoint,
                method,
            };
            if ("query" in body) {
                request.query = requiredRecord(body.query, "query", (message) => new ProxyInputError(message));
            }
            if ("headers" in body) {
                request.headers = requiredRecord(body.headers, "headers", (message) => new ProxyInputError(message));
            }
            if ("body" in body) {
                request.body = body.body;
            }
            return { ok: true, input: request };
        }
        catch (error) {
            if (error instanceof ProxyInputError) {
                return {
                    ok: false,
                    kind: "invalid_input",
                    errorCode: "invalid_input",
                    message: error.message,
                };
            }
            throw error;
        }
    }
    assertRelativeEndpoint(endpoint) {
        if (!endpoint.startsWith("/") || endpoint.startsWith("//")) {
            throw new ProxyInputError("endpoint must be a relative path starting with /");
        }
        try {
            const url = new URL(endpoint.slice(1));
            if (url.protocol === "http:" || url.protocol === "https:") {
                throw new ProxyInputError("endpoint must be a relative path");
            }
        }
        catch (error) {
            if (error instanceof ProxyInputError) {
                throw error;
            }
        }
        if (endpoint.includes("\\") || hasPathTraversalSegment(endpoint)) {
            throw new ProxyInputError("endpoint must not contain path traversal segments");
        }
    }
}
function loggableProxyEndpoint(endpoint) {
    return endpoint.split(/[?#]/u, 1)[0] || "/";
}
