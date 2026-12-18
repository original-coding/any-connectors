import { createHash } from "node:crypto";
import { objectArray, optionalRecord, optionalString } from "../../core/cast.js";
import { createProviderTimeout, providerInputError, ProviderRequestError, providerUserAgent, } from "../provider-runtime.js";
const wecomBotApiBaseUrl = "https://qyapi.weixin.qq.com";
const wecomBotWebhookPath = "/cgi-bin/webhook/send";
const wecomBotValidationSuccessCodes = new Set([0, 40008, 40058, 93017]);
const utf8Encoder = new TextEncoder();
export const wecomBotActionHandlers = {
    send_text_message(input, context) {
        const content = requireUtf8Content(input.content, "content", 2048);
        return sendWecomBotMessage(withoutUndefined({
            msgtype: "text",
            text: withoutUndefined({
                content,
                mentioned_list: Array.isArray(input.mentionedList) ? input.mentionedList : undefined,
                mentioned_mobile_list: Array.isArray(input.mentionedMobileList) ? input.mentionedMobileList : undefined,
            }),
        }), context);
    },
    send_markdown_message(input, context) {
        const content = requireUtf8Content(input.content, "content", 4096);
        return sendWecomBotMessage({
            msgtype: "markdown",
            markdown: { content },
        }, context);
    },
    send_markdown_v2_message(input, context) {
        const content = requireUtf8Content(input.content, "content", 4096);
        return sendWecomBotMessage({
            msgtype: "markdown_v2",
            markdown_v2: { content },
        }, context);
    },
    send_image_message(input, context) {
        return sendWecomBotMessage({
            msgtype: "image",
            image: {
                base64: String(input.base64),
                md5: String(input.md5),
            },
        }, context);
    },
    send_news_message(input, context) {
        return sendWecomBotMessage({
            msgtype: "news",
            news: {
                articles: objectArray(input.articles, "articles", providerInputError),
            },
        }, context);
    },
};
export async function validateWecomBotCredential(apiKeyInput, fetcher, signal) {
    const apiKey = normalizeWecomBotApiKey(apiKeyInput);
    const probe = await requestWecomBot({
        apiKey,
        payload: {},
        fetcher,
        signal,
    });
    if (!isSuccessfulWecomBotValidationProbe(probe))
        throw normalizeWecomBotError(probe, "validate");
    return {
        profile: {
            accountId: buildWecomBotProviderAccountId(apiKey),
            displayName: buildWecomBotAccountLabel(apiKey),
        },
        metadata: {
            webhookHost: new URL(buildWecomBotWebhookUrl(apiKey)).host,
            validationMode: "empty_payload_probe",
            credentialKind: "webhook_key",
        },
    };
}
async function sendWecomBotMessage(payload, context) {
    const result = await requestWecomBot({
        apiKey: normalizeWecomBotApiKey(context.apiKey),
        payload,
        fetcher: context.fetcher,
        signal: context.signal,
    });
    if (result.envelope?.errcode !== 0)
        throw normalizeWecomBotError(result, "execute");
    return {
        errcode: result.envelope.errcode,
        errmsg: result.envelope.errmsg ?? "ok",
    };
}
async function requestWecomBot(input) {
    const timeout = createProviderTimeout(input.signal);
    try {
        const response = await input.fetcher(buildWecomBotWebhookUrl(input.apiKey), {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "user-agent": providerUserAgent,
            },
            body: JSON.stringify(input.payload),
            signal: timeout.signal,
        });
        const rawText = await response.text();
        return {
            status: response.status,
            envelope: readWecomBotEnvelope(rawText),
            rawText,
        };
    }
    catch (error) {
        throw new ProviderRequestError(timeout.didTimeout() ? 504 : 502, timeout.didTimeout()
            ? "wecom_bot request timed out"
            : error instanceof Error
                ? error.message
                : "wecom_bot request failed");
    }
    finally {
        timeout.cleanup();
    }
}
function readWecomBotEnvelope(rawText) {
    try {
        const payload = JSON.parse(rawText);
        const record = optionalRecord(payload);
        if (!record)
            return null;
        return {
            errcode: readWecomBotErrorCode(record.errcode) ?? readWecomBotErrorCode(record.ErrCode) ?? null,
            errmsg: optionalString(record.errmsg) ?? optionalString(record.ErrMsg) ?? optionalString(record.error_msg) ?? null,
        };
    }
    catch {
        return null;
    }
}
function readWecomBotErrorCode(value) {
    if (typeof value === "number" && Number.isInteger(value))
        return value;
    const raw = optionalString(value);
    if (!raw)
        return undefined;
    const parsed = Number(raw);
    return Number.isInteger(parsed) ? parsed : undefined;
}
function isSuccessfulWecomBotValidationProbe(result) {
    return result.envelope?.errcode != null && wecomBotValidationSuccessCodes.has(result.envelope.errcode);
}
function normalizeWecomBotError(result, phase) {
    const errcode = result.envelope?.errcode;
    const message = result.envelope?.errmsg ?? (result.rawText.trim() || `wecom_bot request failed with status ${result.status}`);
    if (errcode === 45009 || result.status === 429)
        return new ProviderRequestError(429, message, result.envelope);
    if (errcode === 40008 || errcode === 40058 || errcode === 93017 || errcode === 93018) {
        return new ProviderRequestError(400, message, result.envelope);
    }
    if (errcode === 93000 || errcode === 93004 || errcode === 93019) {
        return new ProviderRequestError(phase === "validate" ? 400 : 409, message, result.envelope);
    }
    if (errcode === 93001 || errcode === 93008) {
        return new ProviderRequestError(phase === "validate" ? 400 : 500, message, result.envelope);
    }
    return new ProviderRequestError(result.status >= 400 ? result.status : 500, message, result.envelope);
}
function normalizeWecomBotApiKey(value) {
    const trimmed = value.trim();
    if (!trimmed)
        throw new ProviderRequestError(400, "apiKey is required");
    if (!trimmed.includes("://"))
        return trimmed;
    let url;
    try {
        url = new URL(trimmed);
    }
    catch {
        throw new ProviderRequestError(400, "apiKey must be a WeCom webhook key or webhook URL");
    }
    if (url.protocol !== "https:")
        throw new ProviderRequestError(400, "webhook URL must use https");
    if (url.host !== "qyapi.weixin.qq.com" || url.pathname !== wecomBotWebhookPath) {
        throw new ProviderRequestError(400, "webhook URL must be a WeCom bot webhook URL");
    }
    const key = url.searchParams.get("key")?.trim();
    if (!key)
        throw new ProviderRequestError(400, "webhook URL must include a key query parameter");
    return key;
}
function buildWecomBotWebhookUrl(apiKey) {
    const url = new URL(wecomBotWebhookPath, wecomBotApiBaseUrl);
    url.searchParams.set("key", apiKey);
    return url.toString();
}
function buildWecomBotProviderAccountId(apiKey) {
    return `wecom_bot:${createHash("sha256").update(apiKey).digest("hex").slice(0, 24)}`;
}
function buildWecomBotAccountLabel(apiKey) {
    return `WeCom Bot · ${apiKey.slice(-6) || "******"}`;
}
function withoutUndefined(input) {
    return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
function requireUtf8Content(value, fieldName, maxBytes) {
    const content = optionalString(value);
    if (!content)
        throw new ProviderRequestError(400, `${fieldName} is required`);
    if (utf8Encoder.encode(content).byteLength > maxBytes) {
        throw new ProviderRequestError(400, `${fieldName} must be at most ${maxBytes} UTF-8 bytes`);
    }
    return content;
}
