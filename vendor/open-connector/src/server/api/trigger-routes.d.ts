import type { CatalogStore } from "../../catalog-store.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { TriggerMaintenance } from "../../triggers/maintenance.ts";
import type { TriggerRunner } from "../../triggers/trigger-runner.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface TriggerRoutesOptions {
    catalog: CatalogStore;
    triggers?: TriggerRunner;
    triggerMaintenance?: TriggerMaintenance;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
    readConnectionName?: (context: Context, body?: Record<string, unknown>) => string | undefined;
}
/** Trigger execution and subscription management routes. */
export declare function createTriggerRoutes({ catalog, triggers, triggerMaintenance, getPolicySnapshot, readConnectionName, }: TriggerRoutesOptions): Hono;
export {};
