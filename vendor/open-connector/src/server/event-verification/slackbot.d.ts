import type { ChannelEventVerifier } from "./contract.ts";
interface SlackApplicationCredential {
    appId: string;
    signingSecret: string;
}
/**
 * Slack signs every delivery of one Slack App with that app's Signing Secret,
 * across all workspaces it is installed in, so the secret is read from the
 * deployment-default slackbot OAuth application rather than a connection.
 */
export declare const slackbotEventVerifier: ChannelEventVerifier<SlackApplicationCredential>;
export interface SlackEventVerificationInput {
    /** Value of the X-Slack-Request-Timestamp header. */
    timestamp: string;
    /** Value of the X-Slack-Signature header. */
    signature: string;
    /** Raw request body bytes; they must not be re-serialized. */
    rawBody: Uint8Array;
    /** App ID of the Slack application configured in this runtime. */
    configuredAppId: string;
    /** Signing secret of the Slack application configured in this runtime. */
    signingSecret: string;
    /** Request Content-Type. Form-urlencoded Slack interactions are verified without parsing. */
    contentType?: string;
    /** Current time in milliseconds; injectable for tests. */
    now?: number;
}
export type SlackEventVerificationResult = {
    valid: true;
    appId: string;
    challenge: string | null;
} | {
    valid: false;
    reason: "signature" | "timestamp" | "payload" | "app" | "body_too_large";
};
/**
 * Verifies the signature, timestamp window, and App ID of an inbound Slack request.
 *
 * Verification only: this function does not persist, deduplicate, or schedule events.
 */
export declare function verifySlackEventRequest(input: SlackEventVerificationInput): Promise<SlackEventVerificationResult>;
export {};
