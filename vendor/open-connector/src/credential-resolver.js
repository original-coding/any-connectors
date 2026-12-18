import { ConnectionError } from "./connection-error.js";
import { measureExecutionPhase } from "./core/execution-timing.js";
import { withProviderHttpDispatchResult } from "./providers/provider-runtime.js";
const OAUTH_REFRESH_PERSIST_ATTEMPTS = 3;
/**
 * Lays a refresh result onto the connection's current credential. A refresh owns the token
 * fields and the metadata keys it changed; everything else on `current` belongs to whoever
 * bumped the revision and is kept.
 */
function mergeRefreshedOAuthCredential(current, spent, refreshed) {
    const metadata = { ...current.metadata };
    for (const [key, value] of Object.entries(refreshed.metadata)) {
        if (JSON.stringify(value) !== JSON.stringify(spent.metadata[key]))
            metadata[key] = value;
    }
    // A successful refresh proves the authorization is live, so a concurrent refusal's mark is stale.
    delete metadata.oauthReauthRequired;
    return {
        ...current,
        accessToken: refreshed.accessToken,
        tokenType: refreshed.tokenType,
        expiresAt: refreshed.expiresAt,
        refreshToken: refreshed.refreshToken,
        providerSecret: refreshed.providerSecret,
        metadata,
    };
}
/** Resolves stored credentials and owns refresh coalescing and revision-safe persistence. */
export class CredentialResolver {
    store;
    oauthCredentials;
    providerHttpDispatch;
    oauthCredentialRefreshes = new Map();
    disconnectingConnections = new Set();
    constructor(options) {
        this.store = options.store;
        this.oauthCredentials = options.oauthCredentials;
        this.providerHttpDispatch = options.providerHttpDispatch;
    }
    async resolve(connection) {
        return connection.credential.authType === "oauth2"
            ? this.resolveOAuthCredential(connection, connection.credential)
            : connection.credential;
    }
    /** Read an active refresh before deleting its connection, so revocation can use the rotated token. */
    getPendingRefresh(connection) {
        const credential = connection.credential;
        return credential.authType === "oauth2"
            ? this.oauthCredentialRefreshes.get(oauthRefreshKey(connection.id, credential))
            : undefined;
    }
    /** Keep new refreshes out of a disconnect while allowing an existing refresh to finish. */
    async withDisconnect(connectionId, work) {
        if (!connectionId)
            return work();
        if (this.disconnectingConnections.has(connectionId))
            throw new ConnectionError("connection_changed", "The connection is being disconnected.");
        this.disconnectingConnections.add(connectionId);
        try {
            return await work();
        }
        finally {
            this.disconnectingConnections.delete(connectionId);
        }
    }
    async resolveOAuthCredential(connection, credential) {
        if (this.disconnectingConnections.has(connection.id))
            throw new ConnectionError("connection_changed", "The connection is being disconnected.");
        const service = connection.service;
        if (credential.metadata.oauthReauthRequired === true) {
            throw new ConnectionError("oauth_reauth_required", `OAuth authorization is no longer valid. Reconnect ${service}.`);
        }
        if (!isOAuthCredentialExpired(credential)) {
            return credential;
        }
        if (!credential.refreshToken) {
            throw new ConnectionError("oauth_token_expired", `${service} OAuth access token expired and no refresh token is available. Reconnect ${service}.`);
        }
        const refresher = this.oauthCredentials;
        if (!refresher) {
            throw new ConnectionError("oauth_refresh_unavailable", `${service} OAuth access token expired and this runtime cannot refresh it.`);
        }
        return measureExecutionPhase("oauthRefreshMs", async () => {
            // Single-flight on the refresh token being spent, not the row revision: a single-use
            // (rotating) refresh token must reach the provider once even when an unrelated write
            // bumps the revision mid-refresh. A new authorization must refresh independently,
            // even when the provider reuses the same refresh token across reconnects.
            const refreshKey = oauthRefreshKey(connection.id, credential);
            const currentRefresh = this.oauthCredentialRefreshes.get(refreshKey);
            if (currentRefresh) {
                return currentRefresh;
            }
            const refresh = this.refreshOAuthCredential(connection, credential, refresher);
            this.oauthCredentialRefreshes.set(refreshKey, refresh);
            try {
                return await refresh;
            }
            finally {
                if (this.oauthCredentialRefreshes.get(refreshKey) === refresh) {
                    this.oauthCredentialRefreshes.delete(refreshKey);
                }
            }
        });
    }
    async refreshOAuthCredential(connection, credential, refresher) {
        const selected = await this.store.get(connection.service, connection.connectionName);
        if (this.disconnectingConnections.has(connection.id)) {
            throw new ConnectionError("connection_changed", "The connection is being disconnected.");
        }
        if (selected?.source === "saas" ||
            selected?.id !== connection.id ||
            selected.credential.authType !== "oauth2" ||
            selected.credential.accessToken !== credential.accessToken ||
            selected.credential.refreshToken !== credential.refreshToken ||
            selected.credential.metadata.oauthAuthorizationId !== credential.metadata.oauthAuthorizationId) {
            throw new ConnectionError("connection_not_found", `${connection.service} connection changed before its OAuth credential could refresh.`);
        }
        const { id, revision, service, connectionName } = selected;
        const spent = selected.credential;
        let nextCredential;
        try {
            nextCredential = await withProviderHttpDispatchResult({ operation: "oauth", service, connectionId: id, connectionName }, () => refresher.refresh(service, spent), this.providerHttpDispatch);
        }
        catch (error) {
            if (error instanceof ConnectionError && error.code === "oauth_reauth_required") {
                // The revision fence prevents a late refusal from marking a replacement authorization as expired.
                await this.store.updateCredential({
                    id,
                    revision,
                    service,
                    connectionName,
                    credential: { ...spent, metadata: { ...spent.metadata, oauthReauthRequired: true } },
                }, true);
            }
            throw error;
        }
        // The provider has now spent the old refresh token. With rotating single-use refresh
        // tokens, discarding `nextCredential` loses the connection for good, so a lost
        // revision race re-reads the row and lands the refreshed token fields on the latest
        // revision, as long as that row still holds the credential this refresh spent.
        let target = { ...selected, source: "local", credential: nextCredential };
        for (let attempt = 0; attempt < OAUTH_REFRESH_PERSIST_ATTEMPTS; attempt++) {
            if (await this.store.updateCredential(target, true))
                return target.credential;
            const current = await this.store.get(service, connectionName);
            if (current?.source === "saas" ||
                current?.id !== id ||
                current.credential.authType !== "oauth2" ||
                current.credential.refreshToken !== spent.refreshToken ||
                current.credential.metadata.oauthAuthorizationId !== spent.metadata.oauthAuthorizationId) {
                break;
            }
            target = {
                ...current,
                credential: mergeRefreshedOAuthCredential(current.credential, spent, nextCredential),
            };
        }
        throw new ConnectionError("connection_not_found", `${service} connection changed while its OAuth credential was refreshing. Retry the action.`);
    }
}
function oauthRefreshKey(connectionId, credential) {
    return JSON.stringify([connectionId, credential.refreshToken, credential.metadata.oauthAuthorizationId]);
}
export function isOAuthCredentialExpired(credential, refreshWindowMs = 60_000) {
    if (!credential.expiresAt) {
        return false;
    }
    const expiresAt = Date.parse(credential.expiresAt);
    return Number.isFinite(expiresAt) && expiresAt <= Date.now() + refreshWindowMs;
}
