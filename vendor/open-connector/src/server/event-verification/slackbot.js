import { optionalString } from "../../core/cast.js";
import { verifySlackSignature } from "../../triggers/sources/slack-signature.js";
import { eventRequestMaximumBodyBytes } from "./request-body.js";
const rejectionMessages = {
    body_too_large: "Slack request body exceeds 64 KiB.",
    payload: "Invalid Slack event envelope.",
    app: "Slack App ID does not match the configured application.",
    timestamp: "Invalid or expired Slack request timestamp.",
    signature: "Invalid Slack request signature.",
};
/**
 * Slack signs every delivery of one Slack App with that app's Signing Secret,
 * across all workspaces it is installed in, so the secret is read from the
 * deployment-default slackbot OAuth application rather than a connection.
 */
export const slackbotEventVerifier = {
    credentialScope: "application",
    messages: {
        notConfigured: "Configure the default Slack App ID and Signing Secret.",
        bodyTooLarge: rejectionMessages.body_too_large,
    },
    readCredential({ applicationConfig }) {
        const appId = optionalString(applicationConfig?.extra.appId);
        const signingSecret = optionalString(applicationConfig?.secretExtra.signingSecret);
        return appId && signingSecret ? { appId, signingSecret } : undefined;
    },
    async verify(request, credential) {
        const result = await verifySlackEventRequest({
            timestamp: request.headers.get("x-slack-request-timestamp") ?? "",
            signature: request.headers.get("x-slack-signature") ?? "",
            rawBody: request.rawBody,
            configuredAppId: credential.appId,
            signingSecret: credential.signingSecret,
            contentType: request.headers.get("content-type") ?? "",
            now: request.now,
        });
        return result.valid
            ? { verified: true, result }
            : { verified: false, reason: result.reason, message: rejectionMessages[result.reason] };
    },
};
/**
 * Verifies the signature, timestamp window, and App ID of an inbound Slack request.
 *
 * Verification only: this function does not persist, deduplicate, or schedule events.
 */
export async function verifySlackEventRequest(input) {
    const now = input.now ?? Date.now();
    if (input.rawBody.byteLength > eventRequestMaximumBodyBytes) {
        return { valid: false, reason: "body_too_large" };
    }
    const reason = await verifySlackSignature({ ...input, now });
    if (reason)
        return { valid: false, reason };
    // Slack interaction callbacks are form-urlencoded and do not contain api_app_id.
    // The app-scoped signing secret already proves which application sent the request.
    if (contentType(input.contentType) === "application/x-www-form-urlencoded") {
        return { valid: true, appId: input.configuredAppId, challenge: null };
    }
    // Only parse the body after its signature is trusted.
    let payload;
    try {
        payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input.rawBody));
    }
    catch {
        return { valid: false, reason: "payload" };
    }
    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
        return { valid: false, reason: "payload" };
    }
    const record = payload;
    const isChallenge = record.type === "url_verification";
    if (!isChallenge && record.type !== "event_callback")
        return { valid: false, reason: "payload" };
    if ((!isChallenge || record.api_app_id !== undefined) && record.api_app_id !== input.configuredAppId)
        return { valid: false, reason: "app" };
    if (isChallenge && (typeof record.challenge !== "string" || !record.challenge || record.challenge.length > 1024))
        return { valid: false, reason: "payload" };
    return {
        valid: true,
        appId: input.configuredAppId,
        challenge: isChallenge ? record.challenge : null,
    };
}
function contentType(value) {
    return value?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}
