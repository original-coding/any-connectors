export type RemoteHttpFailure = "invalid_url" | "dns" | "redirect" | "network" | "invalid_json" | "too_large";
export declare class RemoteHttpError extends Error {
    readonly kind: RemoteHttpFailure;
    constructor(kind: RemoteHttpFailure, message: string);
}
interface RemoteHttpOptions {
    url: string | URL;
    label: string;
    init?: RequestInit;
    timeoutMs?: number;
    fetcher?: typeof fetch;
    requireHttps?: boolean;
    allowTrustedHosts?: boolean;
}
interface RemoteJsonOptions {
    label: string;
    maxBytes: number;
    signal?: AbortSignal;
}
/** Keep the request budget active through response consumption; never follow redirects with a service key. */
export declare function requestRemote<T>(options: RemoteHttpOptions, consume: (response: Response, signal: AbortSignal | undefined) => Promise<T>): Promise<T>;
/** Limits decoded transport bytes, including chunked and error responses, without exposing raw JSON errors. */
export declare function readRemoteJson(response: Response, options: RemoteJsonOptions): Promise<unknown>;
export declare function isSuccessEnvelope(value: unknown): value is {
    success: true;
    data: unknown;
};
export declare function isFailureEnvelope(value: unknown): value is {
    success: false;
    message: string;
    errorCode: string;
    data: unknown;
};
export {};
