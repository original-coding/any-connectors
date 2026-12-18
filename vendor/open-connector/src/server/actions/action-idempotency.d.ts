/** Maximum UTF-8 byte length accepted for an HTTP idempotency key. */
export declare const idempotencyKeyMaxBytes = 255;
/** Fixed retention window for action idempotency claims and responses. */
export declare const idempotencyRetentionHours = 24;
/** Maximum number of nested arrays or objects accepted when fingerprinting an action input. */
export declare const actionInputMaxDepth = 100;
/** Raised when an action input exceeds the safe fingerprinting depth. */
export declare class ActionInputDepthError extends Error {
    constructor();
}
export type IdempotencyKeyResult = {
    ok: true;
    key: string | undefined;
} | {
    ok: false;
    message: string;
};
/** Action request semantics covered by one idempotency-key fingerprint. */
export interface ActionRequestFingerprintInput {
    actionId: string;
    connectionName: string;
    connectionId?: string;
    input: unknown;
    runtimeTokenId?: string;
}
/**
 * Read the optional HTTP idempotency key using the runtime's fixed public limit.
 */
export declare function readIdempotencyKey(value: string | undefined): IdempotencyKeyResult;
/**
 * Hash an idempotency key before it crosses the runtime storage boundary.
 */
export declare function hashIdempotencyKey(key: string, scope?: string): string;
/**
 * Hash the action semantics that must remain identical when a key is reused.
 */
export declare function hashActionRequest(input: ActionRequestFingerprintInput): string;
/**
 * Return the fixed expiry used by the first version of HTTP action idempotency.
 */
export declare function createIdempotencyExpiry(now: Date): string;
