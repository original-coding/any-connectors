import type { CryptoKey as JoseCryptoKey } from "jose";
interface BotFrameworkCloud {
    issuer: string;
    openIdMetadataUrl: string;
}
/** A Bot Framework signing key and the channels it is endorsed to sign for. */
export interface BotFrameworkSigningKey {
    key: JoseCryptoKey;
    endorsements: string[];
}
/** Looks up the signing key for a token key id; undefined when the issuer publishes no such key. */
export type BotFrameworkKeyResolver = (cloud: BotFrameworkCloud, keyId: string) => Promise<BotFrameworkSigningKey | undefined>;
export interface BotFrameworkActivityInput {
    /** Raw Authorization header value of the inbound activity request. */
    authorization: string;
    /** Raw activity request body bytes. */
    rawBody: Uint8Array;
    /** Microsoft App ID of the bot; the audience the token must name. */
    appId: string;
    /** Signing key lookup; defaults to the keys Bot Framework publishes. Injectable for tests. */
    resolveKey?: BotFrameworkKeyResolver;
    /** Current time in milliseconds; injectable for tests. */
    now?: number;
}
export type BotFrameworkActivityResult = {
    valid: true;
    appId: string;
    tenantId: string | null;
    serviceUrl: string;
    activityId: string | null;
    conversationId: string | null;
    aadObjectId: string | null;
    channelId: string | null;
} | {
    valid: false;
    reason: "token" | "timestamp" | "app" | "payload" | "service_url" | "channel";
};
/** Raised when Bot Framework's signing keys cannot be fetched; an infrastructure failure, not a rejection. */
export declare class BotFrameworkKeysUnavailableError extends Error {
}
/**
 * Verifies the bearer token Bot Framework attaches to an inbound Teams activity.
 *
 * The token is checked for signature, issuer, audience, expiry, the serviceUrl
 * claim and the signing key's channel endorsement, following the Bot Connector
 * authentication rules. The token does not sign the request body: the serviceUrl
 * claim is what binds the two. Verification only; nothing is stored or scheduled.
 * Callers enforce their own body size limit before calling.
 */
export declare function verifyBotFrameworkActivity(input: BotFrameworkActivityInput): Promise<BotFrameworkActivityResult>;
export {};
