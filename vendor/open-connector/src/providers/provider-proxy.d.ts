import type { ExecutionContext, ProviderProxyExecutor, ProxyExecutionResult, ProxyResponse, ResolvedCredential } from "../core/types.ts";
import { ProviderRequestError } from "./provider-runtime.ts";
type ProviderProxyCredentialHeaderSource = {
    type: "api_key";
} | {
    type: "credential_value";
    name: string;
} | {
    type: "credential_metadata";
    name: string;
};
interface ProviderProxyCredentialHeader {
    name: string;
    source: ProviderProxyCredentialHeaderSource;
    prefix?: string;
    suffix?: string;
    optional?: boolean;
}
interface ProviderProxyBearerResolverInput {
    context: ExecutionContext;
    service: string;
    /** Guarded fetch used for provider-owned auxiliary requests such as token minting. */
    fetcher: typeof fetch;
    /** Caller signal from the proxy request context; aborts in-flight token minting. */
    signal?: AbortSignal;
}
interface ProviderProxyBearerResolution {
    accessToken: string;
    tokenType?: string;
}
export type ProviderProxyAuth = {
    type: "none";
} | {
    type: "bearer";
} | {
    type: "oauth_bearer";
} | {
    type: "oauth_query";
    name: string;
} | {
    type: "api_key_header";
    name: string;
} | {
    type: "api_key_query";
    name: string;
} | {
    type: "optional_api_key_header";
    name: string;
    prefix?: string;
} | {
    type: "optional_api_key_query";
    name: string;
} | {
    type: "api_key_json_body";
    name: string;
} | {
    type: "api_key_query_or_json_body";
    name: string;
    bodyMethods?: readonly string[];
} | {
    type: "api_key_query_or_form_body";
    name: string;
    bodyMethods?: readonly string[];
} | {
    type: "api_key_basic";
    suffix?: string;
} | {
    type: "api_key_authorization";
    prefix: string;
    suffix?: string;
} | {
    type: "custom_credential_header";
    field: string;
    name: string;
    prefix?: string;
} | {
    type: "credential_headers";
    headers: readonly ProviderProxyCredentialHeader[];
} | {
    /** Resolve a bearer token for providers that mint one from a stored credential at request time. */
    type: "bearer_resolver";
    resolve(input: ProviderProxyBearerResolverInput): Promise<ProviderProxyBearerResolution>;
};
type ProviderProxyBaseUrlResolver = (context: ExecutionContext, service: string) => Promise<string> | string;
type ProviderProxyBaseUrl = string | ProviderProxyBaseUrlResolver;
export interface ProviderProxyRequestCustomizationInput {
    context: ExecutionContext;
    service: string;
    endpoint: string;
    method: string;
    url: URL;
    headers: Headers;
    body: unknown;
    setBody(body: unknown): void;
    credential?: ResolvedCredential;
    /** Guarded fetcher used by the proxy for provider-owned auxiliary requests such as token exchange. */
    fetcher: typeof fetch;
}
export interface ProviderProxyDefinition {
    service: string;
    baseUrl: ProviderProxyBaseUrl;
    auth: ProviderProxyAuth;
    allowedEndpoint?: (endpoint: string) => boolean;
    /** Fallback values for headers absent after caller headers and proxy auth are applied. */
    defaultHeaders?: Readonly<Record<string, string>>;
    customizeRequest?: (input: ProviderProxyRequestCustomizationInput) => Promise<void> | void;
    /** Parse a failed HTTP response using the same provider error rules as actions. */
    readError?: (response: Response) => Promise<ProviderRequestError>;
    /** Provider-specific credential/signature headers that redirects must not forward cross-origin. */
    sensitiveHeaders?: readonly string[];
    /** Exact code-controlled origins that `customizeRequest` may select in addition to the resolved base origin. */
    allowedOrigins?: readonly string[];
    /** Deployment-gated private-network opt-in applied to this proxy's egress fetch (currently Dokploy). */
    allowPrivateNetwork?: () => boolean;
    /** Skip the redundant DNS resolved-address check; only for hardcoded-base-URL proxies. */
    skipDnsValidation?: boolean;
    /** Per-connection base transport, e.g. a client trusting a connection-supplied CA certificate. */
    transport?: (context: ExecutionContext) => Promise<typeof fetch | undefined>;
    /** Deliberate provider-specific timeout override; defaults to the shared 30-second budget. */
    timeoutMs?: number;
    /** Native redirect policy override; guarded manual following remains the default. */
    redirect?: RequestRedirect;
    /** Deliberate provider-specific response byte cap; defaults to the shared 20 MiB limit. */
    maxResponseBytes?: number;
}
export declare function createProviderProxyUrl(baseUrl: string, endpointInput: unknown, queryInput?: unknown, allowedOrigins?: readonly string[]): URL;
export declare function normalizeProviderProxyEndpoint(endpointInput: unknown, allowedOrigins?: readonly string[]): string;
export declare function normalizeProviderProxyQuery(queryInput: unknown): Record<string, string>;
export declare function normalizeProviderProxyHeaders(headersInput: unknown): Headers;
interface ReadProviderProxyResponseOptions {
    maxBytes?: number;
}
export declare function readProviderProxyResponse(response: Response, options?: ReadProviderProxyResponseOptions): Promise<ProxyResponse>;
export declare function readProviderProxyErrorMessage(response: Response, fallbackMessage: string): Promise<string>;
/**
 * Map a proxy failure to its result. `headers` are the provider's response headers when it answered
 * with an error; they sit beside `details.status` exactly as a success carries them beside `status`.
 */
export declare function toProviderProxyError(error: unknown, fallbackMessage: string, headers?: Record<string, string>): ProxyExecutionResult;
export declare function defineProviderProxy(input: ProviderProxyDefinition): ProviderProxyExecutor;
/** Match a normalized provider proxy endpoint against one or more path prefixes. */
export declare function providerProxyEndpointPrefixes(...prefixes: string[]): (endpoint: string) => boolean;
export declare function credentialProviderProxyBaseUrl(...fields: string[]): ProviderProxyBaseUrlResolver;
/** Inject a credential field into a JSON object body, rejecting raw or non-object payloads. */
export declare function injectProviderProxyJsonBodyField(body: unknown, name: string, value: string): Record<string, unknown>;
export {};
