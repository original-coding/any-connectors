import type { ActionPolicyService, ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { RuntimeLogger } from "../../core/types.ts";
import type { Context } from "hono";
interface PolicySnapshotProviderOptions {
    actionPolicy: ActionPolicyService;
    logger?: RuntimeLogger;
}
export type PolicySnapshotProvider = (context: Context) => Promise<ActionPolicySnapshot>;
/**
 * Creates a request-scoped cached ActionPolicySnapshot provider backed by a WeakMap.
 * The minimal runtime evaluates only the default-allow deployment policy.
 */
export declare function createPolicySnapshotProvider({ actionPolicy, logger, }: PolicySnapshotProviderOptions): PolicySnapshotProvider;
export {};
