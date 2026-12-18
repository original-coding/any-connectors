import type { IntegrationReconcileResult, ResourceDefinition } from "./common/integration.ts";
import type { ConnectorProxy } from "./common/proxy.ts";
import type { JsonValue } from "./common/types.ts";
import type { TriggerRequest } from "./request.ts";
import type { TriggerSubscription, TriggerStore } from "./store.ts";
import type { SubscriptionOwner } from "./subscriptions.ts";
interface ResourceSubscriptionResult extends IntegrationReconcileResult {
    readonly subscription?: Readonly<Record<string, JsonValue>>;
    readonly reconcileAt?: number;
}
export declare function executeResourceSubscription(store: TriggerStore, definition: ResourceDefinition, owner: SubscriptionOwner, input: Extract<TriggerRequest, {
    operation: "resource";
}>, proxy: ConnectorProxy, signal: AbortSignal): Promise<ResourceSubscriptionResult>;
export declare function executeResourceSubscriptionOperation(store: TriggerStore, definition: ResourceDefinition, consumer: TriggerSubscription, saveConsumer: () => Promise<void>, input: Extract<TriggerRequest, {
    operation: "resource";
}>, proxy: ConnectorProxy, signal: AbortSignal): Promise<ResourceSubscriptionResult>;
export declare function abandonResourceSubscription(store: TriggerStore, definition: ResourceDefinition, consumer: TriggerSubscription, signal: AbortSignal): Promise<void>;
export {};
