import type { TriggerKeySnapshot } from "../../triggers/common/types.ts";
export declare const events: readonly string[];
export declare const snapshot: TriggerKeySnapshot & {
    readonly type: "integration";
};
