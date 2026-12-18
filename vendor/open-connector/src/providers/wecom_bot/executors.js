import { requireApiKeyCredential, requireCustomCredential } from "../provider-credentials.js";
import { defineProviderExecutors } from "../provider-executors.js";
import { defineProviderProxy } from "../provider-proxy.js";
import { createProviderFetch } from "../provider-runtime.js";
import { validateWecomBotCredential, wecomBotActionHandlers } from "./runtime.js";
import { createWecomSmartBotRuntime, validateWecomSmartBotCredential, wecomSmartBotActionHandlers, } from "./smart-runtime.js";
const service = "wecom_bot";
const wecomBotApiBaseUrl = "https://qyapi.weixin.qq.com";
const webhookExecutors = defineProviderExecutors({
    service,
    handlers: wecomBotActionHandlers,
    skipDnsValidation: true,
    async createContext(context, fetcher) {
        const credential = await requireApiKeyCredential(context, service);
        return {
            apiKey: credential.apiKey,
            fetcher,
            signal: context.signal,
        };
    },
});
const smartBotExecutors = defineProviderExecutors({
    service,
    handlers: wecomSmartBotActionHandlers,
    async createContext(context, fetcher) {
        const credential = await requireCustomCredential(context, service);
        return createWecomSmartBotRuntime(credential.values, fetcher, context.signal, context.transitFiles);
    },
});
export const executors = {
    ...webhookExecutors,
    ...smartBotExecutors,
};
export const proxy = defineProviderProxy({
    service,
    baseUrl: wecomBotApiBaseUrl,
    auth: { type: "api_key_query", name: "key" },
    skipDnsValidation: true,
});
export const credentialValidators = {
    apiKey(input, { fetcher, signal }) {
        return validateWecomBotCredential(input.apiKey, createProviderFetch({ fetch: fetcher, skipDnsValidation: true }), signal);
    },
    customCredential(input, { fetcher }) {
        return validateWecomSmartBotCredential(input.values, createProviderFetch({ fetch: fetcher, skipDnsValidation: true }));
    },
};
