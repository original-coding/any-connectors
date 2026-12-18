import type { ConnectionService } from "../../connection-service.ts";
import type { OAuthFlowService } from "../../oauth/oauth-flow-service.ts";
import type { TriggerMaintenance } from "../../triggers/maintenance.ts";
import type { ActionRunner } from "../actions/action-runner.ts";
import type { ITransitFileService } from "../files/transit-file-store.ts";
import type { RuntimeTokenService } from "../storage/runtime-token-service.ts";
import { Hono } from "hono";
interface ScopeRoutesOptions {
    connections: ConnectionService;
    oauthFlow: OAuthFlowService;
    actions: ActionRunner;
    transitFiles: ITransitFileService;
    runtimeTokens: RuntimeTokenService;
    triggerMaintenance?: TriggerMaintenance;
}
/**
 * Offboard one scope: revoke its tokens, cancel its pending authorizations and trigger subscriptions, delete its
 * connections, runs and files.
 */
export declare function createScopeRoutes(options: ScopeRoutesOptions): Hono;
export {};
