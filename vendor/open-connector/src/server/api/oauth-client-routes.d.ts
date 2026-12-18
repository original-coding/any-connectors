import type { OAuthClientRecord, IOAuthClientStore, IOAuthCodeStore, IOAuthTokenStore } from "../storage/oauth-as-stores.ts";
import type { RuntimeTokenService } from "../storage/runtime-token-service.ts";
import { Hono } from "hono";
/**
 * Administrator routes for manually registered OAuth clients (the third
 * registration mode next to DCR and CIMD). Client secrets are stored hashed
 * and returned exactly once, at creation and at rotation.
 */
export interface OAuthClientSummary {
    clientId: string;
    clientName: string;
    registrationType: "dcr" | "cimd" | "manual";
    redirectUris: string[];
    scopes: string[];
    tokenEndpointAuthMethod: "none" | "client_secret_basic" | "client_secret_post";
    hasSecret: boolean;
    metadataDocumentUrl?: string;
    createdAt: string;
    rotatedAt?: string;
}
interface OAuthClientRoutesOptions {
    clients: IOAuthClientStore;
    tokens: IOAuthTokenStore;
    runtimeTokens: RuntimeTokenService;
    codes: IOAuthCodeStore;
}
export declare function toClientSummary(record: OAuthClientRecord): OAuthClientSummary;
export declare function createOAuthClientRoutes({ clients, codes, tokens, runtimeTokens }: OAuthClientRoutesOptions): Hono;
export {};
