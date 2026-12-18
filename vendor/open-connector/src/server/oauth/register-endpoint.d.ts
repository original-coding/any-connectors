import type { IOAuthClientStore, IOAuthTokenStore } from "../storage/oauth-as-stores.ts";
import type { OAuthServerConfig } from "./config.ts";
import type { Context } from "hono";
/**
 * Dynamic client registration (RFC 7591). Open registration is the MCP default;
 * the endpoint is rate limited at the router. Clients authenticated with a
 * secret get one generated for them; the plaintext is returned exactly once.
 */
export interface RegisterDependencies {
    config: OAuthServerConfig;
    clients: IOAuthClientStore;
    tokens: IOAuthTokenStore;
}
export declare class RegistrationError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function handleRegisterPost(context: Context, deps: RegisterDependencies): Promise<Response>;
