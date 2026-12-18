/** Resolve database-backed actions without adding entries to the generated provider registry. */
export class CustomMcpLoader {
    base;
    catalog;
    constructor(base, catalog) {
        this.base = base;
        this.catalog = catalog;
    }
    async loadActionExecutor(service, actionId, displayName) {
        const record = this.catalog.getRecord(service);
        if (!record)
            return this.base.loadActionExecutor(service, actionId, displayName);
        const action = record.enabled ? record.actions.find((action) => action.id === actionId) : undefined;
        if (!action)
            return undefined;
        const { createMcpActionExecutor } = await import("./runtime.js");
        return createMcpActionExecutor(record, action);
    }
    async loadCredentialValidators(service) {
        // Discovery happens after saving the connection, so a temporary tools/list failure does not discard OAuth consent.
        return this.catalog.getRecord(service) ? undefined : this.base.loadCredentialValidators(service);
    }
    async loadProxyExecutor(service, displayName) {
        return this.catalog.getRecord(service) ? undefined : this.base.loadProxyExecutor(service, displayName);
    }
    async loadProviderOAuthRuntime(service) {
        return this.catalog.getRecord(service) ? undefined : this.base.loadProviderOAuthRuntime?.(service);
    }
    async loadTriggerDefinitions(service) {
        return this.catalog.getRecord(service) ? [] : ((await this.base.loadTriggerDefinitions?.(service)) ?? []);
    }
}
