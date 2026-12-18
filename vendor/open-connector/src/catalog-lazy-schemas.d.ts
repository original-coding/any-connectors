import type { IndexedProvider } from "./catalog-index.ts";
import type { CatalogProviderMetadata } from "./catalog-store.ts";
import type { ActionDefinition } from "./core/types.ts";
export declare const defaultLazySchemaCacheFiles = 64;
interface FileCatalog {
    providers: CatalogProviderMetadata[];
    readAction(id: string): Promise<ActionDefinition>;
}
/** Metadata has no accessors; only readAction performs file I/O. Failed reads are retryable. */
export declare function loadFileCatalog(filePaths: string[], indexed?: IndexedProvider[], cacheFiles?: number): Promise<FileCatalog>;
export {};
