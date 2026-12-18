import { optionalRecord, optionalString, requiredString } from "../core/cast.js";
import { assertPublicHttpUrl, readBoundedResponseBytes } from "../core/request.js";
import { basicAuthorizationHeader, createProviderTimeout, isAbortLikeError, providerFetch, ProviderDispatchRequestError, providerUserAgent, } from "../providers/provider-runtime.js";
const oauthTokenResponseMaxBytes = 1024 * 1024;
/**
 * A revocation is best effort and runs inside a disconnect the user is waiting
 * on, so it gets a short deadline rather than the provider request default.
 */
const oauthRevocationTimeoutMs = 5_000;
/** Longest `expires_in` we accept; anything larger overflows the ECMAScript `Date` range. */
const maxExpiresInSeconds = 100 * 365 * 24 * 60 * 60;
class OAuthTokenResponseSizeError extends Error {
}
/** Revoke using RFC 7009 or a provider's protocol, with one guarded transport and deadline. */
export async function requestTokenRevocation(input) {
    const url = assertPublicHttpUrl(String(input.revocationUrl), {
        fieldName: "OAuth revocation URL",
        createError: input.createError,
    });
    if (url.protocol !== "https:") {
        throw input.createError("OAuth revocation URL must use https.");
    }
    const request = "request" in input ? input.request : createRevocationRequest(input);
    const timeout = createProviderTimeout(input.signal, oauthRevocationTimeoutMs);
    let response;
    try {
        try {
            response = await (input.fetcher ?? providerFetch)(input.revocationUrl, {
                method: request.method ?? "POST",
                headers: request.headers,
                body: request.body,
                signal: timeout.signal,
                redirect: "manual",
            });
        }
        catch (error) {
            if (input.signal?.aborted)
                throw input.createError("OAuth token revocation was cancelled.");
            if (timeout.didTimeout() || isAbortLikeError(error)) {
                throw input.createError("OAuth token revocation timed out.");
            }
            // Network errors may echo the token or client secret supplied in the request.
            throw input.createError("OAuth token revocation request failed");
        }
        let revoked;
        try {
            // Redirects must not be accepted even by a provider-specific success predicate.
            const redirected = 300 <= response.status && response.status < 400;
            revoked = !redirected && (input.isRevoked ? await input.isRevoked(response) : response.ok);
        }
        catch {
            throw input.createError("OAuth token revocation response could not be read.");
        }
        if (revoked)
            return;
        let code;
        if (!("request" in input) && !response.bodyUsed) {
            try {
                const bytes = await readBoundedResponseBytes(response, {
                    maxBytes: oauthTokenResponseMaxBytes,
                    fieldName: "OAuth revocation response",
                    signal: timeout.signal,
                    createError: (message) => new OAuthTokenResponseSizeError(message),
                });
                code = optionalString(decodeTokenPayload(bytes).error);
            }
            catch {
                code = undefined;
            }
        }
        throw input.createError(`OAuth token revocation failed (HTTP ${response.status}${code ? `, ${code}` : ""}).`);
    }
    finally {
        if (response && !response.bodyUsed)
            await response.body?.cancel().catch(() => undefined);
        timeout.cleanup();
    }
}
function createRevocationRequest(input) {
    const fields = { token: input.token, token_type_hint: input.tokenTypeHint };
    const headers = {
        "accept": "application/json",
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": providerUserAgent,
    };
    if (input.clientId) {
        if (input.tokenEndpointAuthMethod === "client_secret_basic") {
            // The header carries the client's identity; the body does not repeat it.
            headers.authorization = basicAuthorizationHeader(`${encodeOAuthBasicCredential(input.clientId)}:${encodeOAuthBasicCredential(input.clientSecret ?? "")}`);
        }
        else {
            const clientIdField = input.tokenRequestFields?.clientId;
            if (clientIdField !== false) {
                fields[clientIdField ?? "client_id"] = input.clientId;
            }
            if (input.tokenEndpointAuthMethod === "client_secret_post" && input.clientSecret) {
                const clientSecretField = input.tokenRequestFields?.clientSecret;
                if (clientSecretField !== false) {
                    fields[clientSecretField ?? "client_secret"] = input.clientSecret;
                }
            }
        }
    }
    return { method: "POST", headers, body: new URLSearchParams(fields) };
}
/** Prefer the refresh token so the credential cannot mint another access token after revocation. */
export function selectOAuthRevocationToken(input) {
    if (input.refreshToken?.trim())
        return { token: input.refreshToken, token_type_hint: "refresh_token" };
    if (input.accessToken?.trim())
        return { token: input.accessToken, token_type_hint: "access_token" };
}
/** Read provider revocation evidence within the same byte budget as other OAuth responses. */
export async function readOAuthRevocationPayload(response) {
    const bytes = await readBoundedResponseBytes(response, {
        maxBytes: oauthTokenResponseMaxBytes,
        fieldName: "OAuth revocation response",
        createError: (message) => new OAuthTokenResponseSizeError(message),
    });
    try {
        return optionalRecord(JSON.parse(new TextDecoder().decode(bytes)));
    }
    catch (error) {
        if (error instanceof SyntaxError)
            return undefined;
        throw error;
    }
}
export async function requestAuthorizationCodeToken(input) {
    return requestToken({
        ...input,
        fields: createAuthorizationCodeFields(input),
    });
}
export async function requestRefreshToken(input) {
    return requestToken({
        ...input,
        fields: createRefreshTokenFields(input),
    });
}
async function requestToken(input) {
    const fields = { ...input.fields };
    const clientIdField = input.tokenRequestFields?.clientId;
    if (clientIdField !== false) {
        fields[clientIdField ?? "client_id"] = input.clientId;
    }
    const headers = {
        "accept": "application/json",
        "user-agent": providerUserAgent,
    };
    let body;
    if (input.tokenEndpointAuthMethod === "client_secret_basic") {
        headers.authorization = basicAuthorizationHeader(`${encodeOAuthBasicCredential(input.clientId)}:${encodeOAuthBasicCredential(input.clientSecret)}`);
    }
    else if (input.tokenEndpointAuthMethod === "client_secret_post") {
        const clientSecretField = input.tokenRequestFields?.clientSecret;
        if (clientSecretField !== false) {
            fields[clientSecretField ?? "client_secret"] = input.clientSecret;
        }
    }
    if (input.tokenRequestFormat === "json") {
        headers["content-type"] = "application/json";
        body = JSON.stringify(fields);
    }
    else {
        headers["content-type"] = "application/x-www-form-urlencoded";
        body = new URLSearchParams(fields);
    }
    const timeout = createProviderTimeout(input.signal);
    let response;
    try {
        response = await providerFetch(input.tokenUrl, {
            method: "POST",
            headers,
            body,
            signal: timeout.signal,
            // Workers has no "error" redirect mode; "manual" surfaces any 3xx as a
            // non-ok response, which the check below rejects. Same intent as "error"
            // (never follow a redirect from the token endpoint), edge-compatible.
            redirect: "manual",
        });
    }
    catch (error) {
        timeout.cleanup();
        if (error instanceof ProviderDispatchRequestError)
            throw error;
        if (input.signal?.aborted) {
            throw input.createError("OAuth token request was cancelled.");
        }
        if (timeout.didTimeout() || isAbortLikeError(error)) {
            throw input.createError("OAuth token request timed out.");
        }
        // A rejected fetch has no HTTP response to inspect, but the request may
        // still have reached the provider before the connection failed.
        throw input.createError(`OAuth token request failed without an HTTP response: ${describeCause(error)}`);
    }
    try {
        const bytes = await readTokenResponseBytes(response, input.createError);
        const rawPayload = decodeTokenPayload(bytes);
        const payload = unwrapTokenPayload(rawPayload, input.responseEnvelope);
        if (!response.ok || optionalString(payload.error) || !isEnvelopeSuccess(rawPayload, input.responseEnvelope)) {
            const providerMessage = readTokenErrorMessage(rawPayload, payload, input.responseEnvelope);
            const bodyDescription = bytes.byteLength === 0 ? "empty body" : "unrecognized response body";
            throw input.createError(providerMessage ??
                // Token endpoints and intermediaries can echo request credentials. Keep
                // arbitrary response bytes out of the public error while distinguishing
                // an empty body from a non-conforming one.
                `OAuth token request failed (HTTP ${response.status}, ${bodyDescription}).`, { status: response.status, errorCode: optionalString(payload.error) ?? optionalString(rawPayload.error) });
        }
        const accessToken = requiredString(payload.access_token ?? payload.token, "access_token", input.createError);
        const tokenType = canonicalTokenType(optionalString(payload.token_type));
        return {
            accessToken,
            tokenType,
            refreshToken: optionalString(payload.refresh_token),
            expiresAt: expiresAtFromLifetime(payload.expires_in),
            metadata: createTokenMetadata(payload),
        };
    }
    finally {
        timeout.cleanup();
    }
}
/** Read a bounded token response and map body-stream failures to a safe OAuth error. */
async function readTokenResponseBytes(response, createError) {
    try {
        return await readBoundedResponseBytes(response, {
            maxBytes: oauthTokenResponseMaxBytes,
            fieldName: "OAuth token response",
            createError: (message) => new OAuthTokenResponseSizeError(message),
        });
    }
    catch (error) {
        if (error instanceof OAuthTokenResponseSizeError) {
            throw createError(error.message);
        }
        throw createError(`OAuth token request failed (HTTP ${response.status}, response body could not be read).`);
    }
}
/** Decode a JSON object body, or `{}` for an empty, non-JSON, or non-object one. */
function decodeTokenPayload(bytes) {
    if (bytes.byteLength === 0) {
        return {};
    }
    try {
        const payload = JSON.parse(new TextDecoder().decode(bytes));
        return typeof payload === "object" && payload != null && !Array.isArray(payload)
            ? payload
            : {};
    }
    catch {
        return {};
    }
}
/**
 * Describe a transport-level failure: the error name, its message, and the
 * platform `cause.code` (`ENOTFOUND`, `ECONNREFUSED`, `CERT_HAS_EXPIRED`, ...),
 * which is usually the part that identifies the failure.
 */
export function describeCause(error) {
    if (!(error instanceof Error)) {
        return String(error);
    }
    const code = optionalString(optionalRecord(error.cause)?.code);
    const suffix = code ? ` (cause: ${code})` : "";
    // A plain `Error` name adds nothing; a subclass name (TypeError, TimeoutError,
    // AbortError) is often the only thing distinguishing the failure.
    const prefix = error.name === "Error" || error.name === "" ? "" : `${error.name}: `;
    return `${prefix}${error.message}${suffix}`;
}
function canonicalTokenType(value) {
    if (value === undefined || value.toLowerCase() === "bearer") {
        return "Bearer";
    }
    return value;
}
function createTokenMetadata(payload) {
    const metadata = {};
    for (const [key, value] of Object.entries(payload)) {
        if (!isSensitiveTokenResponseField(key)) {
            metadata[key] = value;
        }
    }
    metadata.rawTokenType = payload.token_type;
    return metadata;
}
/**
 * Build the absolute expiry for an OAuth `expires_in` lifetime, or undefined when
 * the provider did not report a usable one.
 */
export function expiresAtFromLifetime(value) {
    const seconds = readExpiresInSeconds(value);
    return seconds === undefined ? undefined : new Date(Date.now() + seconds * 1000).toISOString();
}
/**
 * Parse OAuth `expires_in` lifetimes. Providers commonly return a JSON number,
 * but some return the same value as a string, which used to be dropped so the
 * credential never carried an `expiresAt` and was never proactively refreshed.
 *
 * Non-positive and absurd lifetimes are reported as missing instead. A provider
 * that answers `0` almost always means "no expiry known", not "this token is
 * already dead": honouring it literally would make every request refresh (or,
 * without a refresh token, fail) right after a successful connect. Values past
 * `maxExpiresInSeconds` would overflow `new Date(...).toISOString()` into a
 * `RangeError` that escapes the OAuth error wrapper.
 */
function readExpiresInSeconds(value) {
    const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
    return Number.isFinite(parsed) && parsed > 0 && parsed <= maxExpiresInSeconds ? parsed : undefined;
}
function isSensitiveTokenResponseField(key) {
    const normalized = key.replaceAll("_", "").replaceAll("-", "").toLowerCase();
    return ["accesstoken", "refreshtoken", "idtoken", "token", "clientsecret", "secret"].includes(normalized);
}
function encodeOAuthBasicCredential(value) {
    return new URLSearchParams({ value }).toString().slice("value=".length);
}
function createAuthorizationCodeFields(input) {
    const fields = {};
    const fieldMap = input.tokenRequestFields;
    setMappedField(fields, fieldMap?.authorizationCode?.grantType ?? fieldMap?.grantType, "grant_type", "authorization_code");
    setMappedField(fields, fieldMap?.authorizationCode?.code ?? fieldMap?.code, "code", input.code);
    setMappedField(fields, fieldMap?.authorizationCode?.redirectUri ?? fieldMap?.redirectUri, "redirect_uri", input.redirectUri);
    const stateField = fieldMap?.authorizationCode?.state;
    if (input.state !== undefined && stateField !== undefined) {
        setMappedField(fields, stateField, "state", input.state);
    }
    return {
        ...fields,
        ...(input.extraFields ?? {}),
    };
}
function createRefreshTokenFields(input) {
    const fields = {};
    const fieldMap = input.tokenRequestFields;
    setMappedField(fields, fieldMap?.refresh?.grantType ?? fieldMap?.grantType, "grant_type", "refresh_token");
    setMappedField(fields, fieldMap?.refresh?.refreshToken ?? fieldMap?.refreshToken, "refresh_token", input.refreshToken);
    return {
        ...fields,
        ...(input.extraFields ?? {}),
    };
}
function setMappedField(fields, fieldName, defaultFieldName, value) {
    if (fieldName !== false) {
        fields[fieldName ?? defaultFieldName] = value;
    }
}
function unwrapTokenPayload(payload, envelope) {
    if (!envelope) {
        return payload;
    }
    const nested = payload[envelope.dataField];
    return typeof nested === "object" && nested != null && !Array.isArray(nested)
        ? nested
        : {};
}
function isEnvelopeSuccess(payload, envelope) {
    if (!envelope?.codeField) {
        return true;
    }
    return payload[envelope.codeField] === (envelope.successCode ?? 0);
}
function readTokenErrorMessage(rawPayload, payload, envelope) {
    return (optionalString(rawPayload.error_description) ??
        optionalString(payload.error_description) ??
        optionalString(envelope?.messageField ? rawPayload[envelope.messageField] : undefined) ??
        optionalString(rawPayload.error) ??
        optionalString(payload.error));
}
