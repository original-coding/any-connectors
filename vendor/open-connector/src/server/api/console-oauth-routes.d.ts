import type { ConnectionService } from "../../connection-service.ts";
import type { RuntimeLogger } from "../../core/types.ts";
import type { OAuthClientConfigService } from "../../oauth/oauth-client-config-service.ts";
import type { OAuthFlowService } from "../../oauth/oauth-flow-service.ts";
import { Hono } from "hono";
interface ConsoleOAuthRoutesOptions {
    connections: ConnectionService;
    oauthFlow: OAuthFlowService;
    oauthClientConfigs: OAuthClientConfigService;
    logger?: RuntimeLogger;
    oauthCloseDelaySeconds?: number;
    /** Origins a provider-refusal page may post its result to (`OOMOL_CONNECT_OAUTH_RESULT_ORIGINS`). */
    oauthResultOrigins?: readonly string[];
}
/** Console default-connection management and OAuth client configuration / authorization routes. */
export declare function createConsoleOAuthRoutes({ connections, oauthFlow, oauthClientConfigs, logger, oauthCloseDelaySeconds, oauthResultOrigins, }: ConsoleOAuthRoutesOptions): Hono;
export {};
