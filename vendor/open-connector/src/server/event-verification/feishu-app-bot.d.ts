import type { JsonValue } from "../../triggers/common/types.ts";
import type { ChannelEventVerifier } from "./contract.ts";
interface FeishuAppCredential {
    appId: string;
    verificationToken: string;
    encryptKey: string;
}
/** Feishu App Bot events, verified with the app credentials on the selected connection. */
export declare const feishuAppBotEventVerifier: ChannelEventVerifier<FeishuAppCredential>;
export interface FeishuEventVerificationInput {
    /** Raw Feishu request body; signatures must use these exact bytes. */
    rawBody: Uint8Array;
    /** X-Lark-Request-Timestamp header. */
    timestamp: string;
    /** X-Lark-Request-Nonce header. */
    nonce: string;
    /** X-Lark-Signature header. */
    signature: string;
    /** Feishu app_id stored on the selected feishu_app_bot connection. */
    appId: string;
    /** Feishu Verification Token stored on the selected connection. */
    verificationToken: string;
    /** Feishu Encrypt Key stored on the selected connection. */
    encryptKey: string;
    /** Current Unix time in seconds. */
    nowEpochSeconds: number;
}
export type FeishuEventVerificationResult = {
    valid: true;
    appId: string;
    tenantKey: string;
    challenge?: string;
    payload?: Record<string, JsonValue>;
    signatureVerified: boolean;
} | {
    valid: false;
    reason: "payload" | "token" | "app" | "timestamp" | "signature";
};
/**
 * Verifies and decrypts one Feishu event request using credentials held by a
 * feishu_app_bot connection. The returned payload is the trusted, decrypted
 * Feishu envelope and can be parsed without exposing app credentials to callers.
 */
export declare function verifyFeishuEventRequest(input: FeishuEventVerificationInput): Promise<FeishuEventVerificationResult>;
export {};
