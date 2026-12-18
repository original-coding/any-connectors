import type { CatalogStore } from "../../catalog-store.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ActionRunner } from "../actions/action-runner.ts";
import type { ProxyRunner } from "../proxy/proxy-runner.ts";
import type { IIdempotencyStore } from "../storage/idempotency-store.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface RuntimeExecutionRoutesOptions {
    catalog: CatalogStore;
    actions: ActionRunner;
    idempotency: IIdempotencyStore;
    proxyRunner: ProxyRunner;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
}
/** Action execution and proxy dispatch routes under /v1. */
export declare function createRuntimeExecutionRoutes({ catalog, actions, idempotency, proxyRunner, getPolicySnapshot, }: RuntimeExecutionRoutesOptions): Hono;
export {};
