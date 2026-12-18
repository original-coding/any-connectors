import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { IRuntimePolicyStore } from "../storage/runtime-policy-store.ts";
import type { RuntimeTokenService } from "../storage/runtime-token-service.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface PolicyRoutesOptions {
    runtimeTokens: RuntimeTokenService;
    runtimePolicyStore: IRuntimePolicyStore;
    deploymentPolicyRules: unknown;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
}
/** Runtime token management and runtime policy administration routes. */
export declare function createPolicyRoutes({ runtimeTokens, runtimePolicyStore, deploymentPolicyRules, getPolicySnapshot, }: PolicyRoutesOptions): Hono;
export {};
