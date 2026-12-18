import type { RuntimeLogger } from "../../core/types.ts";
import type { OAuthClientMetadata } from "./client-metadata.ts";
interface CacheEntry {
    metadata: OAuthClientMetadata;
    expiresAt: number;
}
export declare class CimdError extends Error {
    readonly code: "invalid_client_metadata" | "invalid_client" | "access_denied";
    constructor(code: "invalid_client_metadata" | "invalid_client" | "access_denied", message: string);
}
interface CimdClientOptions {
    logger?: RuntimeLogger;
    cache?: Map<string, CacheEntry>;
    fetch?: typeof fetch;
    now?: () => number;
}
export declare class CimdClient {
    private readonly cache;
    private readonly fetcher;
    private readonly logger?;
    private readonly now;
    constructor(options?: CimdClientOptions);
    /**
     * Fetch (or reuse a cached) metadata document for one CIMD client_id.
     * Cache entries live one hour; a failed revalidation keeps serving the last
     * good document until its entry expires, so a flapping host cannot lock an
     * already-authorized client out mid-flow.
     */
    resolve(clientId: string): Promise<OAuthClientMetadata>;
}
export {};
