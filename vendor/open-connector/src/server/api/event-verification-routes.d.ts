import type { ConnectionService } from "../../connection-service.ts";
import type { OAuthClientConfigService } from "../../oauth/oauth-client-config-service.ts";
import { Hono } from "hono";
interface EventVerificationRoutesOptions {
    connections: ConnectionService;
    oauthClientConfigs: OAuthClientConfigService;
    /** Dedicated OOMOL_CONNECT_EVENT_VERIFY_TOKEN, when configured. */
    eventVerifyToken: string | undefined;
}
/**
 * Inbound channel event verification using a dedicated bearer token.
 *
 * One handler serves every channel in the verifier registry: it checks the token,
 * loads the channel's credential from its declared scope, enforces the body
 * limit, and maps the verifier's outcome to the runtime envelope. Nothing is
 * stored or scheduled.
 */
export declare function createEventVerificationRoutes({ connections, oauthClientConfigs, eventVerifyToken, }: EventVerificationRoutesOptions): Hono;
export {};
