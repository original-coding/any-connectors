import type { ConnectionService, ConnectionSummary, ManagedConnectionSummary } from "./connection-service.ts";
import type { SaasConnectionReference } from "./connection-store.ts";
import type { ActionPolicySnapshot } from "./core/action-policy.ts";
import type { ExecutionContext } from "./core/types.ts";
import type { MarketplaceService } from "./marketplace/marketplace-service.ts";
export type ExecutionTarget = {
    kind: "local";
    summary?: ConnectionSummary;
    getCredential: ExecutionContext["getCredential"];
} | {
    kind: "saas";
    summary: ManagedConnectionSummary;
    reference: SaasConnectionReference;
} | {
    kind: "marketplace";
    summary: ConnectionSummary;
};
interface ResolveExecutionTargetInput {
    connections: Pick<ConnectionService, "getConnectionSummary" | "resolveConnection">;
    service: string;
    connectionName?: string;
    connectionId?: string;
    operation: "action" | "proxy" | "trigger";
    actionId?: string;
    marketplace?: MarketplaceService;
    policy?: ActionPolicySnapshot;
    signal?: AbortSignal;
}
/** Authorize before credential refresh and recheck the resolved identity before dispatch. */
export declare function resolveExecutionTarget(input: ResolveExecutionTargetInput & {
    operation: "trigger";
}): Promise<Extract<ExecutionTarget, {
    kind: "local";
}>>;
export declare function resolveExecutionTarget(input: ResolveExecutionTargetInput & {
    operation: "proxy";
}): Promise<Exclude<ExecutionTarget, {
    kind: "marketplace";
}>>;
export declare function resolveExecutionTarget(input: ResolveExecutionTargetInput): Promise<ExecutionTarget>;
export {};
