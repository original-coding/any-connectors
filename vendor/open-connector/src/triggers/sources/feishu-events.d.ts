import type { JsonValue } from "../common/types.ts";
export interface FeishuEvent {
    readonly id: string;
    readonly type: string;
    readonly appId: string;
    readonly tenantKey: string;
    readonly occurredAt: string | null;
    readonly body: Readonly<Record<string, JsonValue>>;
}
export declare function receiveFeishuEvent(rawBody: Uint8Array, headers: Headers, source: {
    readonly appId: string;
    readonly verificationToken: string;
    readonly encryptKey: string;
}, now: number): Promise<{
    readonly challenge: string;
} | {
    readonly event: FeishuEvent;
}>;
export declare function matchesFeishuEvent(config: Readonly<Record<string, JsonValue>>, event: Pick<FeishuEvent, "type" | "body">): boolean;
