import { ConnectionError } from "./connection-error.js";
import { optionalString } from "./core/cast.js";
import { normalizeCredentialValues } from "./core/credential-fields.js";
import { apiKeyCredentialFields } from "./core/provider-setup.js";
import { CredentialResolver, isOAuthCredentialExpired } from "./credential-resolver.js";
import { readOAuthScopes } from "./oauth/oauth-scopes.js";
import { providerFetch, ProviderDispatchRequestError, withProviderHttpDispatchResult, } from "./providers/provider-runtime.js";
export const defaultConnectionName = "default";
const connectionNamePattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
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
    onConnected;
    constructor(input) {
        this.providerHttpDispatch = input.providerHttpDispatch;
        this.catalog = input.catalog;
        this.oauthCredentials = input.oauthCredentials;
        this.providerLoader = input.providerLoader;
        this.store = input.store;
        this.credentials = new CredentialResolver(input);
        this.logger = input.logger;
        this.onConnected = input.onConnected;
    }
    /** List every provider's named connections, or its virtual no-auth entry. */
    async listConnections(services) {
        const configured = await this.store.list();
        const configuredByService = new Map();
        for (const connection of configured) {
            if (services && !services.has(connection.service))
                continue;
            const serviceConnections = configuredByService.get(connection.service) ?? [];
            serviceConnections.push(connection);
            configuredByService.set(connection.service, serviceConnections);
        }
        return this.catalog.providers.flatMap((provider) => !services || services.has(provider.service)
            ? this.summarizeProviderConnections(provider, configuredByService.get(provider.service) ?? [])
            : []);
    }
    /** List one provider's named connections. The first entry is the default connection when present. */
    async listConnectionsByService(service) {
        const provider = this.getProvider(service);
        const connections = (await this.store.list()).filter((connection) => connection.service === service);
        return this.summarizeProviderConnections(provider, connections);
    }
    summarizeProviderConnections(provider, connections) {
        if (connections.length > 0) {
            return connections.map((connection) => this.createConfiguredConnectionSummary(provider, connection.id, connection.connectionName, connection.credential, connection));
        }
        if (this.supportsAuth(provider, "no_auth"))
            return [this.createNoAuthConnectionSummary(provider, defaultConnectionName)];
        return [];
    }
    async listAuthenticatedServices(services) {
        const authenticated = new Set((await this.store.list())
            .filter((connection) => connection.enabled !== false && connection.credential.authType !== "no_auth")
            .map((connection) => connection.service));
        return services.filter((service) => authenticated.has(service));
    }
    async getConnectionSummary(service, connectionName) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service, connectionName);
        if (stored) {
            return this.createConfiguredConnectionSummary(provider, stored.id, stored.connectionName, stored.credential, stored);
        }
        this.assertNamedConnection(provider, stored, connectionName);
        return this.supportsAuth(provider, "no_auth") ? this.createNoAuthConnectionSummary(provider, normalizeConnectionName(connectionName)) : undefined;
    }
    async resolveConnection(service, connectionName) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service, connectionName);
        this.assertNamedConnection(provider, stored, connectionName);
        let credential = stored ? await this.credentials.resolve(stored) : undefined;
        credential ??= this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
        const summary = stored
            ? this.createConfiguredConnectionSummary(provider, stored.id, stored.connectionName, credential, stored)
            : credential
                ? this.createNoAuthConnectionSummary(provider, normalizeConnectionName(connectionName))
                : undefined;
        return {
            source: "local",
            summary,
            credential,
        };
    }
    async getCredential(service, connectionName) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service, connectionName);
        if (stored) {
            return this.credentials.resolve(stored);
        }
        this.assertNamedConnection(provider, stored, connectionName);
        return this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
    }
    assertNamedConnection(provider, connection, connectionName) {
        if (connection || !connectionName?.trim() || this.supportsAuth(provider, "no_auth")) return;
        throw new ConnectionError("connection_not_found", `${provider.service} connection not found: ${normalizeConnectionName(connectionName)}.`);
    }
    async resolveConnectionName(service, connectionNameInput) {
        if (connectionNameInput?.trim())
            return normalizeConnectionName(connectionNameInput);
        const stored = await this.store.getDefault(service);
        if (!stored)
            throw new ConnectionError("connection_not_found", `${service} has no default connection. Specify connectionName.`);
        return stored.connectionName;
    }
    /**
     * Return a per-request credential scope for one named connection.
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
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support no_auth.`);
        }
        return this.createNoAuthConnectionSummary(provider, normalizeConnectionName(input.connectionName));
    }
    async connectWithApiKey(service, input) {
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
    async setOAuthCredential(service, credential, connectionName, signal, retirementGeneration) {
        const normalized = normalizeConnectionName(connectionName);
        const generation = retirementGeneration ?? (await this.store.getRetirementGeneration(service, normalized));
        const storedCredential = await this.prepareOAuthCredential(service, credential, signal);
        const stored = await this.store.setIfCurrentGeneration(service, normalized, storedCredential, generation);
        if (!stored)
            throw new ConnectionError("connection_retired", "The connection was disconnected during authorization.");
        await this.store.ensureDefault(service, normalized);
        const current = await this.store.get(service, normalized) ?? stored;
        await this.recordHealth(current, null);
        await this.connectionSaved(current.id);
        return this.createStoredConnectionSummary(this.getAvailableProvider(service), current.id, normalized, storedCredential, current);
    }
    /** Capture the durable disconnect fence before sending the user to the provider. */
    async getRetirementGeneration(service, connectionName) {
        const name = await this.resolveConnectionName(service, connectionName);
        return this.store.getRetirementGeneration(service, name);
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
    async selectStoredConnection(service, connectionName) {
        const requested = connectionName?.trim();
        const stored = requested
            ? await this.store.get(service, normalizeConnectionName(requested))
            : await this.store.getDefault(service);
        return stored?.enabled === false ? undefined : stored;
    }
    async getStoredConnection(id) {
        const connection = await this.store.getById(id);
        if (!connection)
            throw new ConnectionError("connection_not_found", "Connection not found.");
        return connection;
    }
    async saveCredential(provider, credential, input) {
        this.assertNotCancelled(input.signal);
        const connectionName = normalizeConnectionName(input.connectionName);
        const stored = await this.store.set(provider.service, connectionName, credential);
        await this.store.ensureDefault(provider.service, connectionName);
        const current = await this.store.get(provider.service, connectionName) ?? stored;
        await this.recordHealth(current, null);
        await this.connectionSaved(current.id);
        return this.createStoredConnectionSummary(provider, current.id, connectionName, credential, current);
    }
    /** Record a service-level health result (for example a custom MCP tool sync) on one stored connection. */
    async markHealth(service, connectionName, errorCode = null) {
        const name = connectionName?.trim()
            ? normalizeConnectionName(connectionName)
            : (await this.store.getDefault(service))?.connectionName;
        if (!name) return false;
        const stored = await this.store.get(service, name);
        if (!stored || stored.enabled === false) return false;
        return this.recordHealth(stored, errorCode);
    }
    async setConnectionEnabled(service, connectionNameInput, enabled) {
        const provider = this.getProvider(service);
        const connectionName = await this.resolveConnectionName(service, connectionNameInput);
        const stored = await this.store.get(service, connectionName);
        if (!stored) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${connectionName}.`);
        }
        const updated = await this.store.setEnabled(service, connectionName, enabled === true);
        if (!updated) {
            throw new ConnectionError("connection_changed", "The connection changed before its state could be updated.");
        }
        const current = await this.store.get(service, connectionName);
        return this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current);
    }
    async setDefaultConnection(service, connectionNameInput) {
        const provider = this.getProvider(service);
        const connectionName = await this.resolveConnectionName(service, connectionNameInput);
        const stored = await this.store.get(service, connectionName);
        if (!stored) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${connectionName}.`);
        }
        const updated = await this.store.setDefault(service, connectionName);
        if (!updated) {
            throw new ConnectionError("connection_changed", "The connection changed before it could become the default.");
        }
        const current = await this.store.get(service, connectionName);
        return this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current);
    }
    async renameConnection(service, connectionNameInput, newConnectionNameInput) {
        const provider = this.getProvider(service);
        const connectionName = await this.resolveConnectionName(service, connectionNameInput);
        const newConnectionName = normalizeConnectionName(newConnectionNameInput);
        if (newConnectionName === connectionName) {
            const current = await this.store.get(service, connectionName);
            if (!current) {
                throw new ConnectionError("connection_not_found", `${service} connection not found: ${connectionName}.`);
            }
            return this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current);
        }
        const existing = await this.store.get(service, newConnectionName);
        if (existing) {
            throw new ConnectionError("connection_name_exists", `${service} connection already exists: ${newConnectionName}.`);
        }
        const moved = await this.store.rename(service, connectionName, newConnectionName);
        if (!moved) {
            throw new ConnectionError("connection_not_found", `${service} connection not found: ${connectionName}.`);
        }
        const current = await this.store.get(service, newConnectionName);
        return this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current);
    }
    async recordHealth(connection, errorCode) {
        const checkedAt = new Date().toISOString();
        const updated = await this.store.updateHealth(connection.service, connection.id, connection.revision, {
            checkedAt,
            errorCode: errorCode ?? null,
        });
        if (updated) {
            connection.healthCheckedAt = checkedAt;
            connection.healthErrorCode = errorCode ?? undefined;
        }
        return updated;
    }

    /**
     * Revalidate one stored credential through the provider's declared credential validator.
     * The health result is persisted without changing the connection revision or credential.
     */
    async checkStoredConnection(service, connectionName, signal) {
        const provider = this.getProvider(service);
        const initial = await this.selectStoredConnection(service, connectionName);
        this.assertNamedConnection(provider, initial, connectionName);
        if (!initial || initial.credential.authType === "no_auth") {
            return {
                checked: false,
                ok: false,
                connection: initial
                    ? this.createConfiguredConnectionSummary(provider, initial.id, initial.connectionName, initial.credential, initial)
                    : this.supportsAuth(provider, "no_auth") ? this.createNoAuthConnectionSummary(provider, normalizeConnectionName(connectionName)) : undefined,
            };
        }
        const validators = await this.providerLoader.loadCredentialValidators(service);
        const authType = initial.credential.authType;
        const validator = authType === "api_key" ? validators?.apiKey
            : authType === "custom_credential" ? validators?.customCredential
                : authType === "oauth2" ? validators?.oauth2 : undefined;
        if (!validator) {
            return {
                checked: false,
                ok: false,
                connection: this.createConfiguredConnectionSummary(provider, initial.id, initial.connectionName, initial.credential, initial),
            };
        }
        let credential = initial.credential;
        let errorCode;
        try {
            if (credential.authType === "oauth2") {
                credential = await this.credentials.resolve(initial);
            }
            const options = this.createValidatorOptions(signal);
            if (credential.authType === "api_key") {
                await this.runCredentialValidator(service, () => validator({ apiKey: credential.apiKey, values: credential.values }, options), signal);
            } else if (credential.authType === "custom_credential") {
                await this.runCredentialValidator(service, () => validator({ values: credential.values }, options), signal);
            } else {
                await this.runCredentialValidator(service, () => validator(credential, options), signal);
            }
        } catch (error) {
            if (signal?.aborted) throw error;
            errorCode = error instanceof ConnectionError ? error.code : "credential_verification_failed";
        }
        const current = await this.selectStoredConnection(service, connectionName);
        if (!current || current.id !== initial.id) {
            return {
                checked: false,
                ok: false,
                errorCode,
                connection: current
                    ? this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current)
                    : undefined,
            };
        }
        await this.recordHealth(current, errorCode ?? null);
        return {
            checked: true,
            ok: !errorCode,
            errorCode,
            connection: this.createConfiguredConnectionSummary(provider, current.id, current.connectionName, current.credential, current),
        };
    }

    /** Notify integrations only after a local connection has been durably saved. */
    async connectionSaved(connectionId) {
        if (!this.onConnected)
            return;
        const stored = await this.getStoredConnection(connectionId);
        if (stored.enabled === false || stored.credential.authType === "no_auth")
            return;
        const summary = this.createStoredConnectionSummary(this.getProvider(stored.service), stored.id, stored.connectionName, stored.credential, stored);
        await this.onConnected(summary, stored.credential);
    }
    async disconnect(service, connectionNameInput, options = {}) {
        const connectionName = await this.resolveConnectionName(service, connectionNameInput);
        // The credential is read before the delete and revoked after it: a delete the store
        // refuses then ends nothing at the provider, where revoking first would leave a dead
        // grant behind a row that stays.
        let stored;
        try {
            stored = await this.store.get(service, connectionName);
        }
        catch (error) {
            this.logger?.warn({ service, connectionName, error: describeError(error) }, "oauth token revocation skipped");
            throw error;
        }
        return this.credentials.withDisconnect(stored?.id, async () => {
            if (stored && stored.credential.authType === "oauth2") {
                const credential = stored.credential;
                const refresh = this.credentials.getPendingRefresh(stored);
                if (refresh) {
                    // A failed early refresh can leave the original access token usable for revocation.
                    const refreshed = await refresh.catch(() => credential);
                    const current = await this.store.get(service, connectionName);
                    if (current?.id !== stored.id ||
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
            const revoked = options.revoke !== true ? "skipped" : await this.revokeDeletedCredential(service, stored);
            const provider = this.catalog.providers.find((provider) => provider.service === service);
            if (provider && this.supportsAuth(provider, "no_auth")) {
                return { ...(await this.connectWithoutAuth(service, { connectionName })), revoked };
            }
            return { service, connectionName, configured: false, revoked };
        });
    }
    /** End a grant that was issued but never stored, such as one whose connection could not be saved. */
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
    async revokeDeletedCredential(service, stored) {
        const refresher = this.oauthCredentials;
        if (!refresher?.revoke) {
            return "unsupported";
        }
        if (!stored || stored.credential.authType !== "oauth2") {
            return "unsupported";
        }
        try {
            const outcome = await refresher.revoke(service, stored.credential);
            this.logger?.info({ service, revoked: outcome }, "oauth token revocation completed");
            return outcome;
        }
        catch (error) {
            this.logger?.warn({
                service,
                errorCode: error instanceof ConnectionError ? error.code : "oauth_token_revocation_failed",
                error: describeError(error),
            }, "oauth token revocation failed");
            return "failed";
        }
    }
    createConfiguredConnectionSummary(provider, id, connectionName, credential, connection) {
        if (credential.authType === "no_auth") {
            return {
                ...this.createNoAuthConnectionSummary(provider, connectionName),
                id,
                virtual: false,
                default: connection?.default === true,
            };
        }
        return this.createStoredConnectionSummary(provider, id, connectionName, credential, connection);
    }
    createStoredConnectionSummary(provider, id, connectionName, credential, connection) {
        const publicValues = publicCredentialValues(provider, credential);
        const summary = {
            id,
            service: provider.service,
            connectionName,
            enabled: connection?.enabled !== false,
            authType: credential.authType,
            configured: true,
            status: credential.authType === "oauth2" &&
                (credential.metadata.oauthReauthRequired === true ||
                    (!credential.refreshToken && isOAuthCredentialExpired(credential)))
                ? "reauth_required"
                : "active",
            virtual: false,
            default: connection?.default === true,
            ...(publicValues ? { publicValues } : {}),
            profile: credential.profile,
            ...(connection?.healthCheckedAt ? { healthCheckedAt: connection.healthCheckedAt } : {}),
            ...(connection?.healthErrorCode ? { healthErrorCode: connection.healthErrorCode } : {}),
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
    createNoAuthConnectionSummary(provider, connectionName = defaultConnectionName) {
        return {
            id: `${provider.service}:${connectionName}`,
            service: provider.service,
            connectionName,
            enabled: true,
            authType: "no_auth",
            configured: true,
            virtual: true,
            default: connectionName === defaultConnectionName,
            profile: this.createNoAuthProfile(provider),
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
function publicCredentialValues(provider, credential) {
    if (credential.authType === "oauth2")
        return undefined;
    const auth = provider.auth?.find((item) => item.type === credential.authType);
    const fields = credential.authType === "api_key"
        ? (auth?.extraFields ?? [])
        : credential.authType === "custom_credential"
            ? (auth?.fields ?? [])
            : [];
    const values = credential.values ?? {};
    const publicValues = {};
    for (const field of fields) {
        if (field.secret === true)
            continue;
        const value = values[field.key];
        if (value !== undefined && value !== null && value !== "")
            publicValues[field.key] = value;
    }
    return Object.keys(publicValues).length > 0 ? publicValues : undefined;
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
