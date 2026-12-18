import type { OAuth2AuthDefinition } from "../core/types.ts";
import type { OAuthClientConfigInput } from "../oauth/oauth-client-config-service.ts";
import type { McpOAuthClientMetadata } from "./definition.ts";
export interface McpOAuthSetup {
    definition: OAuth2AuthDefinition;
    client: OAuthClientConfigInput;
}
/** Discover public OAuth endpoints and register a PKCE client when the administrator did not supply one. */
export declare function prepareMcpOAuth(endpoint: string, redirectUri: string, client: OAuthClientConfigInput | undefined, clientMetadata: McpOAuthClientMetadata, signal?: AbortSignal): Promise<McpOAuthSetup>;
