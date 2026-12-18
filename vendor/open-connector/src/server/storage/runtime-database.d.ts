import type { IConnectionStore } from "../../connection-store.ts";
import type { IOAuthClientConfigStore } from "../../oauth/oauth-client-config-service.ts";
import type { IOAuthStateStore } from "../../oauth/oauth-flow-service.ts";
import type { CustomMcpStore } from "./custom-mcp-store.ts";
/** Stores the minimal runtime instantiates for the local console and core chain. */
export interface RuntimeDatabase {
    customMcpStore: CustomMcpStore;
    connectionStore: IConnectionStore;
    oauthClientConfigStore: IOAuthClientConfigStore;
    oauthStateStore: IOAuthStateStore;
}
