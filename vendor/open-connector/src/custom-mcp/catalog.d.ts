import type { CatalogLocale } from "../catalog-localization/localization.ts";
import type { CatalogStore, RuntimeActionDefinition } from "../catalog-store.ts";
import type { ActionSearchIndexProvider } from "../core/action-search.ts";
import type { CustomMcpStore } from "../server/storage/custom-mcp-store.ts";
import type { CustomMcpRecord } from "./definition.ts";
interface CatalogSnapshot {
    version: string;
    records: Map<string, CustomMcpRecord>;
    catalog: CatalogStore;
    search: ActionSearchIndexProvider;
}
/** Combines generated definitions with database providers, keeping a stable view within each request. */
export declare class CustomMcpCatalog implements CatalogStore {
    private readonly base;
    private readonly store;
    private readonly scope;
    private snapshot;
    constructor(base: CatalogStore, store: CustomMcpStore);
    private get current();
    get providers(): CatalogStore["providers"];
    get actions(): CatalogStore["actions"];
    get actionsById(): CatalogStore["actionsById"];
    get executableActionIds(): CatalogStore["executableActionIds"];
    get providerSummariesJson(): CatalogStore["providerSummariesJson"];
    get providerSummariesEtag(): CatalogStore["providerSummariesEtag"];
    getProviderDisplay(locale: CatalogLocale): ReturnType<CatalogStore["getProviderDisplay"]>;
    getAction(id: string): Promise<RuntimeActionDefinition | undefined>;
    getRecord(service: string): CustomMcpRecord | undefined;
    listRecords(): CustomMcpRecord[];
    getSearchIndex(): ReturnType<ActionSearchIndexProvider["get"]>;
    withSnapshot<T>(run: () => Promise<T>): Promise<T>;
    refresh(): Promise<CatalogSnapshot>;
}
export {};
