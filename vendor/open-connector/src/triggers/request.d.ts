import type { JsonValue } from "./common/types.ts";
import type { SourceOperation } from "./sources/operation.ts";
import type { PersistentSourceRequest } from "./sources/persistent.ts";
interface ConfigRequest {
    config: Readonly<Record<string, JsonValue>>;
}
export type TriggerRequest = {
    operation: "sourceReference";
    request: PersistentSourceRequest;
} | {
    operation: "source";
    request: SourceOperation;
} | (ConfigRequest & {
    operation: "options";
    field: string;
}) | (ConfigRequest & {
    operation: "read";
    checkpoint: JsonValue;
}) | (ConfigRequest & {
    operation: "reconcile";
    subscriptionId?: string;
    requestKey: string;
    endpointUrl: string;
    active: boolean;
}) | {
    operation: "receive";
    subscriptionId: string;
    method: "GET" | "POST" | "HEAD" | "PUT" | "PATCH" | "DELETE";
    headers: Record<string, string>;
    query: Record<string, string>;
    rawBody: string;
    admit: boolean;
    current: boolean;
} | (ConfigRequest & {
    operation: "resource";
    requestKey: string;
    active: boolean;
});
export declare function readTriggerRequest(value: unknown): TriggerRequest;
export declare function triggerOperationSchema(): Record<string, unknown>;
export {};
