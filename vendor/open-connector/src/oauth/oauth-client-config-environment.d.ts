import type { OAuth2AuthDefinition, ProviderDefinition } from "../core/types.ts";
/**
 * An application OAuth client a deployment sets through `OAUTH_<SERVICE>_*` variables instead of the admin API.
 * The values are raw: the config service validates them as it validates an admin API write.
 */
export interface EnvironmentOAuthClient {
    service: string;
    auth: OAuth2AuthDefinition;
    /** `OAUTH_<SERVICE>`, the prefix every variable of this service starts with. */
    prefix: string;
    clientIdVariable: string;
    clientSecretVariable: string;
    scopesVariable: string;
    redirectUriVariable: string;
    /** Variable name of each client config field the provider declares, by field key. */
    fieldVariables: Record<string, string>;
    clientId: string;
    /** Empty for a public client (`tokenEndpointAuthMethod: "none"`) that sets only the client id. */
    clientSecret: string;
    /** Scope subset from `OAUTH_<SERVICE>_SCOPES`; unset means the provider defaults. */
    requestedScopes?: string[];
    /** Redirect URI override from `OAUTH_<SERVICE>_REDIRECT_URI`; unset means the runtime callback. */
    redirectUri?: string;
    /** Client config field values set by the environment, by field key, whatever their storage location. */
    fields: Record<string, string>;
}
type ProviderEntry = Pick<ProviderDefinition, "service" | "auth">;
/** What one variable name sets. */
type VariableMeaning = {
    service: string;
    part: "clientId" | "clientSecret" | "scopes" | "redirectUri";
} | {
    service: string;
    part: "field";
    key: string;
};
/**
 * The variable prefix of a service: `OAUTH_` and the service id upper-cased, with `-` written as `_`
 * because a hyphen is not valid in an environment variable name.
 */
export declare function oauthClientEnvironmentPrefix(service: string): string;
/**
 * The variable suffix of a client config field: its key in upper snake case, so `primarySignatureKey` is read
 * from `OAUTH_<SERVICE>_PRIMARY_SIGNATURE_KEY`.
 */
export declare function oauthClientEnvironmentFieldSuffix(key: string): string;
/**
 * The string-valued `OAUTH_` entries of an environment, sorted by name, for a cache key. Non-string entries, such
 * as the `OAUTH_KV` binding or the `OAUTH_PROVIDER` helpers the OAuth provider library adds, are left out, so
 * they never change the key.
 */
export declare function listOAuthClientEnvironmentVariables(environment: object): [string, string][];
/**
 * Every variable name the OAuth2 providers of a catalog read, with what it sets, and the prefix of each OAuth2
 * service. A name that two providers, or one provider twice, would read has several meanings. Only OAuth2
 * providers count, so a provider without OAuth2 never makes a name ambiguous.
 */
export declare function describeOAuthClientEnvironment(providers: readonly ProviderEntry[]): {
    meanings: Map<string, VariableMeaning[]>;
    oauthPrefixes: Map<string, string>;
};
/**
 * Why a variable name cannot be read unambiguously, or undefined when it can: it has several meanings, or it is
 * a field of one service whose name lies under the prefix of another OAuth2 service.
 */
export declare function describeOAuthClientVariableAmbiguity(name: string, { meanings, oauthPrefixes }: ReturnType<typeof describeOAuthClientEnvironment>): string | undefined;
/**
 * Read the application OAuth clients an environment sets. Per OAuth2 provider `<SERVICE>`, it reads
 * `OAUTH_<SERVICE>_CLIENT_ID`, `_CLIENT_SECRET`, `_SCOPES` (comma- or space-separated), `_REDIRECT_URI`
 * and `OAUTH_<SERVICE>_<FIELD>` for each client config field the provider declares, `<FIELD>` being the
 * field key in upper snake case. A blank value counts as unset. Other `OAUTH_` names, such as the `OAUTH_KV`
 * binding, are ignored, unless they end in one of the four fixed suffixes or lie under the prefix of a service
 * the environment configures.
 *
 * Throws, naming the variable, when a name maps to no OAuth2 provider or is ambiguous, when a fixed name such as
 * `OAUTH_CLIENT_ID` lacks a service name, when a value is not a string, when only part of a client is set (a
 * public client may set the client id alone), or when the provider requires a field that has no default and no
 * value.
 */
export declare function readOAuthClientEnvironment(environment: object, providers: readonly ProviderEntry[]): EnvironmentOAuthClient[];
export {};
