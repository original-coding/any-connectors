import type { CatalogStore } from "../../catalog-store.ts";
import type { ConnectionService } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ExecutionFailureKind } from "../../core/execution-error.ts";
import type { RuntimeExecutionOptions } from "../../core/runtime-execution.ts";
import type { RuntimeLogger, ProxyResponse } from "../../core/types.ts";
import type { IProviderLoader } from "../../providers/provider-loader.ts";
import type { SaasExecutionService } from "../../saas/saas-execution-service.ts";
interface ProxyRunnerOptions extends RuntimeExecutionOptions {
    catalog: CatalogStore;
    providerLoader: IProviderLoader;
    connections: ConnectionService;
    logger?: RuntimeLogger;
    saas?: SaasExecutionService;
}
export interface RunProxyInput {
    service: string;
    input: unknown;
    connectionName?: string;
    connectionId?: string;
    policy: ActionPolicySnapshot;
    /** Cancellation signal from the HTTP request, handed to the provider proxy executor. */
    signal?: AbortSignal;
}
export type ProxyRunResult = {
    ok: true;
    response: ProxyResponse;
    meta?: Record<string, unknown>;
} | ProxyRunFailure;
export interface ProxyRunFailure {
    ok: false;
    kind?: ExecutionFailureKind;
    errorCode: string;
    message: string;
    data?: unknown;
    meta?: Record<string, unknown>;
}
export declare class ProxyRunner {
    private readonly options;
    constructor(options: ProxyRunnerOptions);
    run(input: RunProxyInput): Promise<ProxyRunResult>;
    private runProxy;
    private readProxyRequestInput;
    private assertRelativeEndpoint;
}
export {};
