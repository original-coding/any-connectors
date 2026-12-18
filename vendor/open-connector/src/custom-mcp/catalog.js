import { AsyncLocalStorage } from "node:async_hooks";
import { createCatalogFromMetadata } from "../catalog-store.js";
import { createActionSearchIndexProvider } from "../core/action-search.js";
import { customMcpProvider } from "./definition.js";
/** Combines generated definitions with database providers, keeping a stable view within each request. */
export class CustomMcpCatalog {
    base;
    store;
    scope = new AsyncLocalStorage();
    snapshot;
    constructor(base, store) {
        this.base = base;
        this.store = store;
        this.snapshot = {
            version: "",
            records: new Map(),
            catalog: base,
            search: createActionSearchIndexProvider(base.actions),
        };
    }
    get current() {
        return this.scope.getStore() ?? this.snapshot;
    }
    get providers() {
        return this.current.catalog.providers;
    }
    get actions() {
        return this.current.catalog.actions;
    }
    get actionsById() {
        return this.current.catalog.actionsById;
    }
    get executableActionIds() {
        return this.current.catalog.executableActionIds;
    }
    get providerSummariesJson() {
        return this.current.catalog.providerSummariesJson;
    }
    get providerSummariesEtag() {
        return this.current.catalog.providerSummariesEtag;
    }
    getProviderDisplay(locale) {
        return this.current.catalog.getProviderDisplay(locale);
    }
    getAction(id) {
        return this.current.catalog.getAction(id);
    }
    getRecord(service) {
        return this.current.records.get(service);
    }
    listRecords() {
        return [...this.current.records.values()];
    }
    getSearchIndex() {
        return this.current.search.get();
    }
    async withSnapshot(run) {
        const snapshot = await this.refresh();
        return this.scope.run(snapshot, run);
    }
    async refresh() {
        const version = await this.store.version();
        if (version === this.snapshot.version)
            return this.snapshot;
        const stored = await this.store.list();
        // A stored record never shadows a provider of the base catalog, which may have gained that service id later.
        const baseServices = new Set(this.base.providers.map((provider) => provider.service));
        const records = stored.filter((record) => !baseServices.has(record.service));
        const definitions = records.map(customMcpProvider);
        const actions = new Map(definitions.flatMap((provider) => provider.actions.map((action) => [action.id, action])));
        let catalog = this.base;
        if (records.length > 0) {
            const metadata = definitions.map((provider) => ({
                ...provider,
                actions: provider.actions.map(({ inputSchema: _input, outputSchema: _output, ...action }) => action),
            }));
            catalog = createCatalogFromMetadata([...this.base.providers, ...metadata], async (id) => actions.get(id) ?? (await this.base.getAction(id)), { executableActionIds: [...this.base.executableActionIds, ...actions.keys()] });
        }
        this.snapshot = {
            version: JSON.stringify(stored.map((record) => [record.service, record.revision])),
            records: new Map(records.map((record) => [record.service, record])),
            catalog,
            search: createActionSearchIndexProvider(catalog.actions),
        };
        return this.snapshot;
    }
}
