import type { CredentialValidators, ProviderExecutors, ProviderProxyExecutor } from "../../core/types.ts";
import type { IntegrationDefinition } from "../../triggers/common/integration.ts";
import type { PollDefinition } from "../../triggers/common/poll.ts";
import type { ProviderActionHandlers } from "../provider-executors.ts";
type GitlabActionInput = Record<string, unknown>;
type GitlabActionHandler = (input: GitlabActionInput, context: GitlabActionContext) => Promise<unknown>;
interface GitlabActionContext {
    accessToken: string;
    tokenType: string;
    apiBaseUrl: string;
    fetcher: typeof fetch;
    signal?: AbortSignal;
}
export declare const gitlabActionHandlers: ProviderActionHandlers<"gitlab", GitlabActionHandler>;
export declare const executors: ProviderExecutors;
export declare const proxy: ProviderProxyExecutor;
export declare const credentialValidators: CredentialValidators;
export declare const triggers: readonly (IntegrationDefinition | PollDefinition)[];
export {};
