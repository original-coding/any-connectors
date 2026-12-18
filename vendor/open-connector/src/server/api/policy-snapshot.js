import { ActionPolicySnapshot } from "../../core/action-policy.js";
/**
 * Request-scoped policy snapshot provider. The minimal runtime has no policy
 * governance, so every request receives the same default-allow snapshot; the
 * provider retains its async shape for the execution boundary.
 */
export function createPolicySnapshotProvider({ logger, }) {
    const snapshot = new ActionPolicySnapshot();
    return async (context) => {
        try {
            return snapshot;
        }
        catch {
            logger?.error({
                method: context.req.method,
                path: context.req.path,
            }, "runtime policy load failed");
            throw new Error("Runtime policy is unavailable.");
        }
    };
}
