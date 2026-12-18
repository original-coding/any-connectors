import type { ActionPolicyService, ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { RuntimeLogger } from "../../core/types.ts";
import type { IRuntimePolicyStore } from "../storage/runtime-policy-store.ts";
import type { Context } from "hono";
interface PolicySnapshotProviderOptions {
    actionPolicy: ActionPolicyService;
    runtimePolicyStore: IRuntimePolicyStore;
    logger?: RuntimeLogger;
}
export type PolicySnapshotProvider = (context: Context) => Promise<ActionPolicySnapshot>;
/**
 * Creates a request-scoped cached ActionPolicySnapshot provider backed by a WeakMap.
 */
export declare function createPolicySnapshotProvider({ actionPolicy, runtimePolicyStore, logger, }: PolicySnapshotProviderOptions): PolicySnapshotProvider;
export {};
