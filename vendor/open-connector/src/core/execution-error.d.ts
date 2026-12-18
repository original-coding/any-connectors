import type { ActionPolicyDecision } from "./action-policy.ts";
import { ConnectionError } from "../connection-error.ts";
/** Failure categories independent of HTTP response encoding. */
export type ExecutionFailureKind = "invalid_input" | "unauthorized" | "payment_required" | "forbidden" | "not_found" | "conflict" | "too_large" | "rate_limited" | "internal" | "unsupported" | "upstream" | "unavailable" | "timeout";
export declare class ExecutionError extends Error {
    readonly code: string;
    readonly kind: ExecutionFailureKind;
    constructor(code: string, message: string, kind?: ExecutionFailureKind);
}
/** Preserve the policy evidence used by action auditing. */
export declare class ExecutionPolicyError extends ExecutionError {
    readonly decision: Extract<ActionPolicyDecision, {
        allowed: false;
    }>;
    constructor(decision: Extract<ActionPolicyDecision, {
        allowed: false;
    }>);
}
export declare function connectionExecutionError(error: ConnectionError): ExecutionError;
