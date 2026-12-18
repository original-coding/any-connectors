import type { TriggerConfigOption, TriggerConfigOptionsContext } from "./configOptions.ts";
import type { ConnectorProxy } from "./proxy.ts";
import type { JsonValue, TriggerKeySnapshot } from "./types.ts";
export declare const maximumPollCheckpointBytes: number;
export declare const maximumPollDedupeKeyBytes = 1024;
export declare const maximumPollEventsPerPage = 100;
export interface PollEvent {
    readonly dedupeKey: string;
    readonly payload: Readonly<Record<string, JsonValue>>;
}
export interface PollResult {
    readonly checkpoint: JsonValue;
    readonly events: readonly PollEvent[];
    readonly filtered?: number;
    readonly hasMore?: boolean;
}
export interface PollContext {
    readonly checkpoint: JsonValue;
    readonly config: Readonly<Record<string, JsonValue>>;
    readonly connector: ConnectorProxy;
    readonly now: Date;
    readonly signal?: AbortSignal;
}
export declare function eventsPollOutputs(events: readonly PollEvent[]): Readonly<Record<string, JsonValue>>;
export interface PollDefinition {
    readonly buildOutputs: (events: readonly PollEvent[]) => Readonly<Record<string, JsonValue>>;
    readonly configOptions?: (context: TriggerConfigOptionsContext) => Promise<readonly TriggerConfigOption[]>;
    readonly poll: (context: PollContext) => Promise<PollResult>;
    readonly snapshot: TriggerKeySnapshot & {
        readonly type: "poll";
    };
}
export declare class PollConnectionError extends Error {
    readonly name = "PollConnectionError";
}
export declare class PermanentPollError extends Error {
    readonly name = "PermanentPollError";
}
export declare class TransientPollError extends Error {
    readonly name = "TransientPollError";
}
