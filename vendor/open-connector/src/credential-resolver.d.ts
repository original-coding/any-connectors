import type { IConnectionStore, StoredLocalConnection } from "./connection-store.ts";
import type { ProviderHttpDispatchOptions } from "./core/provider-http-dispatch.ts";
import type { ResolvedCredential } from "./core/types.ts";
import type { IOAuthCredentialRefresher } from "./oauth/oauth-credential-refresh-service.ts";
type OAuthCredential = Extract<ResolvedCredential, {
    authType: "oauth2";
}>;
interface CredentialResolverOptions {
    store: IConnectionStore;
    oauthCredentials?: IOAuthCredentialRefresher;
    providerHttpDispatch?: ProviderHttpDispatchOptions;
}
/** Resolves stored credentials and owns refresh coalescing and revision-safe persistence. */
export declare class CredentialResolver {
    private readonly store;
    private readonly oauthCredentials?;
    private readonly providerHttpDispatch?;
    private readonly oauthCredentialRefreshes;
    private readonly disconnectingConnections;
    constructor(options: CredentialResolverOptions);
    resolve(connection: StoredLocalConnection): Promise<ResolvedCredential>;
    /** Read an active refresh before deleting its connection, so revocation can use the rotated token. */
    getPendingRefresh(connection: StoredLocalConnection): Promise<OAuthCredential> | undefined;
    /** Keep new refreshes out of a disconnect while allowing an existing refresh to finish. */
    withDisconnect<T>(connectionId: string | undefined, work: () => Promise<T>): Promise<T>;
    private resolveOAuthCredential;
    private refreshOAuthCredential;
}
export declare function isOAuthCredentialExpired(credential: Extract<ResolvedCredential, {
    authType: "oauth2";
}>, refreshWindowMs?: number): boolean;
export {};
