import { AsyncLocalStorage } from "node:async_hooks";
const scopes = new AsyncLocalStorage();
const publicNetworkPolicy = Object.freeze({});
/** The active runtime's policy, or public-only access outside a runtime. */
export function getProviderNetworkPolicy() {
    return scopes.getStore() ?? publicNetworkPolicy;
}
/** Bind policy to asynchronous work, including provider callbacks and non-HTTP transports. */
export function withProviderNetworkPolicy(policy, work) {
    return scopes.run(policy, work);
}
