import type { GuardedHttpDispatcher } from "./provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "./provider-network-policy.ts";
/**
 * Single resolved address returned by a DNS lookup, mirroring the shape of
 * `node:dns` `lookup(hostname, { all: true })` entries.
 */
export interface ResolvedAddress {
    address: string;
    family: number;
}
/**
 * DNS resolver used to validate the addresses a hostname resolves to before a
 * request is issued.
 */
export type GuardedFetchDnsLookup = (hostname: string) => Promise<ResolvedAddress[]>;
export interface GuardedFetchOptions {
    /** Bind runtime policy; private targets still require the transport's allowPrivateNetwork opt-in. */
    network?: ProviderNetworkPolicy;
    /** Optional dispatcher at the screened raw-transport seam; every redirect hop passes through it. */
    dispatchAttempt?: GuardedHttpDispatcher;
    /**
     * Base transport issuing the actual requests. Defaults to the global fetch,
     * resolved per call so test stubs installed later still apply.
     */
    fetch?: typeof fetch;
    /**
     * Allow RFC 1918, shared-address-space, and private targets for this fetch
     * while retaining reserved/loopback/link-local/metadata guards. A function is
     * re-evaluated on every request so deployment flags configured after module
     * load are honored.
     */
    allowPrivateNetwork?: boolean | (() => boolean);
    /** Allow loopback targets (127/8, ::1, localhost) for this fetch. */
    allowLoopback?: boolean | (() => boolean);
    /** Whether deployment trusted hosts may bypass private DNS answers. Defaults to true. */
    allowTrustedHosts?: boolean;
    /** Error factory for guard violations. Defaults to TypeError. */
    createError?: (message: string) => Error;
    /** Error factory for DNS lookup failures. Defaults to createError. */
    createResolutionError?: (message: string) => Error;
    /** Maximum redirect hops followed before the request fails. */
    maxRedirects?: number;
    /**
     * DNS lookup override: `null` disables resolved-address validation for this
     * fetch, `undefined` uses the module default (`node:dns` when available).
     */
    lookup?: GuardedFetchDnsLookup | null;
    /**
     * Skip the DNS resolved-address check (the URL and redirect-`Location` guards
     * still run). Only safe when the request host is fixed/code-controlled, never
     * derived from user or credential input — there the check is redundant and
     * only adds a per-request lookup. On by default.
     */
    skipDnsValidation?: boolean;
    /**
     * Additional credential-bearing headers to drop when a redirect crosses
     * origins. Kept for compatibility with callers that name their auth header
     * explicitly; it is now a no-op, because a cross-origin hop already drops
     * every header outside this module's cross-origin safe list.
     */
    additionalSensitiveHeaders?: readonly string[];
    /** Transform errors thrown by the underlying transport before they escape the guarded fetch. */
    mapTransportError?: (error: unknown) => unknown;
}
/**
 * The only request headers kept when a redirect crosses origins; every other
 * header is dropped before the next hop is issued.
 *
 * This is deny-by-default on purpose. The previous rule dropped names on an
 * explicit credential list, which silently forwarded any provider credential
 * whose header name nobody had added to it, and provider egress here sends over
 * a hundred distinct custom auth header names. A redirect target is a different
 * party from the one the credential was issued for, so the safe direction is to
 * keep only headers whose value is fixed by the request itself and cannot carry
 * a secret:
 *
 * - content negotiation and client hints: `accept`, `accept-charset`,
 *   `accept-encoding`, `accept-language`, `dnt`.
 * - body descriptors: `content-type`, `content-length`, `content-language`,
 *   `content-encoding`, `content-range`, `content-disposition`, `content-md5`.
 *   They must survive a 307/308 hop or the replayed body arrives undescribed.
 *   `content-range` earns its place twice over: a chunked upload that loses it
 *   reaches the target as a well-formed full object instead of failing loudly.
 *   Every value here is fixed by the body already being sent - a media type, a
 *   length, a byte range, a file name, a digest - so none can carry a secret.
 * - caching, conditional and partial fetching: `cache-control`, `range`,
 *   `if-match`, `if-none-match`, `if-modified-since`, `if-unmodified-since`.
 *   Their values are directives, byte offsets, dates, and ETags the target
 *   itself issued. `range` matters because a download handed off to a CDN is
 *   the common cross-origin hop.
 * - request identity for logs, tracing and replay safety: `user-agent`,
 *   `idempotency-key`, `x-request-id`, `x-correlation-id`, `x-trace`. They name
 *   a request; they grant nothing.
 *
 * `referer` and `content-location` are deliberately absent: both carry a URL,
 * and many providers here authenticate by putting the key in the query string,
 * so forwarding either would leak the credential this rule exists to hold back.
 * That is also why browsers downgrade `referer` cross-origin. `content-location`
 * appears in the POST-to-GET body-header list below because the fetch spec drops
 * it there, not because it survives an origin change; nothing in this repo sets
 * it. A provider that legitimately redirects cross-origin and needs some other
 * header gets a 4xx from the target, never a leak; add the header here once such
 * a case is proven.
 *
 * Exported read-only so the tests can pin the list itself: widening it is the
 * one edit that silently re-opens this hole, so the suite makes it an explicit
 * two-place change.
 */
export declare const crossOriginSafeHeaders: ReadonlySet<string>;
/**
 * Override the module-default DNS lookup used by guarded fetches that do not
 * set their own `lookup` option: a function replaces it, `null` disables
 * resolved-address validation, and `undefined` restores the automatic
 * `node:dns` default. Tests use `null` so unit suites never touch real DNS.
 */
export declare function setDefaultGuardedFetchDnsLookup(lookup: GuardedFetchDnsLookup | null | undefined): void;
/**
 * Return the raw transport behind a fetch produced by {@link createGuardedFetch}
 * (undefined when it wraps the global fetch), or the input itself when it is
 * not guarded. Lets callers re-wrap with a different policy without stacking
 * two guards, e.g. Dokploy re-guarding a shared fetcher with its
 * private-network opt-in.
 */
export declare function unwrapGuardedFetch(fetcher: typeof fetch | undefined): typeof fetch | undefined;
/**
 * Return the runtime network policy explicitly bound to a guarded fetch. A
 * caller replacing the base transport passes it on as `network`, because the
 * policy is otherwise read from the fetch being wrapped and a fresh transport
 * carries none.
 */
export declare function readGuardedFetchNetworkPolicy(fetcher: typeof fetch): ProviderNetworkPolicy | undefined;
/**
 * Create a fetch-compatible function that enforces the shared SSRF policy on
 * every network hop instead of only on the caller-supplied URL:
 *
 * - The request URL and every redirect `Location` are validated with
 *   {@link assertPublicHttpUrl}, so a public URL cannot redirect provider
 *   egress into loopback/link-local/metadata/private targets.
 * - Redirects are followed manually (bounded by `maxRedirects`) with
 *   spec-equivalent method/body rewrites, and credential-bearing headers are
 *   dropped on cross-origin hops.
 * - When a DNS lookup is available, hostnames are resolved before each hop and
 *   requests to names resolving to blocked addresses are rejected, closing the
 *   static DNS name→private-IP bypass. Lookup failures fail closed (the request
 *   is rejected) so a forced-failure or split resolver cannot skip address
 *   validation. (True time-of-check/time-of-use DNS rebinding with low-TTL
 *   records remains possible because the transport re-resolves; full connection
 *   pinning is not expressible over the fetch API.) The default lookup uses
 *   `node:dns`, which
 *   Cloudflare Workers also provides under `nodejs_compat` (resolving over DoH),
 *   so this layer applies there too. Only on a runtime without `node:dns` does it
 *   degrade to a no-op, leaving the URL-literal and redirect-`Location` checks.
 *
 * Callers that pass `redirect: "manual"` keep native semantics: the first
 * response, including an unfollowed 3xx, is returned after the initial URL and
 * its resolved addresses are validated, so the caller's `!response.ok` check
 * rejects a redirect. Use "manual" rather than `redirect: "error"` to refuse
 * redirects: Cloudflare Workers does not implement "error" and throws
 * `TypeError: Invalid redirect value` before sending the request.
 */
export declare function createGuardedFetch(options?: GuardedFetchOptions): typeof fetch;
export interface GuardedEgressUrlOptions {
    allowTrustedHosts?: boolean;
    /** Field name used in guard violation messages, e.g. `"request URL"`. */
    fieldName: string;
    /** Error factory for guard violations. */
    createError: (message: string) => Error;
    /** Error factory for DNS resolution failures. Defaults to {@link createError}. */
    createResolutionError?: (message: string) => Error;
    /** Allow RFC 1918 and other private targets while retaining reserved-target guards. */
    allowPrivateNetwork?: boolean;
    /** Allow loopback targets (127/8, ::1, localhost). */
    allowLoopback?: boolean;
    /**
     * DNS lookup used to validate resolved addresses: `null` disables the check,
     * `undefined` uses the module default (`node:dns` where available).
     */
    lookup?: GuardedFetchDnsLookup | null;
}
/** Normalized URL and DNS answers accepted by the shared provider egress policy. */
export interface GuardedEgressTarget {
    url: URL;
    addresses: ResolvedAddress[];
}
/**
 * Apply the shared SSRF egress policy to one URL: validate the literal with
 * {@link assertPublicHttpUrl}, then validate the addresses its hostname
 * resolves to, and return the normalized URL.
 *
 * This is the single hop check behind {@link createGuardedFetch} (which applies
 * it to the request URL and every redirect `Location`). It is exported so
 * non-fetch egress transports that cannot reuse the fetch wrapper — currently
 * {@link ../core/guarded-websocket.ts openGuardedWebSocket} — enforce exactly
 * the same policy instead of growing a second, drifting implementation.
 */
export declare function assertGuardedEgressUrl(value: string, options: GuardedEgressUrlOptions): Promise<URL>;
/**
 * Apply the shared SSRF policy and return the screened DNS results for a
 * transport that must pin the connection without resolving the hostname again.
 */
export declare function resolveGuardedEgressTarget(value: string, options: GuardedEgressUrlOptions): Promise<GuardedEgressTarget>;
