import type { CatalogStore } from "../../catalog-store.ts";
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
/** The Scalar API reference is only rendered for /docs, so its package is loaded on demand. */
export declare function loadDocsHandler(openapiUrl?: string): Promise<MiddlewareHandler>;
interface DocsRoutesOptions {
    catalog: CatalogStore;
    publicOrigin: string;
    serveDocumentation?: boolean;
}
/** OpenAPI 3.1 schema and interactive documentation routes. */
export declare function createDocsRoutes({ catalog, publicOrigin, serveDocumentation }: DocsRoutesOptions): Hono;
export {};
