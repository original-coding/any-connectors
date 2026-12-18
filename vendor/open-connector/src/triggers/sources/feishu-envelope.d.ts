import type { JsonValue } from "../common/types.ts";
/**
 * Feishu event protocol primitives shared by the Trigger source and the channel
 * event verifier. Callers keep their own acceptance policy (timestamp window,
 * whether plaintext envelopes are allowed, which callbacks are business events);
 * only the wire format lives here, so the two paths cannot drift on it.
 */
/** Whether an `encrypt` value has the base64 shape Feishu sends. */
export declare function isFeishuCiphertext(value: unknown): value is string;
/**
 * Decrypts a Feishu `encrypt` value: AES-256-CBC keyed by SHA-256(encryptKey),
 * with the IV as the first 16 bytes. Throws on malformed ciphertext or a
 * decrypted value that is not a JSON object.
 */
export declare function decryptFeishuEnvelope(encrypted: string, encryptKey: string): Promise<Record<string, JsonValue>>;
/** Expected X-Lark-Signature: hex SHA-256 over timestamp + nonce + encryptKey + the raw request bytes. */
export declare function feishuRequestSignature(timestamp: string, nonce: string, encryptKey: string, rawBody: Uint8Array): Promise<string>;
