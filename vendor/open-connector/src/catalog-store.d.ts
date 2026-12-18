import type { CatalogLocale } from "./catalog-localization/localization.ts";
import type { ProviderAuthSetup } from "./core/provider-setup.ts";
import type { ActionDefinition, AuthType, ProviderDefinition, ProviderScenario } from "./core/types.ts";
export type ActionExecutionStatus = {
    locallyExecutable: boolean;
    catalogOnly: boolean;
    requiredAuthTypes: AuthType[];
    authTypesSource: "action" | "provider";
    noAuthRunnable: boolean;
    needsCredential: boolean;
};
export type RuntimeActionDefinition = ActionDefinition & {
    execution: ActionExecutionStatus;
};
export type RuntimeProviderDefinition = Omit<ProviderDefinition, "actions"> & {
    actions: RuntimeActionSummary[];
    /** Stable task-oriented category supplied to local catalog clients. */
    scenario: ProviderScenario;
    execution: {
        actionCount: number;
        locallyExecutableActionCount: number;
        catalogOnlyActionCount: number;
    };
};
/**
 * Action without its JSON schemas.
 *
 * `inputSchema`/`outputSchema` are ~85% of the serialized catalog but are only
 * needed by the single action detail view, which fetches the full action from
 * `/api/actions/:actionId`. List views read metadata only.
 */
export type RuntimeActionSummary = Omit<RuntimeActionDefinition, "inputSchema" | "outputSchema">;
export type CatalogProviderMetadata = Omit<ProviderDefinition, "actions"> & {
    actions: readonly Omit<ActionDefinition, "inputSchema" | "outputSchema">[];
};
/** One provider as `/api/providers` serves it to list views: metadata plus schema-free actions. */
export type ProviderSummaryDefinition = Omit<RuntimeProviderDefinition, "actions"> & {
    actions: RuntimeActionSummary[];
    /** Host form metadata derived from the same provider definitions. */
    setup: ProviderAuthSetup[];
};
export interface ProviderDisplayCatalog {
    providers: (RuntimeProviderDefinition & {
        categoryDisplayNames?: Record<string, string>;
    })[];
    providerSummariesJson: Uint8Array<ArrayBuffer>;
    providerSummariesEtag: string;
}
/**
 * In-memory view of generated catalog JSON.
 *
 * `actionsById` is built at load time so request handlers do not repeatedly
 * scan every provider.
 */
export type CatalogStore = {
    providers: RuntimeProviderDefinition[];
    getProviderDisplay(locale: CatalogLocale): ProviderDisplayCatalog;
    /**
     * Schema-free view of `providers`, serialized once as UTF-8 bytes because the
     * catalog is immutable at runtime. Served verbatim by `/api/providers` so the
     * dashboard does not download every action schema on load, and so the
     * response is neither re-serialized per request nor able to drift from
     * {@link providerSummariesEtag}. Bytes rather than a string: the catalog
     * contains code points above U+00FF, which makes the engine keep a JS string
     * of it as UTF-16 at twice the size.
     */
    providerSummariesJson: Uint8Array<ArrayBuffer>;
    /**
     * Stable ETag for `providerSummariesJson`, computed from the JSON string
     * before it is encoded so it stays what earlier releases sent. The catalog is
     * immutable at runtime, so this is computed once and lets `/api/providers`
     * answer conditional requests with `304 Not Modified`.
     */
    providerSummariesEtag: string;
    actions: RuntimeActionSummary[];
    actionsById: Map<string, RuntimeActionSummary>;
    getAction(id: string): Promise<RuntimeActionDefinition | undefined>;
    executableActionIds: Set<string>;
};
interface CreateCatalogStoreOptions {
    executableActionIds?: Iterable<string>;
}
/** Which actions of a catalog the runtime may execute locally, independent of where the catalog is read from. */
export interface ExecutableActionOptions extends CreateCatalogStoreOptions {
    /** Mark every catalog action owned by these locally loaded provider services as executable. */
    executableServices?: Iterable<string>;
}
interface LoadCatalogOptions extends ExecutableActionOptions {
    /** Keep action schemas on disk and read them back on demand (see `OOMOL_CONNECT_CATALOG_LAZY_SCHEMAS`). */
    lazySchemas?: boolean;
    /**
     * Provider files whose schemas stay cached at once in lazy mode. Must be a positive integer. Defaults to
     * `defaultLazySchemaCacheFiles` from `catalog-lazy-schemas.ts`, which the server reads from
     * `OOMOL_CONNECT_CATALOG_SCHEMA_CACHE_FILES`.
     */
    lazySchemaCacheFiles?: number;
    /**
     * Startup index written by `npm run generate:catalog` next to the catalog directory
     * (`catalog/apps-index.json`). Given together with `lazySchemas`, startup reads it instead of every
     * provider file; ignored otherwise.
     */
    lazySchemaIndexFile?: string;
    /**
     * Providers supplied by the host instead of `catalogDir`, already validated by `registerCustomProviders`, merged
     * into the loaded catalog. A service that is already in `catalogDir` is rejected rather than shadowed.
     */
    customProviders?: readonly ProviderDefinition[];
}
export declare function createCatalogStore(providers: ProviderDefinition[], options?: CreateCatalogStoreOptions): CatalogStore;
/** Build runtime metadata without reading action schemas; callers supply the explicit detail reader. */
export declare function createCatalogFromMetadata(providers: CatalogProviderMetadata[], readAction: (id: string) => Promise<ActionDefinition>, options: CreateCatalogStoreOptions): CatalogStore;
/** Load metadata eagerly; schema reads are explicit through getAction. */
export declare function loadCatalog(catalogDir: string, options?: LoadCatalogOptions): Promise<CatalogStore>;
/** Append host-supplied providers to an eagerly loaded catalog, rejecting a service id the catalog already has. */
export declare function mergeCustomProviders(loaded: readonly ProviderDefinition[], extras: readonly ProviderDefinition[]): ProviderDefinition[];
/** Resolve provider-level executable services into the exact action ids present in a loaded catalog. */
export declare function resolveExecutableActionIds(providers: CatalogProviderMetadata[], options?: ExecutableActionOptions): Set<string>;
export {};
