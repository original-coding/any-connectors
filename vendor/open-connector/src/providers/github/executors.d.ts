import type { CredentialValidators, ProviderExecutors, ProviderProxyExecutor } from "../../core/types.ts";
import type { IntegrationDefinition } from "../../triggers/common/integration.ts";
import type { PollDefinition } from "../../triggers/common/poll.ts";
export { githubOAuthRuntime as oauth } from "./oauth.ts";
export declare const executors: ProviderExecutors;
export declare const proxy: ProviderProxyExecutor;
export declare const credentialValidators: CredentialValidators;
export declare const triggers: readonly (IntegrationDefinition | PollDefinition)[];
