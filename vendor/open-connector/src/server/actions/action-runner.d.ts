import type { CatalogStore } from "../../catalog-store.ts";
import type { ConnectionService } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ExecutionFailureKind } from "../../core/execution-error.ts";
import type { RuntimeExecutionOptions } from "../../core/runtime-execution.ts";
import type { RuntimeLogger, ExecutionResult } from "../../core/types.ts";
import type { IProviderLoader } from "../../providers/provider-loader.ts";
interface ActionRunnerOptions extends RuntimeExecutionOptions {
    catalog: CatalogStore;
    providerLoader: IProviderLoader;
    connections: ConnectionService;
    logger?: RuntimeLogger;
}
export interface RunActionInput {
    actionId: string;
    input: unknown;
    caller: "http" | "mcp";
    connectionName?: string;
    policy: ActionPolicySnapshot;
    signal?: AbortSignal;
}
export interface ActionRunResult {
    failureKind?: ExecutionFailureKind;
    retryAfter?: string;
    result: ExecutionResult;
}
/**
 * Shared execution boundary for HTTP and MCP callers. The minimal runtime keeps
 * no run audit history.
 */
export declare class ActionRunner {
    private readonly options;
    constructor(options: ActionRunnerOptions);
    run(input: RunActionInput): Promise<ActionRunResult | undefined>;
    private runAction;
    private createExecutionContext;
}
export {};
