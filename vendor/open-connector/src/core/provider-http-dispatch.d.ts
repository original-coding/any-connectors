/** Runtime-owned identity. Never populate these fields from action input or HTTP headers. */
export interface ProviderDispatchContext {
    readonly operation: "runtime" | "action" | "proxy" | "trigger" | "credential_validation" | "oauth";
    readonly service?: string;
    readonly actionId?: string;
    readonly executionId?: string;
    readonly connectionId?: string;
    /** Alias from the resolved stored connection, not the caller's requested alias. */
    readonly connectionName?: string;
}
/** Opaque authority supplied by the embedding host, independently of provider credentials. */
export interface ProviderDispatchAuthority {
    readonly workspaceId?: string;
    readonly connectionLineageId?: string;
    readonly workClass?: string;
}
/** A screened HTTP hop. URLs, paths, queries, headers and bodies are deliberately absent. */
export interface ProviderHttpAttempt {
    readonly attemptId: string;
    readonly requestId: string;
    readonly redirectHop: number;
    readonly method: string;
    readonly origin: string;
    readonly context: ProviderDispatchContext;
    readonly authority: ProviderDispatchAuthority;
}
/** Transport failures may have reached the provider; they are never evidence for a credit refund. */
export type ProviderHttpAttemptResult = {
    readonly kind: "response";
    readonly status: number;
    readonly retryAfter?: string;
} | {
    readonly kind: "transport_error";
} | {
    readonly kind: "not_dispatched";
    readonly reason: "cancelled" | "dispatch_failed";
};
export interface ProviderHttpPermit {
    readonly allow: true;
    /** Awaited immediately before transport. Persist dispatch commitment here; failures deny egress. */
    readonly onDispatch?: () => void | Promise<void>;
    /** Started exactly once after a permit is returned; never awaited before returning the transport outcome. */
    readonly onResult?: (result: ProviderHttpAttemptResult) => void | Promise<void>;
}
export interface ProviderHttpDenial {
    readonly allow: false;
    /** Retry-After delay in whole seconds. */
    readonly retryAfterSeconds?: number;
}
export interface ProviderHttpDispatchOptions {
    /** Await admission to delay a request, or return a denial. Honour the signal while queued. */
    readonly beforeAttempt: (attempt: ProviderHttpAttempt, signal: AbortSignal | undefined) => ProviderHttpPermit | ProviderHttpDenial | Promise<ProviderHttpPermit | ProviderHttpDenial>;
    /** Resolve workspace/lineage authority from runtime identity, never request credentials. */
    readonly bindAuthority?: (context: ProviderDispatchContext) => ProviderDispatchAuthority | Promise<ProviderDispatchAuthority>;
    /** Feedback failure leaves the attempt spent/unknown. This observer cannot change the transport result. */
    readonly onFeedbackError?: (attempt: ProviderHttpAttempt) => void | Promise<void>;
}
export interface GuardedHttpAttempt {
    readonly requestId: string;
    readonly redirectHop: number;
    readonly method: string;
    readonly origin: string;
}
export type GuardedHttpDispatcher = (attempt: GuardedHttpAttempt, signal: AbortSignal | undefined, transport: () => Promise<Response>, revalidate: () => Promise<void>) => Promise<Response>;
/** Safe retryable denial, including hook/readiness failures; it contains no callback error details. */
export declare class ProviderHttpDispatchError extends Error {
    readonly retryAfterSeconds?: number;
    constructor(retryAfterSeconds?: number);
}
/**
 * Bind a hook to asynchronous provider work. Nested scopes inherit the configured hook;
 * concurrent requests stay isolated. Standalone providerFetch users can opt in here too.
 */
export declare function withProviderHttpDispatch<T>(context: ProviderDispatchContext, run: () => T, options?: ProviderHttpDispatchOptions): T;
/**
 * A provider invocation boundary: retain the original denial even if provider code catches,
 * replaces, or converts it to a result. Each invocation owns its marker, so a sibling's
 * denial cannot override another invocation's successful retry or fallback.
 */
export declare function runWithProviderHttpDispatch<T>(context: ProviderDispatchContext, run: () => T | Promise<T>, options?: ProviderHttpDispatchOptions): Promise<T>;
/** Called only at the screened raw-transport seam, once for every HTTP attempt and redirect hop. */
export declare const dispatchProviderHttpAttempt: GuardedHttpDispatcher;
