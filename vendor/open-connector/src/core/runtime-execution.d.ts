import type { ProviderDispatchContext, ProviderHttpDispatchOptions } from "./provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "./provider-network-policy.ts";
export interface RuntimeExecutionOptions {
    /** Omission inherits the active scope; pass {} to explicitly require public-only defaults. */
    network?: ProviderNetworkPolicy;
    providerHttpDispatch?: ProviderHttpDispatchOptions;
}
/** Entry boundary shared by requests, direct runner calls, initialization and maintenance. */
export declare function withRuntimeExecution<T>(options: RuntimeExecutionOptions, context: ProviderDispatchContext, work: () => T): T;
/** Whether this process runs on Cloudflare Workers, which offers no raw TCP/TLS control such as a custom trust store. */
export declare function isCloudflareWorkerRuntime(): boolean;
