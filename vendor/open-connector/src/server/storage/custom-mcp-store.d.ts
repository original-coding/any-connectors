import type { CustomMcpRecord } from "../../custom-mcp/definition.ts";
import type { OAuthClientConfig } from "../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RequestTransaction } from "./request-transaction.ts";
import type { RuntimeRow } from "./runtime-sql.ts";
interface McpCreate extends Pick<CustomMcpRecord, "service" | "displayName" | "endpoint" | "transport" | "allowLoopback" | "auth" | "enabled" | "revision"> {
}
interface McpSettingsUpdate extends Pick<CustomMcpRecord, "service" | "revision" | "displayName" | "enabled" | "allowLoopback"> {
}
interface McpToolPublication extends Pick<CustomMcpRecord, "service" | "revision" | "actions"> {
    syncedAt: string;
}
interface McpSyncFailure extends Pick<CustomMcpRecord, "service" | "revision"> {
    syncError: string;
}
interface CustomMcpStoreOptions {
    secretCodec: ISecretCodec;
    transaction: RequestTransaction;
    read(sql: string): Promise<RuntimeRow[]>;
}
/** Persist each service and its tool snapshot atomically using the shared runtime SQL dialect. */
export declare class CustomMcpStore {
    private readonly transaction;
    private readonly secretCodec;
    private readonly read;
    constructor(options: CustomMcpStoreOptions);
    version(): Promise<string>;
    list(): Promise<CustomMcpRecord[]>;
    create(record: McpCreate, oauthClient?: OAuthClientConfig): Promise<void>;
    updateSettings(record: McpSettingsUpdate, expectedRevision: string): Promise<void>;
    publishTools(record: McpToolPublication, expectedRevision: string): Promise<void>;
    recordSyncFailure(record: McpSyncFailure, expectedRevision: string): Promise<void>;
    private write;
    /**
     * Delete a record unless the service still has connections. `keepConnections` deletes it anyway, for a record whose
     * service id now belongs to a catalog provider that owns those connections.
     */
    delete(service: string, revision: string, options?: {
        keepConnections?: boolean;
    }): Promise<void>;
}
export {};
