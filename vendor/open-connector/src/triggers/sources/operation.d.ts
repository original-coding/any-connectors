import type { IntegrationDefinition } from "../common/integration.ts";
import type { ConnectorProxy } from "../common/proxy.ts";
import type { JsonValue } from "../common/types.ts";
import type { SourceConfiguration, SourceEvent, SourceSubscription } from "./definition.ts";
import { z } from "zod";
export declare const sourceCallbackFields: {
    headers: z.ZodType<Record<string, string>>;
    rawBody: z.ZodType<string>;
    consumers: z.ZodType<Extract<SourceOperation, {
        action: "receive";
    }>["consumers"]>;
};
export declare const sourceOperationSchema: z.ZodType<SourceOperation>;
export type SourceOperation = {
    readonly action: "initialize";
    readonly input: Readonly<Record<string, JsonValue>>;
} | {
    readonly action: "update";
    readonly source: SourceConfiguration;
    readonly input: Readonly<Record<string, JsonValue>>;
} | {
    readonly action: "inspect";
    readonly source: SourceConfiguration;
} | {
    readonly action: "prepare";
    readonly source: SourceConfiguration;
    readonly config: Readonly<Record<string, JsonValue>>;
    readonly endpointUrl?: string;
} | {
    readonly action: "receive";
    readonly source: SourceConfiguration;
    readonly headers: Readonly<Record<string, string>>;
    readonly rawBody: string;
    readonly consumers: readonly {
        readonly id: string;
        readonly config: Readonly<Record<string, JsonValue>>;
    }[];
};
export declare function sourceMetadata(definition: IntegrationDefinition): {
    kind: string;
    provider: string;
    triggerId: string;
    maximumBodyBytes: number;
    applicationIngress: boolean;
    managed: boolean;
    createSchema: Record<string, unknown>;
    updateSchema: Record<string, unknown>;
} | undefined;
interface SourceOperationResult {
    source?: SourceConfiguration;
    subscriptions?: readonly SourceSubscription[];
    response?: {
        status: number;
        body: string;
        headers: Record<string, string>;
    };
    event?: SourceEvent & {
        matches: string[];
    };
}
export declare function executeSourceOperation(definition: IntegrationDefinition, request: SourceOperation, connector: ConnectorProxy, signal: AbortSignal, now?: number): Promise<SourceOperationResult>;
export {};
