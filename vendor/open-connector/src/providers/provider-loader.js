import { withProviderFallbackMessage } from "./provider-executors.js";
/**
 * Provider loader backed by the executor registry selected by the runtime entry point.
 */
export class ProviderLoader {
    executorModules;
    constructor(executorModules) {
        this.executorModules = executorModules;
    }
    async loadActionExecutor(service, actionId, providerDisplayName) {
        const loadExecutors = this.executorModules[service];
        if (!loadExecutors) {
            return undefined;
        }
        const module = await loadExecutors();
        const executor = this._findActionExecutor(service, actionId, module.executors);
        return executor && providerDisplayName ? withProviderFallbackMessage(executor, providerDisplayName) : executor;
    }
    async loadProxyExecutor(service, _providerDisplayName) {
        const loadExecutors = this.executorModules[service];
        if (!loadExecutors) {
            return undefined;
        }
        const module = await loadExecutors();
        return module.proxy;
    }
    async loadCredentialValidators(service) {
        const loadExecutors = this.executorModules[service];
        if (!loadExecutors) {
            return undefined;
        }
        const module = await loadExecutors();
        return module.credentialValidators;
    }
    async loadProviderOAuthRuntime(service) {
        const loadRuntime = this.executorModules[service];
        if (!loadRuntime) {
            return undefined;
        }
        return (await loadRuntime()).oauth;
    }
    async loadTriggerDefinitions(service) {
        const load = this.executorModules[service];
        return load ? ((await load()).triggers ?? []) : [];
    }
    _findActionExecutor(service, actionId, executors) {
        if (!actionId.startsWith(`${service}.`)) {
            return undefined;
        }
        return executors[actionId];
    }
}
