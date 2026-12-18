import type { CatalogStore } from "../../catalog-store.ts";
import type { ConnectionService, ConnectionSummary } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ExecutionFailureKind } from "../../core/execution-error.ts";
import type { RuntimeExecutionOptions } from "../../core/runtime-execution.ts";
import type { RuntimeLogger, ExecutionResult, TransitFileWriter } from "../../core/types.ts";
import type { MarketplaceService } from "../../marketplace/marketplace-service.ts";
import type { IProviderLoader } from "../../providers/provider-loader.ts";
import type { SaasExecutionService } from "../../saas/saas-execution-service.ts";
import type { IRunLogStore, RunLog, RunLogCaller, RunLogListInput, RunLogPage } from "../storage/runtime-store.ts";
interface ActionRunnerOptions extends RuntimeExecutionOptions {
    catalog: CatalogStore;
    providerLoader: IProviderLoader;
    connections: ConnectionService;
    runs: IRunLogStore;
    transitFiles?: TransitFileWriter;
    logger?: RuntimeLogger;
    marketplace?: MarketplaceService;
    saas?: SaasExecutionService;
}
export interface RunActionInput {
    actionId: string;
    input: unknown;
    /**
     * Validated RFC 6901 JSON Pointers into `input` whose values the run log entry hides. The action
     * receives `input` unchanged and never sees this list.
     */
    redactInputPaths?: readonly string[];
    caller: RunLogCaller;
    connectionName?: string;
    connectionId?: string;
    policy: ActionPolicySnapshot;
    runtimeTokenId?: string;
    /** Scope of the calling runtime token; stored with the run so it can be listed and purged per scope. */
    scope?: string;
    signal?: AbortSignal;
}
export interface ActionRunResult {
    executionId: string;
    auditPersisted: boolean;
    remoteExecutionId?: string;
    failureKind?: ExecutionFailureKind;
    retryAfter?: string;
    result: ExecutionResult;
    connection?: ConnectionSummary;
}
/**
 * Shared execution boundary for HTTP, MCP, and future local callers.
 */
export declare class ActionRunner {
    private readonly options;
    constructor(options: ActionRunnerOptions);
    run(input: RunActionInput): Promise<ActionRunResult | undefined>;
    private runAction;
    listRuns(input?: RunLogListInput): Promise<RunLogPage>;
    getRun(id: string): Promise<RunLog | undefined>;
    deleteRunsByScope(scope: string): Promise<number>;
    private createExecutionContext;
}
export {};
