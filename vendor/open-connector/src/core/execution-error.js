import { ConnectionError } from "../connection-error.js";
export class ExecutionError extends Error {
    code;
    kind;
    constructor(code, message, kind = "invalid_input") {
        super(message);
        this.code = code;
        this.kind = kind;
    }
}
/** Preserve the policy evidence used by action auditing. */
export class ExecutionPolicyError extends ExecutionError {
    decision;
    constructor(decision) {
        super(decision.code, decision.message, "forbidden");
        this.decision = decision;
    }
}
export function connectionExecutionError(error) {
    const kind = error.code === "unknown_service" || error.code === "connection_not_found"
        ? "not_found"
        : [
            "oauth_token_expired",
            "oauth_reauth_required",
            "oauth_refresh_unavailable",
            "oauth_token_refresh_failed",
        ].includes(error.code)
            ? "conflict"
            : "invalid_input";
    return new ExecutionError(error.code, error.message, kind);
}
