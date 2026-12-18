import type { CatalogStore } from "../../catalog-store.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ActionRunner } from "../actions/action-runner.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface RuntimeExecutionRoutesOptions {
    catalog: CatalogStore;
    actions: ActionRunner;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
}
/** Action execution routes under /v1. */
export declare function createRuntimeExecutionRoutes({ catalog, actions, getPolicySnapshot, }: RuntimeExecutionRoutesOptions): Hono;
export {};
