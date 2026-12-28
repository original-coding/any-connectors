import type { ProviderErrorCode } from "../core/provider-error-codes.ts";
import type { ProviderDispatchContext, ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { ExecutionResult } from "../core/types.ts";
/**
 * Fetch-compatible function accepted by provider runtime helpers and tests.
 */
export type ProviderFetch = typeof fetch;
/** Transport dependencies for provider requests that do not need credentials. */
export interface ProviderRequestContext {
    fetcher: ProviderFetch;
    signal?: AbortSignal;
}
interface ProviderFetchOptions {
    /** Bind runtime policy; private targets still require the transport's allowPrivateNetwork opt-in. */
    network?: ProviderNetworkPolicy;
    /** Base transport; defaults to the global fetch. A guarded fetch is unwrapped so guards never stack. */
    fetch?: ProviderFetch;
    /** Opt into runtime private-network permission with isPrivateNetworkAccessAllowed; omitted keeps targets public-only. */
    allowPrivateNetwork?: () => boolean;
    /** Allow loopback targets for an explicitly permitted service. */
    allowLoopback?: boolean | (() => boolean);
    /**
     * Skip the DNS resolved-address check (URL and redirect guards still apply).
     * Only pass for providers whose egress host is a hardcoded literal, never
     * derived from user/credential input. See {@link GuardedFetchOptions.skipDnsValidation}.
     */
    skipDnsValidation?: boolean;
    /** Additional credential-bearing headers to strip from cross-origin redirects. */
    additionalSensitiveHeaders?: readonly string[];
}
/**
 * Create the SSRF-guarded fetch used for all provider egress: the request URL,
 * every redirect hop, and (when DNS is available) every resolved address are
 * validated against the shared public-URL policy, so a provider-reachable URL
 * cannot redirect or resolve into loopback/link-local/metadata/private targets.
 */
export declare function createProviderFetch(options?: ProviderFetchOptions): ProviderFetch;
/**
 * Shared public-only SSRF-guarded fetch for provider egress. Providers that
 * issue their own requests (custom proxy executors, context builders) must use
 * this instead of the global fetch.
 *
 * It is also receiver-safe: provider runtimes commonly store the fetcher on a
 * context object and call `context.fetcher(...)`, which would forward the
 * context as `this` to the Workers-native fetch and trigger an Illegal
 * invocation error. This wrapper closes over the platform call lexically, so
 * the native fetch is always invoked without a stray receiver.
 */
export declare const providerFetch: ProviderFetch;
/** Preserve admission denials at the shared runtime boundary despite provider-specific error mapping. */
export declare function withProviderHttpDispatchResult<T>(context: ProviderDispatchContext, run: () => T | Promise<T>, options?: ProviderHttpDispatchOptions): Promise<T>;
/**
 * Default User-Agent sent by local provider executors.
 */
export declare const providerUserAgent = "oomol-connect/0.1";
/**
 * Error raised for provider API responses and mapped to stable execution errors.
 */
export declare class ProviderRequestError extends Error {
    readonly status: number;
    readonly details?: unknown;
    readonly code?: ProviderErrorCode;
    constructor(status: number, message: string, details?: unknown, code?: ProviderErrorCode);
}
/** A dispatch denial is retryable and must not be wrapped as a bad provider credential. */
export declare class ProviderDispatchRequestError extends ProviderRequestError {
    constructor(retryAfterSeconds?: number);
}
/**
 * Return the 400 error providers throw for invalid action input or credentials.
 * The message is surfaced verbatim as the `invalid_input` execution error.
 */
export declare function providerInputError(message: string): ProviderRequestError;
/** Encode one identifier, rejecting dot segments that URL normalization would remove. */
export declare function encodeNonDotPathSegment(value: string): string;
/**
 * Return the 502 error providers throw for an upstream response they cannot
 * use. The message is surfaced verbatim as the `provider_error` execution error.
 */
export declare function providerResponseError(message: string): ProviderRequestError;
/**
 * Read a required string action input, raising the 400 error providers map
 * missing or blank fields to. Example: `requiredInputString(" x ", "name") => "x"`;
 * `requiredInputString("", "name")` throws `name is required.`.
 */
export declare function requiredInputString(value: unknown, fieldName: string): string;
/**
 * Read a required number action input, raising the 400 error providers map
 * missing or non-numeric fields to. Example: `requiredInputNumber(1.5, "weight") => 1.5`;
 * `requiredInputNumber("x", "weight")` throws `weight must be a number`.
 */
export declare function requiredInputNumber(value: unknown, fieldName: string): number;
/** Read a required upstream string and report malformed responses as 502. */
export declare function requiredResponseString(value: unknown, label: string): string;
/**
 * Read a record out of an upstream response, raising the 502 error providers
 * map malformed payloads to. Example: `requiredResponseRecord([], "payload")`
 * throws `payload must be an object`.
 */
export declare function requiredResponseRecord(value: unknown, label: string): Record<string, unknown>;
interface ProviderTimeout {
    signal: AbortSignal;
    didTimeout(): boolean;
    cleanup(): void;
}
export declare const defaultProviderJsonMaxResponseBytes: number;
/** Shared request budget for native AbortSignal and SDK timeout APIs. */
export declare const defaultProviderRequestTimeoutMs = 30000;
/**
 * Build an HTTP Basic `authorization` header value from an already composed
 * credential, usually `user:password` but also a bare API key or a key with a
 * provider-specific suffix. RFC 7617 encodes the credential from its UTF-8
 * bytes, so this is the only correct way to build the header: `btoa` understands
 * Latin-1 only, which silently sends the wrong bytes for accented credentials
 * and throws on anything outside Latin-1.
 */
export declare function basicAuthorizationHeader(value: string): string;
/**
 * Return an abort signal that fires when either the parent signal aborts or the
 * provider-local timeout expires. The timeout defaults to 30 seconds, the value
 * almost every provider request uses; pass `timeoutMs` only for endpoints that
 * genuinely need a different budget.
 */
export declare function createProviderTimeout(parentSignal: AbortSignal | undefined, timeoutMs?: number): ProviderTimeout;
/**
 * Return whether a caught error represents a fetch abort: the `AbortError`
 * raised by an aborted controller or the `TimeoutError` raised by
 * `AbortSignal.timeout()`.
 */
export declare function isAbortLikeError(error: unknown): boolean;
/**
 * Return whether an error came from a specific aborted signal, counting the
 * signal's own abort reason regardless of the name it carries.
 */
export declare function isAbortSignalError(signal: AbortSignal | undefined, error: unknown): boolean;
/**
 * Options for {@link runProviderRequest}.
 */
interface ProviderRequestOptions {
    /** Caller signal, usually the execution context's; aborting it aborts the request. */
    signal?: AbortSignal;
    /** Provider-local budget for the whole request; defaults to 30 seconds. */
    timeoutMs?: number;
    /** Provider name used in the timeout and failure messages, e.g. `"Skio"`. */
    label: string;
}
/**
 * Run a provider request under the shared timeout and error mapping.
 *
 * `request` receives the combined abort signal and should perform the fetch and
 * read the body. A `ProviderRequestError` thrown inside passes through
 * untouched; a timeout or abort becomes `504 "<label> request timed out"`; any
 * other failure becomes `502 "<label> request failed[: <message>]"`. The
 * timeout is always cleaned up.
 */
export declare function runProviderRequest<T>(options: ProviderRequestOptions, request: (signal: AbortSignal) => Promise<T>): Promise<T>;
/**
 * Set defined query parameters on a URL.
 */
export declare function setSearchParams(url: URL, query: Record<string, string | undefined>): void;
/**
 * Read a bounded provider error response body as text.
 */
export declare function readProviderErrorTextBody(response: Response, fieldName: string, signal?: AbortSignal): Promise<string>;
/**
 * Read a `Retry-After` header as whole seconds from now: an integer delay
 * verbatim, an HTTP-date as the seconds until that instant (never negative).
 * Examples: `"73" => 73`; a date 90 s ahead `=> 90`; absent or unparseable
 * `=> undefined`.
 */
export declare function readRetryAfterSeconds(headers: Headers, now?: number): number | undefined;
/**
 * Attach a rate-limited response's `Retry-After` to its error details in the
 * shape Slack established, `details.retryAfterSeconds`, so every provider's
 * 429 (and 503) reaches the action envelope with the same pacing hint.
 * Other statuses, and responses without a usable header, return `details`
 * untouched; non-record details are kept under `body`.
 */
export declare function withRetryAfterSeconds(response: Response, details?: unknown): unknown;
/** Attach a resolved retry delay in seconds, preserving the provider's error details. */
export declare function createProviderRetryDetails(details: unknown, retryAfterSeconds: number | undefined): unknown;
/**
 * Read a JSON provider response or raise a structured provider request error.
 */
export declare function readProviderJson<T>(response: Response, source: string): Promise<T>;
/** Read a bounded error payload, preserving plain text and cancellation. */
export declare function readProviderErrorBody(response: Response, source: string, signal?: AbortSignal): Promise<unknown>;
export interface ReadProviderJsonBodyOptions {
    emptyBody: unknown;
    invalidJsonMessage: string;
    invalidJsonStatus?: number;
    invalidJsonFallback?: (text: string, error: unknown) => unknown;
    maxBytes?: number;
    trimEmptyBody?: boolean;
}
/**
 * Read a bounded provider response body as text.
 */
export declare function readProviderTextBody(response: Response, fieldName: string, maxBytes?: number, signal?: AbortSignal): Promise<string>;
/**
 * Read a bounded provider response body as JSON.
 */
export declare function readProviderJsonBody(response: Response, options: ReadProviderJsonBodyOptions): Promise<unknown>;
/**
 * Parse an already-read provider response body as JSON.
 */
export declare function parseProviderJsonBodyText(text: string, options: ReadProviderJsonBodyOptions): unknown;
/**
 * The action error code a provider request failure reports: the provider's own
 * code when it chose one, else one inferred from the upstream status. A
 * provider that needs to react to the classification, such as retrying a rate
 * limit, reads it here instead of re-deriving it from the status.
 */
export declare function providerRequestErrorCode(error: ProviderRequestError): ProviderErrorCode;
/**
 * Map provider runtime failures to the standard action execution result.
 */
export declare function toProviderExecutionError(error: unknown, fallbackMessage: string): ExecutionResult;
export {};
