import type { OAuthClientConfigInput } from "../oauth/oauth-client-config-service.ts";
import type { CustomMcpConfig, CustomMcpRegistration, McpOAuthClientMetadata } from "./definition.ts";
interface PreparedMcpRegistration {
    config: CustomMcpConfig;
    oauthClient?: OAuthClientConfigInput;
}
/** Validate the fixed endpoint and prepare authentication before publishing a provider. */
export declare function prepareMcpRegistration(input: CustomMcpRegistration, service: string, redirectUri: string, clientMetadata: McpOAuthClientMetadata, signal?: AbortSignal): Promise<PreparedMcpRegistration>;
export {};
