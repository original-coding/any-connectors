import { AsyncLocalStorage } from "node:async_hooks";
import { waitForSignal } from "./cancellation.js";
const scopes = new AsyncLocalStorage();
/** Safe retryable denial, including hook/readiness failures; it contains no callback error details. */
export class ProviderHttpDispatchError extends Error {
    retryAfterSeconds;
    constructor(retryAfterSeconds) {
        super("Provider HTTP dispatch is temporarily unavailable.");
        this.retryAfterSeconds = retryAfterSeconds;
    }
}
/**
 * Bind a hook to asynchronous provider work. Nested scopes inherit the configured hook;
 * concurrent requests stay isolated. Standalone providerFetch users can opt in here too.
 */
export function withProviderHttpDispatch(context, run, options) {
    const parent = scopes.getStore();
    const configured = options ?? parent?.options;
    if (!configured)
        return run();
    // Copy an explicit allowlist so accidental credential-bearing extra fields cannot escape.
    const snapshot = Object.freeze({
        operation: context.operation,
        service: context.service,
        actionId: context.actionId,
        executionId: context.executionId,
        connectionId: context.connectionId,
        connectionName: context.connectionName,
    });
    return scopes.run({ options: configured, context: snapshot, receipt: parent?.options === configured ? parent.receipt : {} }, run);
}
/**
 * A provider invocation boundary: retain the original denial even if provider code catches,
 * replaces, or converts it to a result. Each invocation owns its marker, so a sibling's
 * denial cannot override another invocation's successful retry or fallback.
 */
export async function runWithProviderHttpDispatch(context, run, options) {
    return withProviderHttpDispatch(context, async () => {
        const inherited = scopes.getStore();
        if (!inherited)
            return run();
        const scope = { ...inherited, receipt: {} };
        return scopes.run(scope, async () => {
            try {
                const result = await run();
                if (scope.receipt.denial)
                    throw scope.receipt.denial;
                return result;
            }
            catch (error) {
                throw scope.receipt.denial ?? error;
            }
        });
    }, options);
}
function deny(scope, retryAfterSeconds) {
    return (scope.receipt.denial ??= Object.freeze(new ProviderHttpDispatchError(retryAfterSeconds)));
}
/** Called only at the screened raw-transport seam, once for every HTTP attempt and redirect hop. */
export const dispatchProviderHttpAttempt = async (target, signal, transport, revalidate) => {
    const scope = scopes.getStore();
    if (!scope)
        return transport();
    signal?.throwIfAborted();
    // Denial is terminal for this invocation. A provider may catch it, but must not complete
    // later side effects that the boundary would then misreport as a retryable denial.
    if (scope.receipt.denial)
        throw scope.receipt.denial;
    let permit;
    let attempt;
    try {
        const authority = await waitForSignal(Promise.resolve(scope.options.bindAuthority?.(scope.context)), signal);
        signal?.throwIfAborted();
        if (scope.receipt.denial)
            throw scope.receipt.denial;
        attempt = Object.freeze({
            attemptId: crypto.randomUUID(),
            requestId: target.requestId,
            redirectHop: target.redirectHop,
            method: target.method,
            origin: target.origin,
            context: scope.context,
            authority: Object.freeze({
                workspaceId: authority?.workspaceId,
                connectionLineageId: authority?.connectionLineageId,
                workClass: authority?.workClass,
            }),
        });
        permit = await waitForSignal(Promise.resolve(scope.options.beforeAttempt(attempt, signal)), signal, (late) => {
            if (late?.allow)
                void reportFeedback(scope.options, attempt, late, { kind: "not_dispatched", reason: "cancelled" });
        });
        if (!permit || typeof permit.allow !== "boolean")
            throw new ProviderHttpDispatchError();
    }
    catch {
        signal?.throwIfAborted();
        throw deny(scope);
    }
    if (!permit.allow) {
        const seconds = permit.retryAfterSeconds;
        throw deny(scope, Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined);
    }
    const admitted = permit;
    const feedback = (result) => reportFeedback(scope.options, attempt, admitted, result);
    try {
        signal?.throwIfAborted();
        if (scope.receipt.denial)
            throw scope.receipt.denial;
        await waitForSignal(Promise.resolve(admitted.onDispatch?.()), signal);
        if (scope.receipt.denial)
            throw scope.receipt.denial;
        // Admission can wait arbitrarily long. Re-screen DNS/URL before issuing the admitted hop.
        await waitForSignal(revalidate(), signal);
        signal?.throwIfAborted();
        if (scope.receipt.denial)
            throw scope.receipt.denial;
    }
    catch {
        const denial = signal?.aborted ? undefined : deny(scope);
        void feedback({ kind: "not_dispatched", reason: signal?.aborted ? "cancelled" : "dispatch_failed" });
        signal?.throwIfAborted();
        throw denial;
    }
    let response;
    try {
        response = await transport();
    }
    catch (error) {
        void feedback({ kind: "transport_error" });
        throw error;
    }
    // Report every HTTP status, including redirect responses. No response body is read or exposed.
    void feedback({
        kind: "response",
        status: response.status,
        retryAfter: response.headers.get("retry-after") ?? undefined,
    });
    return response;
};
async function reportFeedback(options, attempt, permit, result) {
    try {
        await permit.onResult?.(Object.freeze(result));
    }
    catch {
        try {
            await options.onFeedbackError?.(attempt);
        }
        catch {
            // Feedback cannot turn an already-issued request into a failure that a caller might replay.
        }
    }
}
