import type { CredentialValidationResult } from "../../core/types.ts";
import type { ProviderActionHandlerSubset } from "../provider-executors.ts";
import type { ProviderFetch } from "../provider-runtime.ts";
interface WecomBotContext {
    apiKey: string;
    fetcher: ProviderFetch;
    signal?: AbortSignal;
}
type WecomBotActionHandler = (input: Record<string, unknown>, context: WecomBotContext) => Promise<unknown>;
export declare const wecomBotActionHandlers: ProviderActionHandlerSubset<"wecom_bot", WecomBotActionHandler>;
export declare function validateWecomBotCredential(apiKeyInput: string, fetcher: ProviderFetch, signal?: AbortSignal): Promise<CredentialValidationResult>;
export {};
