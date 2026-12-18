import type { OAuthConnectionRequestInput, OAuthConnectionRequestStart } from "../oauth/oauth-flow-service.ts";
import type { ConnectionRequest, ConnectionRequestStore } from "../server/storage/connection-request-store.ts";
import type { SaasProjectService } from "./saas-project-service.ts";
import { SaasClient } from "./saas-client.ts";
interface SaasOAuthServiceOptions {
    projects: SaasProjectService;
    requests: ConnectionRequestStore;
    client: SaasClient;
}
export interface SaasSyncResult {
    request: ConnectionRequest;
    returnUri?: string;
}
/** One owner for bearer polling and browser synchronization; no network work runs inside a database transaction. */
export declare class SaasOAuthService {
    private readonly options;
    private readonly syncing;
    constructor(options: SaasOAuthServiceOptions);
    assertLocalAuthorization(service: string): Promise<void>;
    start(input: OAuthConnectionRequestInput): Promise<OAuthConnectionRequestStart | undefined>;
    sync(id: string, owner: string, signal?: AbortSignal): Promise<ConnectionRequest | undefined>;
    syncForBrowser(id: string, owner: string, signal?: AbortSignal): Promise<SaasSyncResult | undefined>;
    private advance;
    private nextPollAt;
}
export {};
