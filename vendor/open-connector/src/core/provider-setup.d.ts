import type { ApiKeyAuthDefinition, CredentialDefinition, OAuth2AuthDefinition, OAuthAuthorizationOption, OAuthClientConfigFieldDefinition, ProviderAuthDefinition } from "./types.ts";
/** Form metadata only. OAuth endpoints, request signing and token handling remain inside the connector. */
export type ProviderAuthSetup = {
    type: "no_auth";
} | {
    type: "api_key";
    fields: CredentialDefinition[];
} | {
    type: "custom_credential";
    /** Provider-provided display name for this auth mode, e.g. "Service Account". */
    label?: string;
    /** Provider-provided help text describing when to use this auth mode. */
    description?: string;
    fields: CredentialDefinition[];
} | {
    type: "oauth2";
    /** clientId and clientSecret carry no location; every other field names the request object it belongs to. */
    clientFields: OAuthClientConfigFieldDefinition[];
    clientSetup?: OAuth2AuthDefinition["clientSetup"];
    scopes: string[];
    supportsScopeSelection: boolean;
    /** Scopes added to every authorization request for connection validation or renewal. */
    requiredScopes?: string[];
    authorizationOptions?: OAuthAuthorizationOptionSetup[];
};
interface OAuthAuthorizationOptionSetup extends OAuthAuthorizationOption {
    required: boolean;
    defaultSelected: boolean;
}
export interface ProviderSetupLabels {
    apiKey: string;
    clientId: string;
    clientSecret: string;
}
/** Describe the inputs accepted by the existing connection and OAuth-client APIs. */
export declare function describeProviderAuth(auth: ProviderAuthDefinition, labels?: ProviderSetupLabels): ProviderAuthSetup;
/** The key itself plus the provider's extra fields, in the shape credential forms and validation share. */
export declare function apiKeyCredentialFields(auth: ApiKeyAuthDefinition, labels?: ProviderSetupLabels): CredentialDefinition[];
/** Client configuration fields in the same shape as provider-declared credential fields. */
export declare function oauthClientFields(auth: OAuth2AuthDefinition, labels?: ProviderSetupLabels): OAuthClientConfigFieldDefinition[];
export {};
