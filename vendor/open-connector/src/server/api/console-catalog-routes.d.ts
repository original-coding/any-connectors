import type { CatalogStore } from "../../catalog-store.ts";
import type { ConnectionService } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ActionSearchDocument, ActionSearchIndexProvider } from "../../core/action-search.ts";
import type { Context } from "hono";
import { Hono } from "hono";
interface ConsoleCatalogRoutesOptions {
    catalog: CatalogStore;
    connections: ConnectionService;
    actionSearch: ActionSearchIndexProvider;
    publicOrigin: string;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
    readConnectionName?: (context: Context, body?: Record<string, unknown>) => string | undefined;
    serializeSearchResults?: (results: ActionSearchDocument[]) => Promise<unknown[]>;
}
/** Console catalog, providers, actions and documentation routes. */
export declare function createConsoleCatalogRoutes({ catalog, connections, actionSearch, publicOrigin, getPolicySnapshot, readConnectionName, serializeSearchResults: injectedSerializeSearchResults, }: ConsoleCatalogRoutesOptions): Hono;
export {};
