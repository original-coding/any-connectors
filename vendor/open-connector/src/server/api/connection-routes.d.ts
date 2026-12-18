import type { ConnectionService } from "../../connection-service.ts";
import type { OAuthFlowService } from "../../oauth/oauth-flow-service.ts";
import type { SaasOAuthService } from "../../saas/saas-oauth-service.ts";
import { Hono } from "hono";
interface ConnectionRoutesOptions {
    connections: ConnectionService;
    oauthFlow: OAuthFlowService;
    saasOAuth?: SaasOAuthService;
}
/** Personal connection management. Authentication runs in the parent app. */
export declare function createConnectionRoutes({ connections, oauthFlow, saasOAuth }: ConnectionRoutesOptions): Hono;
export {};
