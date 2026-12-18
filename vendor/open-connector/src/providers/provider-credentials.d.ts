import type { ExecutionContext, ResolvedCredential } from "../core/types.ts";
interface BearerCredential {
    tokenType: string;
    accessToken: string;
}
/**
 * Return a configured API key credential for a provider or throw an execution
 * error before making provider API calls.
 */
export declare function requireApiKeyCredential(context: ExecutionContext, service: string): Promise<Extract<ResolvedCredential, {
    authType: "api_key";
}>>;
/**
 * Return a configured OAuth credential for a provider or throw an execution
 * error before making provider API calls.
 */
export declare function requireOAuthCredential(context: ExecutionContext, service: string): Promise<Extract<ResolvedCredential, {
    authType: "oauth2";
}>>;
/**
 * Return configured custom credential values for a provider.
 */
export declare function requireCustomCredential(context: ExecutionContext, service: string): Promise<Extract<ResolvedCredential, {
    authType: "custom_credential";
}>>;
/**
 * Return a bearer token from either OAuth or API key credentials.
 */
export declare function requireBearerCredential(context: ExecutionContext, service: string): Promise<BearerCredential>;
export {};
