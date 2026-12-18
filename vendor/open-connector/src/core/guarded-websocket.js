import { assertGuardedEgressUrl } from "./guarded-fetch.js";
const defaultConnectTimeoutMs = 15_000;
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
export async function openGuardedWebSocket(url, options = {}) {
    const createError = options.createError ?? ((message) => new TypeError(message));
    const createFailure = options.createFailure ?? ((_kind, message) => createError(message));
    const allowPrivateNetwork = typeof options.allowPrivateNetwork === "function"
        ? options.allowPrivateNetwork()
        : options.allowPrivateNetwork === true;
    const validated = await assertGuardedEgressUrl(toHttpEquivalent(url), {
        fieldName: options.fieldName ?? "WebSocket URL",
        createError,
        allowPrivateNetwork,
        lookup: options.skipDnsValidation ? null : options.lookup,
    });
    const constructor = options.webSocketConstructor ?? globalWebSocketConstructor();
    if (!constructor) {
        throw createFailure("unsupported", "WebSocket is unavailable in this runtime");
    }
    const target = `${validated.protocol === "https:" ? "wss:" : "ws:"}//${validated.host}${validated.pathname}${validated.search}`;
    return openSocket(constructor, target, options, createFailure);
}
function openSocket(constructor, target, options, createFailure) {
    return new Promise((resolve, reject) => {
        let socket;
        try {
            socket = new constructor(target, options.protocols);
        }
        catch (error) {
            reject(createFailure("connect", `WebSocket connection failed: ${describeError(error)}`));
            return;
        }
        let settled = false;
        const timer = globalThis.setTimeout(() => {
            fail(createFailure("timeout", "WebSocket connection timed out"));
        }, options.connectTimeoutMs ?? defaultConnectTimeoutMs);
        const onAbort = () => {
            fail(createFailure("timeout", "WebSocket connection was aborted"));
        };
        options.signal?.addEventListener("abort", onAbort, { once: true });
        function cleanup() {
            globalThis.clearTimeout(timer);
            options.signal?.removeEventListener("abort", onAbort);
        }
        function fail(error) {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            closeQuietly(socket);
            reject(error);
        }
        socket.addEventListener("open", () => {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            resolve(socket);
        });
        socket.addEventListener("error", () => {
            fail(createFailure("connect", "WebSocket connection failed"));
        });
        socket.addEventListener("close", () => {
            fail(createFailure("connect", "WebSocket closed before the connection opened"));
        });
        if (options.signal?.aborted) {
            onAbort();
        }
    });
}
/**
 * Map a `ws`/`wss` URL onto the `http`/`https` form the shared egress guard
 * validates. Anything else is passed through so the guard reports its own
 * scheme error rather than a rewritten one.
 */
function toHttpEquivalent(value) {
    if (/^wss:\/\//i.test(value)) {
        return `https://${value.slice("wss://".length)}`;
    }
    if (/^ws:\/\//i.test(value)) {
        return `http://${value.slice("ws://".length)}`;
    }
    return value;
}
function globalWebSocketConstructor() {
    const candidate = globalThis.WebSocket;
    // Node 22+ and workerd both expose a client constructor; the shapes differ in
    // details (listener overloads, close-frame handling) that WebSocketLike does
    // not depend on, so narrow structurally rather than to a lib-specific type.
    return typeof candidate === "function" ? candidate : undefined;
}
function closeQuietly(socket) {
    try {
        socket.close();
    }
    catch {
        // A socket that never opened may reject close(); the failure is already reported.
    }
}
function describeError(error) {
    return error instanceof Error ? error.message : "unknown error";
}
