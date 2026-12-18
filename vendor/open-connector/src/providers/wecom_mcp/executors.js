import { requireCustomCredential } from "../provider-credentials.js";
import { defineProviderExecutors } from "../provider-executors.js";
import { createProviderFetch } from "../provider-runtime.js";
import { createWeComContext, toWeComExecutionError, validateWeComCredential, wecomActionHandlers } from "./runtime.js";
const service = "wecom_mcp";
export const executors = defineProviderExecutors({
    service,
    handlers: wecomActionHandlers,
    mapError: toWeComExecutionError,
    async createContext(context, fetcher) {
        const credential = await requireCustomCredential(context, service);
        return createWeComContext(credential.values, fetcher, context.signal);
    },
    fallbackMessage: "WeCom MCP request failed",
});
export const credentialValidators = {
    customCredential(input, { fetcher, signal }) {
        return validateWeComCredential(input.values, createProviderFetch({ fetch: fetcher }), signal);
    },
};
