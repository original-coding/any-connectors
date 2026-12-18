import { emptyPolicyRules } from "../../core/action-policy.js";
import { measureExecutionPhase } from "../../core/execution-timing.js";
import { readRuntimeGrant } from "./auth.js";
/**
 * Creates a request-scoped cached ActionPolicySnapshot provider backed by a WeakMap.
 */
export function createPolicySnapshotProvider({ actionPolicy, runtimePolicyStore, logger, }) {
    const policySnapshots = new WeakMap();
    async function loadPolicySnapshot(context) {
        try {
            const record = await runtimePolicyStore.get();
            return actionPolicy.createSnapshot(record?.rules ?? emptyPolicyRules(), readRuntimeGrant(context), record?.updatedAt);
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
