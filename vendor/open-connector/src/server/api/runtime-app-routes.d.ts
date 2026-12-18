import type { ConnectionService } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface RuntimeAppRoutesOptions {
    connections: ConnectionService;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
}
/** Connected runtime apps discovery and permission evaluation routes. */
export declare function createRuntimeAppRoutes({ connections, getPolicySnapshot }: RuntimeAppRoutesOptions): Hono;
export {};
