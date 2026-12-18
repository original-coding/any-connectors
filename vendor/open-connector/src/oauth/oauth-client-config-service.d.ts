import type { CatalogStore } from "../catalog-store.ts";
import type { OAuth2AuthDefinition } from "../core/types.ts";
import type { EnvironmentOAuthClient } from "./oauth-client-config-environment.ts";
/**
 * OAuth client configuration supplied by an open-source runtime user.
 */
export type OAuthClientConfig = {
    service: string;
    clientId: string;
    clientSecret: string;
    /** Non-empty provider-declared scope subset to request. Omit to use every provider default. */
    requestedScopes?: string[];
    /**
     * Absolute redirect URI registered with the provider in place of the runtime's
     * `<origin>/oauth/callback`; any scheme (a custom app scheme, RFC 8252 §7.1).
     * Omit to use the runtime callback.
     */
    redirectUri?: string;
    extra: Record<string, string>;
    secretExtra: Record<string, string>;
};
export interface OAuthClientSnapshot extends OAuthClientConfig {
    /** Resolve the primary client secret for this client id when using the snapshot. */
    useDeploymentSecret?: true;
}
export interface OAuthClientConfigInput {
    clientId: string;
    clientSecret?: string;
    /** Non-empty provider-declared scope subset to request. Omit to use every provider default. */
    requestedScopes?: string[];
    /** Absolute redirect URI override, any scheme. Omit to use the runtime callback. */
    redirectUri?: string;
    extra?: Record<string, unknown>;
    secretExtra?: Record<string, unknown>;
}
/**
 * Where the application OAuth client of a service comes from: deployment environment variables, or the
 * config stored through the admin API.
 */
export type OAuthClientConfigSource = "environment" | "stored";
/**
 * OAuth client config summary safe to return to the local console.
 */
export interface OAuthClientConfigSummary {
    service: string;
    configured: boolean;
    customClientAvailable: boolean;
    clientId: string | null;
    /** Redirect URI the provider must send the browser to: the configured override, else the runtime callback. */
    expectedRedirectUri: string;
    /** Configured redirect URI override, or null when the runtime callback is used. */
    redirectUri: string | null;
    /** Required client inputs absent from the stored configuration; never contains values. */
    missingFields: string[];
    auth: OAuth2AuthDefinition;
    requestedScopes: string[] | null;
    effectiveScopes: string[];
    extra: Record<string, string>;
    /** Source of the effective client, or null when none is configured. */
    configSource: OAuthClientConfigSource | null;
}
interface OAuthClientConfigServiceOptions {
    catalog: CatalogStore;
    origin: string;
    store: IOAuthClientConfigStore;
    isCustomClientConfigAvailable?: (service: string) => boolean;
    /**
     * Application clients set by the deployment environment. Each one takes precedence over a stored
     * config for its service, and the admin API refuses to change or delete that service's config.
     */
    environmentClients?: readonly EnvironmentOAuthClient[];
}
/**
 * Storage contract for local OAuth client configs.
 */
export interface IOAuthClientConfigStore {
    get(service: string): Promise<OAuthClientConfig | undefined>;
    set(config: OAuthClientConfig): Promise<void>;
    delete(service: string): Promise<void>;
    list(excludedServices?: ReadonlySet<string>): Promise<OAuthClientConfig[]>;
}
/**
 * Manages user-provided OAuth app client configuration.
 *
 * The open-source runtime intentionally requires users to bring their own
 * OAuth app. Managed OAuth clients are intentionally outside this local runtime.
 */
export declare class OAuthClientConfigService {
    private static readonly callbackPath;
    private readonly catalog;
    private readonly origin;
    private readonly store;
    private readonly isCustomClientConfigAvailable;
    private readonly environmentClients;
    /**
     * Throws, naming the variable, when an environment client fails the validation an admin API write of the same
     * values would fail.
     */
    constructor(input: OAuthClientConfigServiceOptions);
    listConfigs(): Promise<OAuthClientConfigSummary[]>;
    getSummary(service: string): Promise<OAuthClientConfigSummary>;
    getConfig(service: string): Promise<OAuthClientConfig | undefined>;
    snapshotEnvironmentClient(config: OAuthClientConfig): OAuthClientSnapshot | undefined;
    upsertConfig(input: OAuthClientConfigInput & {
        service: string;
    }): Promise<OAuthClientConfigSummary>;
    normalizeConfig(service: string, input: OAuthClientConfigInput, auth?: OAuth2AuthDefinition): OAuthClientConfig;
    deleteConfig(service: string): Promise<{
        service: string;
        configured: false;
    }>;
    /**
     * The redirect URI an authorization request and its code exchange carry: the
     * config's override when it has one, else the runtime's own callback route.
     */
    expectedRedirectUri(service: string, config?: Pick<OAuthClientConfig, "redirectUri">): string;
    resolveEndpointUrl(service: string, endpointUrl: string, config: OAuthClientConfig): string;
    getOAuthDefinition(service: string): OAuth2AuthDefinition;
    /** Resolve the scopes an authorization request should send. */
    getEffectiveScopes(service: string, config: OAuthClientConfig): string[];
    /** The environment client of a service, which shadows its stored config, else the stored config. */
    private readConfig;
    private resolveConfig;
    /**
     * Validate an environment client exactly as an admin API write of the same values. The redirect URI is
     * checked on its own first so the error can name its variable.
     */
    private normalizeEnvironmentClient;
    private assertNotFromEnvironment;
    private listOAuthProviders;
    private toSummary;
}
/** Keep consent-time settings while resolving the current secret for a deployment-managed client. */
export declare function resolveOAuthClientSnapshot(configs: OAuthClientConfigService, service: string, snapshot?: OAuthClientSnapshot): Promise<OAuthClientConfig | undefined>;
/** Read a connection-scoped OAuth client config stored in credential metadata. */
export declare function readOAuthClientConfigMetadata(service: string, metadata: Record<string, unknown>): OAuthClientSnapshot | undefined;
/**
 * Error with a stable code suitable for HTTP responses.
 */
export declare class OAuthClientConfigError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/** Add connection prerequisites without rejecting unknown or reduced requested scopes. */
export declare function resolveRequestedOAuthScopes(auth: OAuth2AuthDefinition, scopes?: string[]): string[];
export {};
