import type { IOAuthClientStore, IOAuthCodeStore, IOAuthTokenStore, IOAuthSigningKeyStore } from "../storage/oauth-as-stores.ts";
import type { RuntimeTokenService, IRuntimeTokenStore } from "../storage/runtime-token-service.ts";
import type { CimdClient } from "./cimd-client.ts";
import type { OAuthServerConfig } from "./config.ts";
import { Hono } from "hono";
/**
 * Mount point for the Node authorization server. All endpoints under
 * `/oauth/mcp/*` and the well-known discovery paths self-enforce their own
 * authentication (admin consent, client credentials, or none by design); the
 * global auth middleware treats the `oauth` scope as public for exactly this
 * reason. `/mcp` and `/v1` are untouched.
 */
export interface OAuthRoutesOptions {
    config: OAuthServerConfig;
    adminToken?: string;
    clients: IOAuthClientStore;
    codes: IOAuthCodeStore;
    tokens: IOAuthTokenStore;
    keys: IOAuthSigningKeyStore;
    runtimeTokens: RuntimeTokenService;
    runtimeTokenStore: IRuntimeTokenStore;
    cimd?: CimdClient;
    /**
     * Opt-in trust for reverse-proxy forwarding headers when keying rate-limit
     * buckets. Default `false`: only the socket peer address is used, so a
     * caller cannot rotate its bucket by sending `x-forwarded-for`. Enable only
     * behind a proxy that overwrites these headers; otherwise callers can spoof
     * the key (and, worse, share one bucket behind a TLS-terminating proxy when
     * left disabled).
     */
    trustProxyHeaders?: boolean;
    /** Test seam; defaults to an in-memory fixed-window limiter. */
    rateLimiter?: RateLimiter;
}
/** Fixed-window in-memory limiter, keyed by bucket + client identity. */
export interface RateLimiter {
    take(bucket: string, key: string, limit: number, windowMs: number): boolean;
}
export declare class MemoryRateLimiter implements RateLimiter {
    private readonly windows;
    private nextSweepAt;
    private static readonly sweepIntervalMs;
    take(bucket: string, key: string, limit: number, windowMs: number): boolean;
}
export declare function createOAuthRoutes(options: OAuthRoutesOptions): Hono;
