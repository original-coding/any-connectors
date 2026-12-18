import type { ActionExecutor, CredentialValidators, ProviderProxyExecutor } from "../core/types.ts";
import type { ProviderOAuthRuntime } from "../oauth/oauth-token.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { IntegrationDefinition } from "../triggers/common/integration.ts";
import type { PollDefinition } from "../triggers/common/poll.ts";
import type { CustomMcpCatalog } from "./catalog.ts";
/** Resolve database-backed actions without adding entries to the generated provider registry. */
export declare class CustomMcpLoader implements IProviderLoader {
    private readonly base;
    private readonly catalog;
    constructor(base: IProviderLoader, catalog: CustomMcpCatalog);
    loadActionExecutor(service: string, actionId: string, displayName?: string): Promise<ActionExecutor | undefined>;
    loadCredentialValidators(service: string): Promise<CredentialValidators | undefined>;
    loadProxyExecutor(service: string, displayName?: string): Promise<ProviderProxyExecutor | undefined>;
    loadProviderOAuthRuntime(service: string): Promise<ProviderOAuthRuntime | undefined>;
    loadTriggerDefinitions(service: string): Promise<readonly (IntegrationDefinition | PollDefinition)[]>;
}
