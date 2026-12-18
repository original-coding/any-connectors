import type { Group, InputPort, JsonValue } from "./types.ts";
export declare function resolveTriggerConfig(inputs: readonly (InputPort | Group)[], config: Readonly<Record<string, JsonValue>>, partial?: boolean): Readonly<Record<string, JsonValue>>;
