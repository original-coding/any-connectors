import type { ActionExecutor, ExecutionContext, ExecutionResult, ProviderExecutors, TransitFileWriter } from "../core/types.ts";
import type { ProviderFetch, ProviderRequestContext } from "./provider-runtime.ts";
/**
 * Provider-native handler shape. The provider owns `TContext`; the shared
 * runtime only adapts it to the action executor contract.
 */
export type ProviderRuntimeHandler<TContext> = (input: Record<string, unknown>, context: TContext) => Promise<unknown>;
/** Provider-local action names are plain strings without the generated all-provider contract. */
export type ProviderActionName<TService extends string = string> = string;
export type ProviderActionHandlers<TService extends string, THandler> = Record<string, THandler>;
export type ProviderActionHandlerSubset<TService extends string, THandler> = Partial<ProviderActionHandlers<TService, THandler>>;
export type ProviderActionSources<TService extends string, TSource> = Record<string, TSource>;
interface NamedActionSource {
    name: string;
}
/**
 * Build handlers from the same complete source list used to define a provider's actions.
 */
export declare function mapProviderActionHandlers<const TService extends string, TSource extends NamedActionSource, THandler>(_service: TService, sources: readonly TSource[], createHandler: (source: TSource, name: ProviderActionName<TService>) => THandler): ProviderActionHandlers<TService, THandler>;
/**
 * Build handlers from the complete action-name list used by a provider definition.
 */
export declare function mapProviderActionNames<const TService extends string, THandler>(_service: TService, names: readonly string[], createHandler: (name: ProviderActionName<TService>) => THandler): ProviderActionHandlers<TService, THandler>;
/**
 * Build handlers from an action-keyed source record checked against the generated contract.
 */
export declare function mapProviderActionSources<const TService extends string, TSources extends ProviderActionSources<TService, unknown>, THandler>(_service: TService, sources: TSources, createHandler: (name: ProviderActionName<TService>, source: TSources[string]) => THandler): ProviderActionHandlers<TService, THandler>;
/** Combine handler fragments whose completeness is checked by the final generated contract. */
export declare function combineProviderActionHandlers<const TService extends string, THandler>(_service: TService, ...parts: readonly ProviderActionHandlerSubset<TService, THandler>[]): ProviderActionHandlers<TService, THandler>;
/** Look up a generated-contract handler at a runtime string boundary. */
export declare function getProviderActionHandler<THandlers extends object>(handlers: THandlers, name: string): THandlers[keyof THandlers] | undefined;
/**
 * Runtime context factory used before invoking one provider-native handler.
 */
export type ProviderRuntimeContextFactory<TContext> = (context: ExecutionContext, fetcher: ProviderFetch) => Promise<TContext> | TContext;
export interface ProviderExecutorDefinition<TContext> {
    service: string;
    handlers: Record<string, ProviderRuntimeHandler<TContext>>;
    createContext: ProviderRuntimeContextFactory<TContext>;
    fallbackMessage?: string;
    /** Override the standard execution-error mapping when the provider exposes stable native error codes. */
    mapError?: (error: unknown) => ExecutionResult;
    /** Deployment-gated private-network opt-in applied to this provider's egress fetch (currently Dokploy). */
    allowPrivateNetwork?: () => boolean;
    /** Skip the redundant DNS resolved-address check; only for hardcoded-host providers. */
    skipDnsValidation?: boolean;
}
export interface ApiKeyProviderContext extends ProviderRequestContext {
    apiKey: string;
    transitFiles?: TransitFileWriter;
}
/**
 * Request an API-key provider action handler receives: the resolved key, the
 * provider-local action name, the schema-validated action input, the full
 * credential field map (`values` also carries `apiKey`) and the runtime
 * metadata the credential validator stored on the connection. Executors pass
 * every field; the optional markers only let provider-local helpers accept a
 * narrower request.
 */
export interface ApiKeyActionRequest {
    apiKey: string;
    actionName: string;
    input: Record<string, unknown>;
    providerMetadata?: Record<string, unknown>;
    values?: Record<string, string>;
}
export interface OAuthProviderContext extends ProviderRequestContext {
    accessToken: string;
    tokenType?: string;
    accountId?: string;
    providerSecret?: Record<string, unknown>;
    transitFiles?: TransitFileWriter;
}
export interface BearerProviderContext extends ProviderRequestContext {
    accessToken: string;
    tokenType?: string;
    transitFiles?: TransitFileWriter;
}
/**
 * Adapt a provider-native handler map to full action-id executors.
 *
 * Provider modules should keep action handlers keyed by provider-local action
 * names. The runtime adds the service prefix and returns `undefined` through
 * `ProviderLoader` when a catalog action has no local executor.
 */
export declare function defineProviderExecutors<TContext>(input: ProviderExecutorDefinition<TContext>): ProviderExecutors;
/** Egress-guard options shared by the credential-typed executor helpers. */
interface ProviderExecutorEgressOptions {
    /** Deployment-gated private-network opt-in (see {@link ProviderExecutorDefinition.allowPrivateNetwork}). */
    allowPrivateNetwork?: () => boolean;
    /** Skip the redundant DNS resolved-address check; only for hardcoded-host providers. */
    skipDnsValidation?: boolean;
}
/**
 * Define executors for providers that use the built-in API key credential.
 */
export declare function defineApiKeyProviderExecutors(service: string, handlers: Record<string, ProviderRuntimeHandler<ApiKeyProviderContext>>, options?: ProviderExecutorEgressOptions): ProviderExecutors;
/**
 * Define executors for providers that require OAuth access tokens.
 */
export declare function defineOAuthProviderExecutors(service: string, handlers: Record<string, ProviderRuntimeHandler<OAuthProviderContext>>, options?: ProviderExecutorEgressOptions): ProviderExecutors;
/**
 * Define executors for providers that can use either OAuth or API key bearer credentials.
 */
export declare function defineBearerProviderExecutors(service: string, handlers: Record<string, ProviderRuntimeHandler<BearerProviderContext>>, options?: ProviderExecutorEgressOptions): ProviderExecutors;
/**
 * Attach the provider display name to a loaded executor so generic provider
 * errors can use catalog metadata without duplicating it in executor modules.
 */
export declare function withProviderFallbackMessage(executor: ActionExecutor, displayName: string): ActionExecutor;
export {};
