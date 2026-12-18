import type { CatalogStore } from "../catalog-store.ts";
import type { ConnectionService } from "../connection-service.ts";
import type { ActionPolicySnapshot } from "../core/action-policy.ts";
import type { RuntimeExecutionOptions } from "../core/runtime-execution.ts";
import type { OAuthClientConfigService } from "../oauth/oauth-client-config-service.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { RuntimeGrant } from "../server/storage/runtime-token-service.ts";
import type { TriggerRequest } from "./request.ts";
import type { TriggerStore, TriggerSubscription } from "./store.ts";
interface TriggerRunnerOptions extends RuntimeExecutionOptions {
    oauthClientConfigs?: Pick<OAuthClientConfigService, "getConfig">;
    catalog: CatalogStore;
    providerLoader: IProviderLoader;
    connections: ConnectionService;
    store: TriggerStore;
}
export interface RunTriggerInput {
    service: string;
    triggerId: string;
    connectionName?: string;
    connectionId?: string;
    policy: ActionPolicySnapshot;
    grant?: RuntimeGrant;
    request: TriggerRequest;
    signal: AbortSignal;
}
export declare class TriggerRunner {
    private readonly options;
    constructor(options: TriggerRunnerOptions);
    run(input: RunTriggerInput): Promise<unknown>;
    private runTrigger;
    cleanup(record: TriggerSubscription, save: () => Promise<void>, signal: AbortSignal): Promise<void>;
    abandonResource(record: TriggerSubscription, signal: AbortSignal): Promise<void>;
    private definition;
    private target;
    private providerOperation;
    private runProviderOperation;
}
export {};
