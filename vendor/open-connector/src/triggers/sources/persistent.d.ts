import type { IntegrationDefinition } from "../common/integration.ts";
import type { ConnectorProxy } from "../common/proxy.ts";
import type { JsonValue } from "../common/types.ts";
import type { SourceConfiguration } from "./definition.ts";
import type { SourceOperation } from "./operation.ts";
import { z } from "zod";
export declare const persistentSourceRequestSchema: z.ZodType<PersistentSourceRequest>;
type SourceReference = {
    applicationId: string;
    sourceId: string;
};
export type PersistentSourceRequest = {
    deploymentId: string;
} & ({
    action: "route";
    applicationId: string;
    headers: Record<string, string>;
    rawBody: string;
} | {
    action: "create";
    requestKey: string;
    input: Readonly<Record<string, JsonValue>>;
} | {
    action: "get";
    reference: SourceReference;
} | {
    action: "delete";
    reference: SourceReference | {
        appId?: string;
        requestKey: string;
    };
} | {
    action: "update";
    reference: SourceReference;
    expectedRevision: number;
    input: Readonly<Record<string, JsonValue>>;
} | ({
    action: "receive";
    reference: SourceReference;
} & Omit<Extract<SourceOperation, {
    action: "receive";
}>, "action" | "source">) | {
    action: "prepare";
    reference: SourceReference;
    config: SourceConfiguration["config"];
    endpointUrl?: string;
} | {
    action: "resource";
    reference: SourceReference;
    key: string;
    active: boolean;
});
type StoredSource = {
    connectionId: string;
} & ({
    deleted: true;
} | {
    deleted: false;
    accountId: string;
    configuration: Omit<SourceConfiguration, "secrets" | "state">;
    resources?: Record<string, {
        config: SourceConfiguration["config"];
        active: boolean;
    }>;
});
export interface SourceApplication {
    secrets: SourceConfiguration["secrets"];
    state: SourceConfiguration["state"];
    sources: Record<string, StoredSource>;
}
export interface SourceApplicationStore {
    getSourceApplication(owner: string, id: string): Promise<{
        revision: number;
        application: SourceApplication;
    } | null>;
    saveSourceApplication(owner: string, id: string, revision: number | null, application: SourceApplication): Promise<boolean>;
}
export declare function executePersistentSource(store: SourceApplicationStore, definition: IntegrationDefinition, owner: {
    scope: string;
    connectionId: string;
}, request: PersistentSourceRequest, connector: ConnectorProxy, signal: AbortSignal, resource?: (config: SourceConfiguration["config"], requestKey: string, active: boolean) => Promise<{
    outcome: "ready" | "pending";
    subscription?: SourceConfiguration["state"];
}>): Promise<unknown>;
export declare function deleteSourceReference(store: SourceApplicationStore, definition: IntegrationDefinition, owner: string, connectionId: string | undefined, request: Extract<PersistentSourceRequest, {
    action: "delete";
}>, authorize: (connectionId: string) => void | Promise<void>, signal: AbortSignal): Promise<{
    deleted: true;
}>;
export declare function routeSourceApplication(store: SourceApplicationStore, definition: IntegrationDefinition, owner: string, request: Extract<PersistentSourceRequest, {
    action: "route";
}>, authorize: (connectionId: string) => void | Promise<void>, signal: AbortSignal): Promise<{
    references: SourceReference[];
    response?: {
        status: number;
        body: string;
        headers: Record<string, string>;
    };
}>;
export {};
