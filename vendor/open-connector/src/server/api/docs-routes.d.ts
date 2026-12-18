import type { CatalogStore } from "../../catalog-store.ts";
import { Hono } from "hono";
interface DocsRoutesOptions {
    catalog: CatalogStore;
}
/** OpenAPI 3.1 document route. The interactive documentation page is not part of the minimal runtime. */
export declare function createDocsRoutes({ catalog }: DocsRoutesOptions): Hono;
export {};
