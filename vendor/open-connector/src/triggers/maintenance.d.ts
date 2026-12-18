import type { ConnectionService } from "../connection-service.ts";
import type { ActionPolicyService } from "../core/action-policy.ts";
import type { RuntimeExecutionOptions } from "../core/runtime-execution.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { IRuntimePolicyStore } from "../server/storage/runtime-policy-store.ts";
import type { IRuntimeTokenStore } from "../server/storage/runtime-token-service.ts";
import type { TriggerStore, TriggerSubscription } from "./store.ts";
import type { TriggerRunner } from "./trigger-runner.ts";
export interface TriggerSubscriptionSummary {
    id: string;
    mode: "webhook" | "resource" | "resource-set";
    tokenId: string;
    connectionId: string;
    providerAccountId: string;
    triggerId: string;
    requestKey: string;
    status: "active" | "deleting" | "deleted" | "abandoned";
    reconcileAt: number;
}
interface TriggerMaintenanceOptions extends RuntimeExecutionOptions {
    store: TriggerStore;
    runner: TriggerRunner;
    connections: Pick<ConnectionService, "getConnectionGrantTarget">;
    tokens: IRuntimeTokenStore;
    runtimePolicy: IRuntimePolicyStore;
    deploymentPolicy: ActionPolicyService;
    logger?: RuntimeLogger;
}
export declare class TriggerMaintenance {
    private readonly options;
    private readonly shutdown;
    private pending?;
    private timer?;
    constructor(options: TriggerMaintenanceOptions);
    list(scope?: string): Promise<TriggerSubscriptionSummary[]>;
    cancel(id: string, signal: AbortSignal): Promise<TriggerSubscription["status"]>;
    abandon(id: string, signal: AbortSignal): Promise<void>;
    run(): Promise<void>;
    start(): void;
    close(): Promise<void>;
    private runBatch;
}
export {};
