import { emptyPolicyRules } from "../../core/action-policy.js";
import { measureExecutionPhase } from "../../core/execution-timing.js";
/**
 * Creates a request-scoped cached ActionPolicySnapshot provider backed by a WeakMap.
 * The minimal runtime keeps only the default-allow deployment policy and has no
 * persisted runtime policy or token grants.
 */
export function createPolicySnapshotProvider({ actionPolicy, logger, }) {
    const policySnapshots = new WeakMap();
    async function loadPolicySnapshot(context) {
        try {
            return actionPolicy.createSnapshot(emptyPolicyRules(), undefined, undefined);
        }
        catch {
            logger?.error({
                method: context.req.method,
                path: context.req.path,
            }, "runtime policy load failed");
            throw new Error("Runtime policy is unavailable.");
        }
    }
    return (context) => {
        const request = context.req.raw;
        let snapshot = policySnapshots.get(request);
        if (!snapshot) {
            snapshot = measureExecutionPhase("policyMs", () => loadPolicySnapshot(context));
            policySnapshots.set(request, snapshot);
        }
        return snapshot;
    };
}
