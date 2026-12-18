import { optionalRecord, optionalString } from "../core/cast.js";
import { queryParams } from "../core/request.js";
import { isAbortLikeError, isAbortSignalError, providerUserAgent, ProviderRequestError } from "./provider-runtime.js";
export async function requestJson(input) {
    let response;
    let payload;
    try {
        response = await input.fetcher(buildJsonRequestUrl(input.baseUrl, input.path, input.query), {
            method: input.method ?? (input.body === undefined ? "GET" : "POST"),
            headers: buildJsonRequestHeaders(input.headers, input.body),
            body: input.body === undefined ? undefined : JSON.stringify(input.body),
            signal: input.signal,
        });
        if (!response.ok && input.readError) {
            throw await input.readError(response, input.phase ?? "execute", input.signal);
        }
        payload = await readJsonResponse(response, input.providerName);
    }
    catch (error) {
        if (error instanceof ProviderRequestError) {
            throw error;
        }
        if (isAbortLikeError(error) || isAbortSignalError(input.signal, error)) {
            throw new ProviderRequestError(504, `${input.providerName} request timed out`);
        }
        throw new ProviderRequestError(502, error instanceof Error
            ? `${input.providerName} request failed: ${error.message}`
            : `${input.providerName} request failed`);
    }
    if (!response.ok) {
        throw createJsonRequestError(input.providerName, response.status, payload, input.phase ?? "execute");
    }
    return payload;
}
export function objectPayload(payload, fieldName) {
    const record = optionalRecord(payload);
    if (record) {
        return record;
    }
    throw new ProviderRequestError(502, `${fieldName} returned a non-object payload`, payload);
}
export function arrayPayload(payload, fieldName) {
    if (Array.isArray(payload)) {
        return payload;
    }
    throw new ProviderRequestError(502, `${fieldName} returned a non-array payload`, payload);
}
export function firstString(input, keys) {
    if (!input) {
        return undefined;
    }
    for (const key of keys) {
        const value = optionalString(input[key]);
        if (value) {
            return value;
        }
    }
    return undefined;
}
export function definedBody(input) {
    return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
function buildJsonRequestUrl(baseUrl, path, query = {}) {
    const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
    const url = new URL(normalizedPath, normalizedBase);
    for (const [key, value] of Object.entries(queryParams(query))) {
        url.searchParams.set(key, value);
    }
    return url.toString();
}
function buildJsonRequestHeaders(headers = {}, body) {
    const output = {
        "accept": "application/json",
        "user-agent": providerUserAgent,
        ...headers,
    };
    if (body !== undefined && !hasHeader(output, "content-type")) {
        output["content-type"] = "application/json";
    }
    return output;
}
function hasHeader(headers, name) {
    const normalized = name.toLowerCase();
    return Object.keys(headers).some((key) => key.toLowerCase() === normalized);
}
async function readJsonResponse(response, providerName) {
    const text = await response.text();
    if (!text.trim()) {
        return null;
    }
    try {
        return JSON.parse(text);
    }
    catch {
        throw new ProviderRequestError(502, `${providerName} returned invalid JSON`);
    }
}
export function createJsonRequestError(providerName, status, payload, phase) {
    const message = extractProviderErrorMessage(payload) ?? `${providerName} request failed with HTTP ${status}`;
    if (status === 429) {
        return new ProviderRequestError(429, message, payload);
    }
    if (phase === "validate" && (status === 401 || status === 403)) {
        return new ProviderRequestError(400, message, payload);
    }
    if (status === 400 || status === 404 || status === 422) {
        return new ProviderRequestError(400, message, payload);
    }
    return new ProviderRequestError(status || 502, message, payload);
}
function extractProviderErrorMessage(payload) {
    if (typeof payload === "string" && payload.trim()) {
        return payload;
    }
    const record = optionalRecord(payload);
    if (!record) {
        return undefined;
    }
    return (optionalString(record.message) ??
        optionalString(record.Message) ??
        optionalString(record.error) ??
        optionalString(record.Error) ??
        optionalString(record.detail) ??
        optionalString(record.Detail) ??
        optionalString(record.title) ??
        optionalString(record.Title));
}
