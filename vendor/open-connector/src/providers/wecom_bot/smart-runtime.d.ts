import type { CredentialValidationResult, TransitFileWriter } from "../../core/types.ts";
import type { ProviderActionHandlerSubset } from "../provider-executors.ts";
import type { ProviderRuntimeHandler } from "../provider-executors.ts";
interface WecomSmartBotCredential {
    botId: string;
    secret: string;
}
interface WecomSmartBotRuntime {
    credential: WecomSmartBotCredential;
    fetcher: typeof fetch;
    transitFiles?: TransitFileWriter;
    signal?: AbortSignal;
}
export declare function validateWecomSmartBotCredential(values: Record<string, string>, fetcher: typeof fetch): Promise<CredentialValidationResult>;
export declare function createWecomSmartBotRuntime(values: Record<string, string>, fetcher: typeof fetch, signal?: AbortSignal, transitFiles?: TransitFileWriter): WecomSmartBotRuntime;
export declare const wecomSmartBotActionHandlers: ProviderActionHandlerSubset<"wecom_bot", ProviderRuntimeHandler<WecomSmartBotRuntime>>;
export {};
