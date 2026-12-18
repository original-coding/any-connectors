import type { JsonValue } from "../common/types.ts";
export interface FeishuSubscription {
    readonly key: string;
    readonly config: Readonly<Record<string, JsonValue>>;
}
export declare function feishuSubscriptions(config: Readonly<Record<string, JsonValue>>, provider: string): readonly FeishuSubscription[];
