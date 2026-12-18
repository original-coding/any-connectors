import type { ActionDefinition, ProviderDefinition } from "./core/types.ts";
/**
 * Startup index of the generated catalog: every provider file without its action schemas.
 *
 * `npm run generate:catalog` writes it next to `catalog/apps/` as `catalog/apps-index.json`, and the
 * single-file executable embeds it beside `apps/`. With `OOMOL_CONNECT_CATALOG_LAZY_SCHEMAS` the
 * server reads this one file at startup instead of every provider file; the schemas are still read
 * from the provider files on access. Default mode never reads it.
 */
export interface CatalogIndex {
    version: 1;
    providers: CatalogIndexEntry[];
}
/** Name of the index file inside the catalog directory that holds `apps/`. */
export declare const catalogIndexFileName = "apps-index.json";
/**
 * Startup metadata retains null schema placeholders in the generated index format.
 * The runtime strips them when loading metadata; getAction reads the complete provider file.
 */
export type CatalogIndexAction = Omit<ActionDefinition, "inputSchema" | "outputSchema"> & {
    inputSchema: null;
    outputSchema: null;
};
/** A provider as the index stores it: file key order, schema-free actions. */
export type CatalogIndexProvider = Omit<ProviderDefinition, "actions"> & {
    actions: CatalogIndexAction[];
};
export interface CatalogIndexEntry {
    /** Basename of the provider file under the catalog directory, which still owns the action schemas. */
    file: string;
    /**
     * UTF-8 length of that file as the generator wrote it. Compared with the directory at load time so
     * an index left beside a regenerated or hand-edited catalog is refused instead of served.
     */
    bytes: number;
    provider: CatalogIndexProvider;
}
/** One provider file as the generator wrote it. */
export interface CatalogIndexSource {
    file: string;
    bytes: number;
    provider: ProviderDefinition;
}
/** A provider read from the index together with the file its schemas are read from. */
export interface IndexedProvider {
    filePath: string;
    provider: CatalogIndexProvider;
}
interface ReadCatalogIndexOptions {
    indexFile: string;
    /** Directory of provider files the index must describe. */
    catalogDir: string;
    /** The `.json` entries of `catalogDir`. */
    fileNames: string[];
}
/** Build the index the generator writes; `sources` must be in catalog order. */
export declare function createCatalogIndex(sources: CatalogIndexSource[]): CatalogIndex;
/**
 * Read the index and check it against the provider files actually present in the catalog directory.
 *
 * The index must list exactly the given files with the byte lengths they have now; anything else means
 * the two were not written by the same `npm run generate:catalog` run, and serving one generation's
 * metadata with another's schemas would produce responses no generation ever had.
 */
export declare function readCatalogIndex(options: ReadCatalogIndexOptions): Promise<IndexedProvider[]>;
export {};
