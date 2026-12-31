import type { ConnectionService, ConnectionSummary } from "./connection-service.ts";
import type { ActionPolicySnapshot } from "./core/action-policy.ts";
import type { ExecutionContext } from "./core/types.ts";
export type ExecutionTarget = {
    kind: "local";
    summary?: ConnectionSummary;
    getCredential: ExecutionContext["getCredential"];
};
interface ResolveExecutionTargetInput {
    connections: Pick<ConnectionService, "getConnectionSummary" | "resolveConnection">;
    service: string;
    connectionName?: string;
    operation: "action";
    actionId?: string;
    policy?: ActionPolicySnapshot;
    signal?: AbortSignal;
}
/** Authorize before credential refresh and recheck the resolved identity before dispatch. */
export declare function resolveExecutionTarget(input: ResolveExecutionTargetInput): Promise<ExecutionTarget>;
export {};
