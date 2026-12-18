import type { CredentialValidationResult, ExecutionResult } from "../../core/types.ts";
import type { ProviderActionHandlers } from "../provider-executors.ts";
import type { ProviderRuntimeHandler } from "../provider-executors.ts";
import type { ProviderFetch } from "../provider-runtime.ts";
interface WeComCredential {
    endpoint: URL;
}
interface WeComContext extends WeComCredential {
    fetcher: ProviderFetch;
    signal?: AbortSignal;
}
export declare const wecomActionHandlers: ProviderActionHandlers<"wecom_mcp", ProviderRuntimeHandler<WeComContext>>;
export declare function createWeComContext(values: Record<string, string>, fetcher: ProviderFetch, signal?: AbortSignal): WeComContext;
export declare function validateWeComCredential(values: Record<string, string>, fetcher: ProviderFetch, signal?: AbortSignal): Promise<CredentialValidationResult>;
export declare function toWeComExecutionError(error: unknown): ExecutionResult;
export {};
