import type { RuntimeExecutionOptions } from "../core/runtime-execution.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { ConnectionRequestStore } from "../server/storage/connection-request-store.ts";
import type { SaasProjectStore } from "../server/storage/saas-project-store.ts";
import { SaasClient } from "./saas-client.ts";
interface SaasCleanupServiceOptions extends RuntimeExecutionOptions {
    store: SaasProjectStore;
    requests: ConnectionRequestStore;
    client?: SaasClient;
    logger?: RuntimeLogger;
}
/** Resumable deletion of ordinary SaaS accounts; never creates or reconnects an account. */
export declare class SaasCleanupService {
    private readonly options;
    private readonly client;
    private readonly shutdown;
    private pending?;
    private timer?;
    private started;
    constructor(options: SaasCleanupServiceOptions);
    run(): Promise<void>;
    /** Node owns this timer; Workers invoke run from their scheduled entry point instead. */
    start(): void;
    close(): Promise<void>;
    private runBatch;
    private nextAttempt;
}
export {};
