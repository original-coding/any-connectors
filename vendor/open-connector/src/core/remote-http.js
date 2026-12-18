import { isAbortLikeError } from "../providers/provider-runtime.js";
import { optionalRecord } from "./cast.js";
import { createGuardedFetch } from "./guarded-fetch.js";
import { assertPublicHttpUrl, readBoundedResponseBytes } from "./request.js";
export class RemoteHttpError extends Error {
    kind;
    constructor(kind, message) {
        super(message);
        this.kind = kind;
    }
}
/** Keep the request budget active through response consumption; never follow redirects with a service key. */
export async function requestRemote(options, consume) {
    const url = assertPublicHttpUrl(String(options.url), {
        fieldName: `${options.label} URL`,
        createError: (message) => new RemoteHttpError("invalid_url", message),
    });
    if (options.requireHttps !== false && url.protocol !== "https:") {
        throw new RemoteHttpError("invalid_url", `${options.label} requires HTTPS.`);
    }
    if (url.username || url.password || url.hash) {
        throw new RemoteHttpError("invalid_url", `${options.label} does not allow URL credentials or fragments.`);
    }
    const signals = [
        options.init?.signal,
        options.timeoutMs === undefined ? undefined : AbortSignal.timeout(options.timeoutMs),
    ].filter((signal) => signal != null);
    const signal = signals.length ? AbortSignal.any(signals) : undefined;
    signal?.throwIfAborted();
    const guardOptions = {
        fetch: options.fetcher,
        allowTrustedHosts: options.allowTrustedHosts ?? false,
        createError: (message) => new RemoteHttpError("invalid_url", message),
        createResolutionError: (message) => new RemoteHttpError("dns", message),
    };
    const run = async () => {
        let response;
        try {
            response = await createGuardedFetch(guardOptions)(url, { ...options.init, redirect: "manual", signal });
        }
        catch (error) {
            signal?.throwIfAborted();
            if (error instanceof RemoteHttpError || isAbortLikeError(error))
                throw error;
            throw new RemoteHttpError("network", `${options.label} request failed.`);
        }
        try {
            signal?.throwIfAborted();
            if (response.status >= 300 && response.status < 400) {
                throw new RemoteHttpError("redirect", `${options.label} redirects are not allowed.`);
            }
            return await consume(response, signal);
        }
        finally {
            if (!response.bodyUsed)
                void response.body?.cancel().catch(() => undefined);
        }
    };
    if (!signal)
        return run();
    let abort = () => undefined;
    const aborted = new Promise((_resolve, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
    });
    try {
        return await Promise.race([run(), aborted]);
    }
    finally {
        signal.removeEventListener("abort", abort);
    }
}
/** Limits decoded transport bytes, including chunked and error responses, without exposing raw JSON errors. */
export async function readRemoteJson(response, options) {
    let bytes;
    try {
        bytes = await readBoundedResponseBytes(response, {
            maxBytes: options.maxBytes,
            fieldName: options.label,
            signal: options.signal,
            createError: (message) => new RemoteHttpError("too_large", message),
        });
    }
    catch (error) {
        options.signal?.throwIfAborted();
        if (error instanceof RemoteHttpError || isAbortLikeError(error))
            throw error;
        throw new RemoteHttpError("network", `${options.label} could not be read.`);
    }
    try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    }
    catch {
        throw new RemoteHttpError("invalid_json", `${options.label} is not valid JSON.`);
    }
}
export function isSuccessEnvelope(value) {
    const record = optionalRecord(value);
    return record?.success === true && "data" in record;
}
export function isFailureEnvelope(value) {
    const record = optionalRecord(value);
    return record?.success === false && typeof record.message === "string" && typeof record.errorCode === "string";
}
