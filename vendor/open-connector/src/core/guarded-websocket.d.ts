import type { GuardedFetchDnsLookup } from "./guarded-fetch.ts";
/** Payload delivered by a WebSocket `message` event. */
export interface WebSocketMessageEvent {
    data: unknown;
}
/** Detail delivered by a WebSocket `close` event. */
export interface WebSocketCloseEvent {
    code?: number;
    reason?: string;
}
/**
 * Structural view of a client WebSocket, covering only what provider egress
 * uses. Declared locally because `src` builds without the DOM lib, and because
 * the Node and workerd globals differ in details this layer does not depend on.
 */
export interface WebSocketLike {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: "open", listener: () => void): void;
    addEventListener(type: "message", listener: (event: WebSocketMessageEvent) => void): void;
    addEventListener(type: "error", listener: (event: unknown) => void): void;
    addEventListener(type: "close", listener: (event: WebSocketCloseEvent) => void): void;
}
/** Constructor shape used to open a client WebSocket. */
export type WebSocketConstructor = new (url: string, protocols?: string | string[]) => WebSocketLike;
/**
 * Why {@link openGuardedWebSocket} failed after the URL passed the egress guard.
 *
 * - `unsupported`: the runtime has no client WebSocket constructor.
 * - `connect`: the handshake failed or the peer closed before the socket opened.
 * - `timeout`: the connection did not open within the deadline, or was aborted.
 */
export type GuardedWebSocketFailure = "unsupported" | "connect" | "timeout";
export interface GuardedWebSocketOptions {
    /**
     * Allow RFC 1918, shared-address-space, and private targets while retaining
     * reserved/loopback/link-local/metadata guards. A function is re-evaluated on
     * every call so deployment flags configured after module load are honored.
     */
    allowPrivateNetwork?: boolean | (() => boolean);
    /** Error factory for egress guard violations. Defaults to TypeError. */
    createError?: (message: string) => Error;
    /** Error factory for runtime failures. Defaults to {@link GuardedWebSocketOptions.createError}. */
    createFailure?: (kind: GuardedWebSocketFailure, message: string) => Error;
    /**
     * DNS lookup override: `null` disables resolved-address validation for this
     * connection, `undefined` uses the module default (`node:dns` when available).
     */
    lookup?: GuardedFetchDnsLookup | null;
    /**
     * Skip the DNS resolved-address check (the URL literal guard still runs).
     * Only safe when the host is a hardcoded literal fully controlled by the code,
     * never when it comes from credential or user input.
     */
    skipDnsValidation?: boolean;
    /** Deadline for the opening handshake. Defaults to 15s. */
    connectTimeoutMs?: number;
    /** Abort the pending connection. */
    signal?: AbortSignal;
    /** Field name used in guard violation messages. Defaults to `"WebSocket URL"`. */
    fieldName?: string;
    /** Constructor override, for tests. Defaults to `globalThis.WebSocket`. */
    webSocketConstructor?: WebSocketConstructor;
    /** WebSocket subprotocols offered during the opening handshake. */
    protocols?: string | string[];
}
/**
 * Open a client WebSocket to a user- or credential-supplied host under the same
 * SSRF policy as guarded provider fetches.
 *
 * The target is validated with {@link assertGuardedEgressUrl} — literal
 * hostname/IP checks plus DNS resolved-address checks — before the socket is
 * constructed, so a name that resolves into loopback, link-local, cloud
 * metadata, or (unless opted in) private ranges is rejected without a
 * connection attempt. `ws://` and `wss://` inputs are validated as their
 * `http://` / `https://` equivalents; the socket then connects to the
 * normalized `ws` form of the validated URL.
 *
 * Two limits are inherent to the transport rather than to this wrapper, and
 * match what {@link createGuardedFetch} can offer:
 *
 * - The constructor re-resolves the hostname itself, so a low-TTL rebinding
 *   record can still move the connection after validation. Pinning a resolved
 *   address is not expressible over the WebSocket API.
 * - Redirects are not part of the WebSocket handshake, so there is no
 *   per-hop revalidation to perform.
 *
 * Resolves once the socket is open. The returned socket has no listeners
 * attached beyond the ones used for the handshake, and those are inert after
 * this promise settles: the caller owns `message`/`error`/`close` handling and
 * must close the socket when finished.
 */
export declare function openGuardedWebSocket(url: string, options?: GuardedWebSocketOptions): Promise<WebSocketLike>;
