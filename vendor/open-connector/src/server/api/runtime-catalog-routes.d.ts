import type { CatalogStore, RuntimeActionDefinition } from "../../catalog-store.ts";
import type { ConnectionService } from "../../connection-service.ts";
import type { ActionSearchDocument, ActionSearchIndexProvider } from "../../core/action-search.ts";
import type { OAuthClientConfigService } from "../../oauth/oauth-client-config-service.ts";
import type { SaasProjectService } from "../../saas/saas-project-service.ts";
import type { Context } from "hono";
import { Hono } from "hono";
export interface RuntimeActionSearchResult {
    id: string;
    service: string;
    name: string;
    description: string;
    operationType: RuntimeActionDefinition["operationType"];
    authenticated: boolean;
    inputSchema: RuntimeActionDefinition["inputSchema"];
    outputSchema: RuntimeActionDefinition["outputSchema"];
}
export declare function serializeActionSearchResult(result: ActionSearchDocument, action: RuntimeActionDefinition, authenticated: boolean): RuntimeActionSearchResult;
export type SearchQuery = {
    ok: true;
    q: string;
    service?: string;
    limit: number;
} | {
    ok: false;
    message: string;
};
export declare function readSearchQuery(context: Context, defaultLimit?: number): SearchQuery;
interface RuntimeCatalogRoutesOptions {
    catalog: CatalogStore;
    connections: ConnectionService;
    actionSearch: ActionSearchIndexProvider;
    oauthClientConfigs: OAuthClientConfigService;
    saasProject?: SaasProjectService;
}
/** Provider and action discovery, inspection and search routes under /v1. */
export declare function createRuntimeCatalogRoutes({ catalog, connections, actionSearch, oauthClientConfigs, saasProject, }: RuntimeCatalogRoutesOptions): Hono;
export {};
