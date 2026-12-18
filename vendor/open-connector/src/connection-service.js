import { ConnectionError } from "./connection-error.js";
import { optionalString } from "./core/cast.js";
import { normalizeCredentialValues } from "./core/credential-fields.js";
import { apiKeyCredentialFields } from "./core/provider-setup.js";
import { CredentialResolver, isOAuthCredentialExpired } from "./credential-resolver.js";
import { readOAuthScopes } from "./oauth/oauth-scopes.js";
import { providerFetch, ProviderDispatchRequestError, withProviderHttpDispatchResult, } from "./providers/provider-runtime.js";
export const defaultConnectionName = "default";
const connectionNamePattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
function assertDefaultConnectionName(value) {
    if (value === undefined || value === null)
        return;
    const name = typeof value === "string" ? value.trim() : value;
    if (name === "" || name === defaultConnectionName)
        return;
    throw new ConnectionError("unsupported_connection_name", "Only the default connection is supported.");
}
function assertDefaultStoredConnection(connection) {
    if (connection && connection.connectionName !== defaultConnectionName) {
        throw new ConnectionError("unsupported_connection_name", "Only the default connection is supported.");
    }
    return connection;
}
/**
 * Coordinates local provider connection state.
 *
 * No-auth providers are treated as virtual connections so open-source users can
 * run public actions without configuration.
 */
export class ConnectionService {
    providerHttpDispatch;
    catalog;
    credentials;
    oauthCredentials;
    providerLoader;
    store;
    logger;
    marketplace;
    onConnected;
    constructor(input) {
        this.providerHttpDispatch = input.providerHttpDispatch;
        this.catalog = input.catalog;
        this.oauthCredentials = input.oauthCredentials;
        this.providerLoader = input.providerLoader;
        this.store = input.store;
        this.credentials = new CredentialResolver(input);
        this.logger = input.logger;
        this.marketplace = input.marketplace;
        this.onConnected = input.onConnected;
    }
    /** `within` limits every lookup to one scope; omit it only for operator views. */
    async listConnections(services, within) {
        const configured = (await this.store.list(within)).filter((connection) => connection.connectionName === defaultConnectionName);
        const configuredByService = new Map();
        for (const connection of configured) {
            if (services && !services.has(connection.service))
                continue;
            const serviceConnections = configuredByService.get(connection.service) ?? [];
            serviceConnections.push(connection);
            configuredByService.set(connection.service, serviceConnections);
        }
        const preferences = within?.scope === undefined ? await this.loadProviderPreferences() : new Map();
        return this.catalog.providers.flatMap((provider) => !services || services.has(provider.service)
            ? this.summarizeProviderConnections(provider, configuredByService.get(provider.service) ?? [], preferences)
            : []);
    }
    async listConnectionsByService(service, within) {
        const provider = this.getProvider(service);
        const connections = (await this.store.list(within)).filter((connection) => connection.service === service && connection.connectionName === defaultConnectionName);
        const preferences = within?.scope === undefined ? await this.loadProviderPreferences() : new Map();
        return this.summarizeProviderConnections(provider, connections, preferences);
    }
    /**
     * List one provider's connections: the stored ones, or the virtual no-auth entry when there are
     * none, with the Marketplace entry appended after whatever already answers for the provider.
     * Only the first entry is the default.
     */
    summarizeProviderConnections(provider, connections, preferences) {
        if (connections.length > 0) {
            const stored = connections.map((connection) => connection.source === "saas"
                ? this.createManagedConnectionSummary(connection)
                : this.createConfiguredConnectionSummary(provider, connection.id, connection.connectionName, connection.credential, connection.scope));
            const marketplace = this.createMarketplaceConnectionSummary(provider, preferences);
            return marketplace ? [...stored, marketplace] : stored;
        }
        const marketplace = this.createMarketplaceConnectionSummary(provider, preferences, true);
        if (this.supportsAuth(provider, "no_auth")) {
            const noAuth = this.createNoAuthConnectionSummary(provider, defaultConnectionName);
            const secondaryMarketplace = this.createMarketplaceConnectionSummary(provider, preferences);
            return secondaryMarketplace ? [noAuth, secondaryMarketplace] : [noAuth];
        }
        return marketplace ? [marketplace] : [];
    }
    /** Read which providers the operator enabled in the Marketplace, keyed by service id. */
    async loadProviderPreferences() {
        return new Map(((await this.marketplace?.listProviderPreferences()) ?? []).map((item) => [item.service, item.enabled]));
    }
    async listAuthenticatedServices(services, within) {
        const configured = (await this.store.list(within)).filter((connection) => connection.connectionName === defaultConnectionName);
        const authenticated = new Set(configured
            .filter((connection) => connection.source === "saas" || connection.credential.authType !== "no_auth")
            .map((connection) => connection.service));
        if (within?.scope === undefined) {
            const preferences = await this.loadProviderPreferences();
            for (const service of this.marketplace?.getSnapshot()?.actionsByService.keys() ?? []) {
                if (preferences.get(service) === true)
                    authenticated.add(service);
            }
        }
        return services.filter((service) => authenticated.has(service));
    }
    async getConnectionSummary(service, connectionName, connectionId, within) {
        assertDefaultConnectionName(connectionName);
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service, connectionName, connectionId, within);
        const name = stored?.connectionName ?? normalizeConnectionName(connectionName);
        const marketplace = connectionId || within?.scope !== undefined
            ? undefined
            : await this.resolveMarketplaceSummary(provider, connectionName, Boolean(stored));
        if (marketplace)
            return marketplace;
        if (!stored && connectionName && !this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${name}.`);
        }
        if (stored?.source === "saas")
            return this.createManagedConnectionSummary(stored);
        return stored
            ? this.createConfiguredConnectionSummary(provider, stored.id, name, stored.credential, stored.scope)
            : this.supportsAuth(provider, "no_auth")
                ? this.createNoAuthConnectionSummary(provider, name)
                : undefined;
    }
    async resolveConnection(service, connectionName, connectionId, within) {
        assertDefaultConnectionName(connectionName);
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service, connectionName, connectionId, within);
        const name = stored?.connectionName ?? normalizeConnectionName(connectionName);
        const marketplace = connectionId || within?.scope !== undefined
            ? undefined
            : await this.resolveMarketplaceSummary(provider, connectionName, Boolean(stored));
        if (marketplace)
            return { source: "marketplace", summary: marketplace };
        if (!stored && connectionName && !this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${name}.`);
        }
        if (stored?.source === "saas")
            return { source: "saas", summary: this.createManagedConnectionSummary(stored), reference: stored.reference };
        let credential = stored ? await this.credentials.resolve(stored) : undefined;
        credential ??= this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
        const summary = stored
            ? this.createConfiguredConnectionSummary(provider, stored.id, name, credential, stored.scope)
            : credential
                ? this.createNoAuthConnectionSummary(provider, name)
                : undefined;
        return {
            source: "local",
            summary,
            credential,
        };
    }
    async getCredential(service, connectionName) {
        assertDefaultConnectionName(connectionName);
        const provider = this.getProvider(service);
        const name = normalizeConnectionName(connectionName);
        const stored = await this.store.get(service, name);
        if (stored?.source === "saas")
            throw new ConnectionError("unsupported_auth_type", "SaaS credentials are not available locally.");
        if (stored) {
            return this.credentials.resolve(stored);
        }
        if (connectionName && !this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${name}.`);
        }
        return this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
    }
    /**
     * Return a per-request credential scope for one connection name.
     *
     * The returned object resolves each service at most once and caches the
     * promise, so a provider that asks twice - a credential-derived base URL plus
     * an auth header, for example - costs one store read and one OAuth refresh
     * check. Caching the promise rather than its value replays a rejection
     * identically instead of retrying it.
     */
    forConnection(connectionName) {
        const resolved = new Map();
        return {
            getCredential: (service) => {
                let credential = resolved.get(service);
                if (!credential) {
                    credential = this.getCredential(service, connectionName);
                    resolved.set(service, credential);
                }
                return credential;
            },
        };
    }
    async connectWithoutAuth(service, input = {}) {
        assertDefaultConnectionName(input.connectionName);
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support no_auth.`);
        }
        return this.createNoAuthConnectionSummary(provider, normalizeConnectionName(input.connectionName));
    }
    async connectWithApiKey(service, input) {
        assertDefaultConnectionName(input.connectionName);
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "api_key")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support api_key.`);
        }
        const auth = this.getApiKeyDefinition(provider);
        const values = normalizeCredentialValues({
            fields: apiKeyCredentialFields(auth),
            values: input.values ?? {},
            createError: (message) => new ConnectionError("invalid_input", message),
        });
        const apiKey = values.apiKey;
        const credential = {
            authType: "api_key",
            apiKey,
            values,
            ...this.buildCredentialRuntimeData(provider, "api_key", apiKeyCredentialFields(auth), values, await this.validateApiKeyCredential(service, { apiKey, values }, input.signal)),
        };
        return this.saveCredential(provider, credential, input);
    }
    async connectWithCustomCredential(service, input) {
        assertDefaultConnectionName(input.connectionName);
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "custom_credential")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support custom_credential.`);
        }
        const auth = this.getCustomCredentialDefinition(provider);
        const values = normalizeCredentialValues({
            fields: auth.fields,
            values: input.values ?? {},
            preserveSecrets: true,
            createError: (message) => new ConnectionError("invalid_input", message),
        });
        const credential = {
            authType: "custom_credential",
            values,
            ...this.buildCredentialRuntimeData(provider, "custom_credential", auth.fields, values, await this.validateCustomCredential(service, { values }, input.signal)),
        };
        return this.saveCredential(provider, credential, input);
    }
    async setOAuthCredential(service, credential, connectionNameInput, signal, retirementGeneration, scope) {
        assertDefaultConnectionName(connectionNameInput);
        const connectionName = normalizeConnectionName(connectionNameInput);
        const generation = retirementGeneration ?? (await this.store.getRetirementGeneration(service, connectionName));
        const storedCredential = await this.prepareOAuthCredential(service, credential, signal);
        const stored = await this.store.setIfCurrentGeneration(service, connectionName, storedCredential, generation, scope);
        if (!stored)
            throw new ConnectionError("connection_retired", "The connection was disconnected during authorization.");
        await this.connectionSaved(stored.id);
        return this.createStoredConnectionSummary(this.getAvailableProvider(service), stored.id, connectionName, storedCredential, scope);
    }
    /** The facts a runtime grant is checked against, for callers that only hold a connection id. */
    async getConnectionGrantTarget(id) {
        const stored = await this.store.getById(id);
        return stored && stored.source !== "saas" && stored.scope !== undefined ? { id, scope: stored.scope } : { id };
    }
    /** The scope a connection was stored with, for operator paths that replace a connection by name. */
    async getStoredScope(service, connectionName) {
        return (await this.store.get(service, normalizeConnectionName(connectionName)))?.scope;
    }
    /** Capture the durable disconnect fence before sending the user to the provider. */
    async getRetirementGeneration(service, connectionName) {
        return this.store.getRetirementGeneration(service, normalizeConnectionName(connectionName));
    }
    async prepareOAuthCredential(service, credential, signal) {
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "oauth2")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support oauth2.`);
        }
        const validation = await this.validateOAuthCredential(service, credential, signal);
        this.assertNotCancelled(signal);
        return {
            ...credential,
            ...this.mergeCredentialRuntimeData(provider, "oauth2", credential, validation),
        };
    }
    async selectStoredConnection(service, name, id, within) {
        if (!id)
            return assertDefaultStoredConnection(await this.store.get(service, normalizeConnectionName(name), within));
        const connection = assertDefaultStoredConnection(await this.getStoredConnection(id, within));
        if (connection.service !== service ||
            (name !== undefined && connection.connectionName !== normalizeConnectionName(name)))
            throw new ConnectionError("connection_not_found", "The selected connection does not match this provider or alias.");
        return connection;
    }
    async getStoredConnection(id, within) {
        const connection = await this.store.getById(id, within);
        if (!connection)
            throw new ConnectionError("connection_not_found", "Connection not found.");
        return connection;
    }
    /** The stored connections of a scope, including ones whose provider has left the catalog. */
    async listStoredConnections(within) {
        return this.store.list(within);
    }
    async listManagedConnections(within) {
        return (await this.store.list(within)).map((stored) => this.createManagedConnectionSummary(stored));
    }
    async getManagedConnection(id, within) {
        return this.createManagedConnectionSummary(await this.getStoredConnection(id, within));
    }
    createManagedConnectionSummary(stored) {
        if (stored.source === "saas")
            return {
                id: stored.id,
                service: stored.service,
                connectionName: stored.connectionName,
                authType: "oauth2",
                configured: true,
                virtual: false,
                default: stored.connectionName === defaultConnectionName,
                profile: stored.profile,
                status: stored.status,
                comment: stored.comment,
                saas: stored.reference,
            };
        const credential = stored.credential;
        return {
            status: "active",
            ...this.createConfiguredConnectionSummary(this.getProvider(stored.service), stored.id, stored.connectionName, credential, stored.scope),
            comment: credential.authType !== "no_auth" && typeof credential.metadata.connectionComment === "string"
                ? credential.metadata.connectionComment
                : null,
        };
    }
    async saveCredential(provider, credential, input) {
        assertDefaultConnectionName(input.connectionName);
        const expected = input.expectedConnection;
        if (expected?.source === "saas")
            throw new ConnectionError("unsupported_auth_type", "Use the original source when reconnecting a SaaS connection.");
        const previousComment = expected?.credential.authType !== "no_auth" ? expected?.credential.metadata.connectionComment : undefined;
        if (input.comment !== undefined || previousComment !== undefined) {
            credential.metadata.connectionComment = input.comment === undefined ? previousComment : input.comment;
        }
        this.assertNotCancelled(input.signal);
        const connectionName = normalizeConnectionName(input.connectionName);
        const stored = expected
            ? await this.replaceCredential(expected, credential)
            : await this.store.set(provider.service, connectionName, credential, input.scope);
        await this.connectionSaved(stored.id);
        return this.createStoredConnectionSummary(provider, stored.id, stored.connectionName, credential, stored.scope);
    }
    /** Notify integrations only after a local connection has been durably saved. */
    async connectionSaved(connectionId) {
        if (!this.onConnected)
            return;
        const stored = await this.getStoredConnection(connectionId);
        if (stored.source === "saas" || stored.credential.authType === "no_auth")
            return;
        const summary = this.createStoredConnectionSummary(this.getProvider(stored.service), stored.id, stored.connectionName, stored.credential, stored.scope);
        await this.onConnected(summary, stored.credential);
    }
    async replaceCredential(expected, credential) {
        if (!(await this.store.updateCredential({ ...expected, credential }))) {
            throw new ConnectionError("connection_changed", "The connection changed during authorization.");
        }
        return { ...expected, credential };
    }
    async disconnect(service, connectionNameInput, options = {}) {
        assertDefaultConnectionName(connectionNameInput);
        const connectionName = normalizeConnectionName(connectionNameInput);
        // The credential is read before the delete and revoked after it: a delete the store
        // refuses (a row bound to active Trigger subscriptions) then ends nothing at the provider,
        // where revoking first would leave a dead grant behind a row that stays.
        let stored;
        if (options.revoke === true || options.within) {
            try {
                stored = await this.store.get(service, connectionName, options.within);
            }
            catch (error) {
                this.logger?.warn({ service, connectionName, error: describeError(error) }, "oauth token revocation skipped");
                throw error;
            }
            if (!stored && options.within)
                throw new ConnectionError("app_not_found", `${service} connection ${connectionName} was not found.`);
        }
        return this.credentials.withDisconnect(stored?.id, async () => {
            if (stored && stored.source !== "saas" && stored.credential.authType === "oauth2") {
                const credential = stored.credential;
                const refresh = this.credentials.getPendingRefresh(stored);
                if (refresh) {
                    // A failed early refresh can leave the original access token usable for revocation.
                    const refreshed = await refresh.catch(() => credential);
                    const current = await this.store.get(service, connectionName, options.within);
                    if (current?.source === "saas" ||
                        current?.id !== stored.id ||
                        current.credential.authType !== "oauth2" ||
                        current.credential.accessToken !== refreshed.accessToken ||
                        current.credential.refreshToken !== refreshed.refreshToken ||
                        current.credential.metadata.oauthAuthorizationId !== refreshed.metadata.oauthAuthorizationId) {
                        throw new ConnectionError("connection_changed", "The connection changed before it could be disconnected.");
                    }
                    stored = current;
                }
            }
            await this.store.delete(service, connectionName, stored);
            const revoked = options.revoke !== true ? "skipped" : await this.revokeDeletedCredential(service, connectionName, stored);
            const provider = this.catalog.providers.find((provider) => provider.service === service);
            if (provider && this.supportsAuth(provider, "no_auth")) {
                return { ...(await this.connectWithoutAuth(service, { connectionName })), revoked };
            }
            return { service, connectionName, configured: false, revoked };
        });
    }
    /** End a grant that was issued but never stored, such as one whose scope was deleted during authorization. */
    async revokeUnstoredCredential(service, credential) {
        try {
            await this.oauthCredentials?.revoke?.(service, credential);
        }
        catch (error) {
            this.logger?.warn({ service, error: describeError(error) }, "oauth token revocation failed");
        }
    }
    /**
     * End the grant at the provider once its credential is deleted here, so a
     * disconnected provider does not keep an app it no longer sees authorized.
     * Best effort by design: a provider that refuses or cannot be reached is
     * logged, and the connection the caller asked to remove is gone either way.
     */
    async revokeDeletedCredential(service, connectionName, stored) {
        const refresher = this.oauthCredentials;
        if (!refresher?.revoke) {
            return "unsupported";
        }
        const logContext = { service, connectionName };
        if (!stored || stored.source === "saas" || stored.credential.authType !== "oauth2") {
            return "unsupported";
        }
        try {
            const outcome = await refresher.revoke(service, stored.credential);
            this.logger?.info({ ...logContext, revoked: outcome }, "oauth token revocation completed");
            return outcome;
        }
        catch (error) {
            this.logger?.warn({
                ...logContext,
                errorCode: error instanceof ConnectionError ? error.code : "oauth_token_revocation_failed",
                error: describeError(error),
            }, "oauth token revocation failed");
            return "failed";
        }
    }
    createConfiguredConnectionSummary(provider, id, connectionName, credential, scope) {
        if (credential.authType === "no_auth") {
            return {
                ...this.createNoAuthConnectionSummary(provider, connectionName),
                id,
                virtual: false,
                ...(scope === undefined ? {} : { scope }),
            };
        }
        return this.createStoredConnectionSummary(provider, id, connectionName, credential, scope);
    }
    createStoredConnectionSummary(provider, id, connectionName, credential, scope) {
        const summary = {
            id,
            service: provider.service,
            connectionName,
            authType: credential.authType,
            configured: true,
            status: credential.authType === "oauth2" &&
                (credential.metadata.oauthReauthRequired === true ||
                    (!credential.refreshToken && isOAuthCredentialExpired(credential)))
                ? "reauth_required"
                : "active",
            virtual: false,
            default: connectionName === defaultConnectionName,
            profile: credential.profile,
            ...(scope === undefined ? {} : { scope }),
        };
        // Credential metadata also contains client secrets. Expose only explicitly allowed fields.
        if (credential.authType === "oauth2" && typeof credential.metadata.oauthAuthorizationId === "string") {
            summary.oauthAuthorizationId = credential.metadata.oauthAuthorizationId;
        }
        if (provider.service === "notion" && credential.authType === "oauth2") {
            const duplicatedTemplateId = optionalString(credential.metadata.duplicated_template_id);
            if (duplicatedTemplateId)
                summary.notion = { duplicatedTemplateId };
        }
        return summary;
    }
    createNoAuthConnectionSummary(provider, connectionName) {
        return {
            id: `${provider.service}:${connectionName}`,
            service: provider.service,
            connectionName,
            authType: "no_auth",
            configured: true,
            virtual: true,
            default: connectionName === defaultConnectionName,
            profile: this.createNoAuthProfile(provider),
        };
    }
    async resolveMarketplaceSummary(provider, connectionName, hasStoredSelection) {
        const marketplaceId = this.marketplace?.getSnapshot()?.definition.id;
        if (connectionName && connectionName !== (marketplaceId ? `marketplace_${marketplaceId}` : undefined)) {
            return undefined;
        }
        if (!connectionName && (hasStoredSelection || this.supportsAuth(provider, "no_auth")))
            return undefined;
        return this.createMarketplaceConnectionSummary(provider, await this.loadProviderPreferences(), !connectionName);
    }
    createMarketplaceConnectionSummary(provider, preferences, isDefault = false) {
        const snapshot = this.marketplace?.getSnapshot();
        if (!snapshot?.actionsByService.has(provider.service) || preferences.get(provider.service) !== true)
            return undefined;
        return {
            id: `marketplace:${snapshot.definition.id}:${provider.service}`,
            service: provider.service,
            connectionName: `marketplace_${snapshot.definition.id}`,
            authType: "marketplace",
            configured: true,
            virtual: true,
            default: isDefault,
            profile: {
                accountId: `marketplace:${snapshot.definition.id}:${provider.service}`,
                displayName: snapshot.definition.name,
                grantedScopes: [],
            },
            marketplace: { id: snapshot.definition.id, pricing: snapshot.definition.pricing },
        };
    }
    /** Rejects provider setup when none of its catalog actions can execute in this runtime. */
    assertProviderAvailable(service) {
        this.getAvailableProvider(service);
    }
    getProvider(service) {
        const provider = this.catalog.providers.find((provider) => provider.service === service);
        if (!provider) {
            throw new ConnectionError("unknown_service", `Unknown service: ${service}.`);
        }
        return provider;
    }
    getAvailableProvider(service) {
        const provider = this.getProvider(service);
        if (provider.actions.length > 0 && provider.execution.locallyExecutableActionCount === 0) {
            throw new ConnectionError("provider_unavailable", `${provider.displayName} is not available in this runtime.`);
        }
        return provider;
    }
    supportsAuth(provider, authType) {
        return provider.authTypes.includes(authType);
    }
    getApiKeyDefinition(provider) {
        const auth = provider.auth.find((auth) => auth.type === "api_key");
        if (!auth || auth.type !== "api_key") {
            throw new ConnectionError("unsupported_auth_type", `${provider.service} does not support api_key.`);
        }
        return auth;
    }
    getCustomCredentialDefinition(provider) {
        const auth = provider.auth.find((auth) => auth.type === "custom_credential");
        if (!auth || auth.type !== "custom_credential") {
            throw new ConnectionError("unsupported_auth_type", `${provider.service} does not support custom_credential.`);
        }
        return auth;
    }
    async validateApiKeyCredential(service, input, signal) {
        this.assertNotCancelled(signal);
        const validators = await this.providerLoader.loadCredentialValidators(service);
        return this.runCredentialValidator(service, () => validators?.apiKey?.(input, this.createValidatorOptions(signal)), signal);
    }
    async validateCustomCredential(service, input, signal) {
        this.assertNotCancelled(signal);
        const validators = await this.providerLoader.loadCredentialValidators(service);
        return this.runCredentialValidator(service, () => validators?.customCredential?.(input, this.createValidatorOptions(signal)), signal);
    }
    async validateOAuthCredential(service, credential, signal) {
        this.assertNotCancelled(signal);
        const validators = await this.providerLoader.loadCredentialValidators(service);
        return this.runCredentialValidator(service, () => validators?.oauth2?.(credential, this.createValidatorOptions(signal)), signal);
    }
    createValidatorOptions(signal) {
        return {
            fetcher: providerFetch,
            logger: this.logger,
            signal,
        };
    }
    async runCredentialValidator(service, validate, signal) {
        this.assertNotCancelled(signal);
        try {
            const result = (await withProviderHttpDispatchResult({ operation: "credential_validation", service }, validate, this.providerHttpDispatch)) ?? {};
            this.assertNotCancelled(signal);
            return result;
        }
        catch (error) {
            if (signal?.aborted) {
                throw cancelledConnectionError();
            }
            if (error instanceof ProviderDispatchRequestError)
                throw error;
            throw new ConnectionError("credential_verification_failed", error instanceof Error ? error.message : `${service} credential verification failed.`);
        }
    }
    assertNotCancelled(signal) {
        if (signal?.aborted) {
            throw cancelledConnectionError();
        }
    }
    buildCredentialRuntimeData(provider, authType, credentialFields, credentialValues, validation) {
        return {
            profile: this.createCredentialProfile(provider, authType, credentialFields, credentialValues, validation),
            metadata: {
                ...validation.metadata,
                providerAccountVerified: Boolean(validation.profile?.accountId ??
                    readLegacyString(validation.metadata, "providerAccountId") ??
                    readLegacyString(validation.metadata, "accountId")),
            },
        };
    }
    mergeCredentialRuntimeData(provider, authType, credential, validation) {
        return {
            profile: this.createCredentialProfile(provider, authType, [], {}, validation, {
                profile: credential.profile,
                metadata: credential.metadata,
            }),
            metadata: {
                ...credential.metadata,
                ...(validation.metadata ?? {}),
                // Provider validation cannot replace or invent completed consent provenance.
                oauthAuthorizationId: credential.metadata.oauthAuthorizationId,
                providerAccountVerified: Boolean(validation.profile?.accountId ??
                    readLegacyString(validation.metadata, "providerAccountId") ??
                    readLegacyString(validation.metadata, "accountId")) || credential.metadata.providerAccountVerified === true,
            },
        };
    }
    createCredentialProfile(provider, authType, credentialFields, credentialValues, validation, previous) {
        const accountId = validation.profile?.accountId ??
            readLegacyString(validation.metadata, "providerAccountId") ??
            readLegacyString(validation.metadata, "accountId") ??
            previous?.profile.accountId ??
            this.createDefaultAccountId(provider, authType, credentialFields, credentialValues);
        const displayName = validation.profile?.displayName ??
            readLegacyString(validation.metadata, "accountLabel") ??
            readLegacyString(validation.metadata, "displayName") ??
            previous?.profile.displayName ??
            this.createDefaultDisplayName(provider, authType);
        const grantedScopes = validation.profile?.grantedScopes ??
            validation.grantedScopes ??
            readOAuthScopes(validation.metadata?.scope) ??
            readOAuthScopes(previous?.metadata.scope) ??
            previous?.profile.grantedScopes;
        return {
            accountId,
            displayName,
            grantedScopes: normalizeGrantedScopes(grantedScopes),
        };
    }
    createNoAuthProfile(provider) {
        return {
            accountId: `${provider.service}:public`,
            displayName: `${provider.displayName} Public`,
            grantedScopes: [],
        };
    }
    createDefaultAccountId(provider, authType, credentialFields, credentialValues) {
        const publicFields = new Set(credentialFields.filter((field) => !field.secret).map((field) => field.key));
        const visibleValues = Object.entries(credentialValues)
            .filter(([key]) => publicFields.has(key))
            .map(([key, value]) => `${key}:${value}`);
        return visibleValues.length > 0
            ? `${provider.service}:${visibleValues.join(":")}`
            : `${provider.service}:${authType}`;
    }
    createDefaultDisplayName(provider, authType) {
        return `${provider.displayName} ${authType === "api_key" ? "API Key" : "Credential"}`;
    }
}
export function normalizeConnectionName(value) {
    const name = value?.trim() || defaultConnectionName;
    if (!connectionNamePattern.test(name)) {
        throw new ConnectionError("invalid_connection_name", "connectionName must start with a letter or digit, contain only letters, digits, underscores, or hyphens, and be at most 64 characters.");
    }
    return name;
}
function normalizeGrantedScopes(value) {
    return [...new Set((value ?? []).map((scope) => scope.trim()).filter(Boolean))];
}
function readLegacyString(metadata, key) {
    const value = metadata?.[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
function describeError(error) {
    return error instanceof Error ? error.message : String(error);
}
function cancelledConnectionError() {
    return new ConnectionError("connection_cancelled", "Credential validation was cancelled.");
}
