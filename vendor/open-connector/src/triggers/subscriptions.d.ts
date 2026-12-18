import type { IntegrationDefinition, IntegrationReceiveResult, IntegrationReconcileResult } from "./common/integration.ts";
import type { ConnectorProxy } from "./common/proxy.ts";
import type { JsonValue } from "./common/types.ts";
import type { TriggerRequest } from "./request.ts";
import type { TriggerSubscription, TriggerStore } from "./store.ts";
export type SubscriptionOwner = Pick<TriggerSubscription, "tokenId" | "service" | "connectionId" | "triggerId" | "connectionRevision" | "providerAccountId">;
export declare function subscriptionId(owner: SubscriptionOwner, requestKey: string): Promise<string>;
export declare function withSubscription<T>(store: TriggerStore, id: string, signal: AbortSignal, run: (record: TriggerSubscription, save: () => Promise<void>) => Promise<T>): Promise<T>;
interface SubscriptionState {
    checkpoint: JsonValue;
    subscription: Readonly<Record<string, JsonValue>>;
    reconcileAt: number;
}
export type SubscriptionResult = SubscriptionState & (IntegrationReconcileResult | {
    result: IntegrationReceiveResult;
});
export declare function executeSubscription(store: TriggerStore, definition: IntegrationDefinition, owner: SubscriptionOwner, input: Extract<TriggerRequest, {
    operation: "receive" | "reconcile";
}>, proxy: ConnectorProxy, signal: AbortSignal): Promise<SubscriptionResult>;
export declare function executeSubscriptionOperation(record: TriggerSubscription, save: () => Promise<void>, definition: IntegrationDefinition, input: Extract<TriggerRequest, {
    operation: "receive" | "reconcile";
}>, proxy: ConnectorProxy, signal: AbortSignal): Promise<SubscriptionResult>;
export {};
