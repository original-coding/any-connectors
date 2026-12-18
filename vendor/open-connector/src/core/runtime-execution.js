import { withProviderHttpDispatch } from "./provider-http-dispatch.js";
import { getProviderNetworkPolicy, withProviderNetworkPolicy } from "./provider-network-policy.js";
/** Entry boundary shared by requests, direct runner calls, initialization and maintenance. */
export function withRuntimeExecution(options, context, work) {
    return withProviderNetworkPolicy(options.network ?? getProviderNetworkPolicy(), () => withProviderHttpDispatch(context, work, options.providerHttpDispatch));
}
/** Whether this process runs on Cloudflare Workers, which offers no raw TCP/TLS control such as a custom trust store. */
export function isCloudflareWorkerRuntime() {
    return typeof navigator === "object" && navigator.userAgent === "Cloudflare-Workers";
}
