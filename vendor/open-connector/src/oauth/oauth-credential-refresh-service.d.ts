import type { ResolvedCredential } from "../core/types.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { OAuthClientConfigService } from "./oauth-client-config-service.ts";
type OAuthCredential = Extract<ResolvedCredential, {
    authType: "oauth2";
}>;
/**
 * What a disconnect did about token revocation at the provider: `done` when the
 * provider's revocation endpoint accepted the token, `failed` when it did not
 * (or could not be reached) — the credential is deleted locally either way —
 * `unsupported` when the provider declares no revocation endpoint or the
 * connection held no OAuth token to revoke, and `skipped` when the caller
 * asked to keep the grant (`revoke: false`).
 */
export type OAuthRevocationOutcome = "done" | "failed" | "unsupported" | "skipped";
export interface IOAuthCredentialRefresher {
    refresh(service: string, credential: OAuthCredential): Promise<OAuthCredential>;
    /**
     * Revoke the credential through the provider's revocation protocol: `done` or
     * `unsupported`; a refusal or an unreachable endpoint throws.
     */
    revoke?(service: string, credential: OAuthCredential): Promise<"done" | "unsupported">;
}
/**
 * Refreshes stored OAuth credentials using the user-provided local OAuth app.
 */
export declare class OAuthCredentialRefreshService implements IOAuthCredentialRefresher {
    private readonly clientConfigs;
    private readonly providerLoader?;
    constructor(clientConfigs: OAuthClientConfigService, providerLoader?: IProviderLoader);
    refresh(service: string, credential: OAuthCredential): Promise<OAuthCredential>;
    /**
     * Revoke the refresh token, or the access token when none was issued, using
     * the client configuration the credential was minted under. The provider
     * determines whether related tokens and the underlying grant are revoked.
     */
    revoke(service: string, credential: OAuthCredential): Promise<"done" | "unsupported">;
}
export {};
