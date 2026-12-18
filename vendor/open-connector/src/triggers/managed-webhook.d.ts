import type { IntegrationReconcileContext, IntegrationReconcileResult } from "./common/integration.ts";
import type { ConnectorProxyRequest, ConnectorProxyResult } from "./common/proxy.ts";
import type { JsonValue } from "./common/types.ts";
export interface ManagedWebhook {
    readonly id: string;
    readonly secret: string;
    readonly state?: Readonly<Record<string, JsonValue>>;
}
export declare function webhookRequest(context: Pick<IntegrationReconcileContext, "connector" | "signal">, request: ConnectorProxyRequest): Promise<ConnectorProxyResult>;
export declare function reconcileManagedWebhook(context: IntegrationReconcileContext, operations: {
    readonly find: () => Promise<readonly ManagedWebhook[]>;
    readonly create: () => Promise<ManagedWebhook>;
    readonly remove: (id: string) => Promise<void>;
    readonly align?: (id: string) => Promise<void>;
}): Promise<IntegrationReconcileResult>;
