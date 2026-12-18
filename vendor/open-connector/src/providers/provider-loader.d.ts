import type { ActionExecutor, CredentialValidators, ProviderExecutors, ProviderProxyExecutor } from "../core/types.ts";
import type { ProviderOAuthRuntime } from "../oauth/oauth-token.ts";
import type { IntegrationDefinition } from "../triggers/common/integration.ts";
import type { PollDefinition } from "../triggers/common/poll.ts";
export interface ExecutorModule {
    triggers?: readonly (IntegrationDefinition | PollDefinition)[];
    credentialValidators?: CredentialValidators;
    executors: ProviderExecutors;
    oauth?: ProviderOAuthRuntime;
    proxy?: ProviderProxyExecutor;
}
export interface ExecutorModules {
    [service: string]: () => Promise<ExecutorModule>;
}
/**
 * Loads provider runtime modules only when an action, proxy, credential validator,
 * or provider-specific OAuth token operation runs.
 *
 * Provider definitions are intentionally not exposed here. Runtime catalog
 * reads should use generated `catalog/apps/*.json` instead of importing
 * hundreds of provider definition modules at startup.
 */
export interface IProviderLoader {
    /**
     * Load one executor only when an action is being executed.
     */
    loadActionExecutor(service: string, actionId: string, providerDisplayName?: string): Promise<ActionExecutor | undefined>;
    /**
     * Load a provider proxy executor only when a proxy request is executed.
     */
    loadProxyExecutor(service: string, providerDisplayName?: string): Promise<ProviderProxyExecutor | undefined>;
    /**
     * Load a provider credential validator only when a connection is created.
     */
    loadCredentialValidators(service: string): Promise<CredentialValidators | undefined>;
    loadTriggerDefinitions?(service: string): Promise<readonly (IntegrationDefinition | PollDefinition)[]>;
    /** Load provider-specific OAuth operations when the provider defines them. */
    loadProviderOAuthRuntime?(service: string): Promise<ProviderOAuthRuntime | undefined>;
}
/**
 * Provider loader backed by the executor registry selected by the runtime entry point.
 */
export declare class ProviderLoader implements IProviderLoader {
    private readonly executorModules;
    constructor(executorModules: ExecutorModules);
    loadActionExecutor(service: string, actionId: string, providerDisplayName?: string): Promise<ActionExecutor | undefined>;
    loadProxyExecutor(service: string, _providerDisplayName?: string): Promise<ProviderProxyExecutor | undefined>;
    loadCredentialValidators(service: string): Promise<CredentialValidators | undefined>;
    loadProviderOAuthRuntime(service: string): Promise<ProviderOAuthRuntime | undefined>;
    loadTriggerDefinitions(service: string): Promise<readonly (IntegrationDefinition | PollDefinition)[]>;
    private _findActionExecutor;
}
