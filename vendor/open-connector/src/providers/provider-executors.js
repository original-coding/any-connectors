import { requireApiKeyCredential, requireOAuthCredential, requireBearerCredential } from "./provider-credentials.js";
import { createProviderFetch, providerFetch, toProviderExecutionError } from "./provider-runtime.js";
/**
 * Build handlers from the same complete source list used to define a provider's actions.
 */
export function mapProviderActionHandlers(_service, sources, createHandler) {
    return Object.fromEntries(sources.map((source) => [source.name, createHandler(source, source.name)]));
}
/**
 * Build handlers from the complete action-name list used by a provider definition.
 */
export function mapProviderActionNames(_service, names, createHandler) {
    return Object.fromEntries(names.map((name) => [name, createHandler(name)]));
}
/**
 * Build handlers from an action-keyed source record checked against the generated contract.
 */
export function mapProviderActionSources(_service, sources, createHandler) {
    return Object.fromEntries(Object.entries(sources).map(([name, source]) => [
        name,
        createHandler(name, source),
    ]));
}
/** Combine handler fragments whose completeness is checked by the final generated contract. */
export function combineProviderActionHandlers(_service, ...parts) {
    return Object.assign({}, ...parts);
}
/** Look up a generated-contract handler at a runtime string boundary. */
export function getProviderActionHandler(handlers, name) {
    return handlers[name];
}
/**
 * Adapt a provider-native handler map to full action-id executors.
 *
 * Provider modules should keep action handlers keyed by provider-local action
 * names. The runtime adds the service prefix and returns `undefined` through
 * `ProviderLoader` when a catalog action has no local executor.
 */
export function defineProviderExecutors(input) {
    const executors = {};
    const fallbackMessage = input.fallbackMessage ?? "provider request failed";
    const egressFetch = input.allowPrivateNetwork || input.skipDnsValidation
        ? createProviderFetch({
            allowPrivateNetwork: input.allowPrivateNetwork,
            skipDnsValidation: input.skipDnsValidation,
        })
        : providerFetch;
    for (const [name, handler] of Object.entries(input.handlers)) {
        executors[`${input.service}.${name}`] = async (actionInput, executionContext) => {
            try {
                return {
                    ok: true,
                    output: await handler(actionInput, await input.createContext(executionContext, egressFetch)),
                };
            }
            catch (error) {
                return input.mapError?.(error) ?? toProviderExecutionError(error, fallbackMessage);
            }
        };
    }
    return executors;
}
/**
 * Define executors for providers that use the built-in API key credential.
 */
export function defineApiKeyProviderExecutors(service, handlers, options = {}) {
    return defineProviderExecutors({
        service,
        handlers,
        allowPrivateNetwork: options.allowPrivateNetwork,
        skipDnsValidation: options.skipDnsValidation,
        async createContext(context, fetcher) {
            const credential = await requireApiKeyCredential(context, service);
            const providerContext = {
                apiKey: credential.apiKey,
                fetcher,
                signal: context.signal,
            };
            if (context.transitFiles) {
                providerContext.transitFiles = context.transitFiles;
            }
            return providerContext;
        },
    });
}
/**
 * Define executors for providers that require OAuth access tokens.
 */
export function defineOAuthProviderExecutors(service, handlers, options = {}) {
    return defineProviderExecutors({
        service,
        handlers,
        allowPrivateNetwork: options.allowPrivateNetwork,
        skipDnsValidation: options.skipDnsValidation,
        async createContext(context, fetcher) {
            const credential = await requireOAuthCredential(context, service);
            const providerContext = {
                accessToken: credential.accessToken,
                tokenType: credential.tokenType,
                accountId: credential.profile.accountId,
                providerSecret: credential.providerSecret,
                fetcher,
                signal: context.signal,
            };
            if (context.transitFiles) {
                providerContext.transitFiles = context.transitFiles;
            }
            return providerContext;
        },
    });
}
/**
 * Define executors for providers that can use either OAuth or API key bearer credentials.
 */
export function defineBearerProviderExecutors(service, handlers, options = {}) {
    return defineProviderExecutors({
        service,
        handlers,
        allowPrivateNetwork: options.allowPrivateNetwork,
        skipDnsValidation: options.skipDnsValidation,
        async createContext(context, fetcher) {
            const credential = await requireBearerCredential(context, service);
            const providerContext = {
                accessToken: credential.accessToken,
                tokenType: credential.tokenType,
                fetcher,
                signal: context.signal,
            };
            if (context.transitFiles) {
                providerContext.transitFiles = context.transitFiles;
            }
            return providerContext;
        },
    });
}
/**
 * Attach the provider display name to a loaded executor so generic provider
 * errors can use catalog metadata without duplicating it in executor modules.
 */
export function withProviderFallbackMessage(executor, displayName) {
    return async (input, context) => {
        const result = await executor(input, context);
        if (result.ok || !result.error || result.error.message !== "provider request failed") {
            return result;
        }
        return {
            ...result,
            error: {
                ...result.error,
                message: `${displayName} request failed.`,
            },
        };
    };
}
