import { ConnectionError } from "./connection-error.js";
import { optionalString } from "./core/cast.js";
import { normalizeCredentialValues } from "./core/credential-fields.js";
import { apiKeyCredentialFields } from "./core/provider-setup.js";
import { CredentialResolver, isOAuthCredentialExpired } from "./credential-resolver.js";
import { readOAuthScopes } from "./oauth/oauth-scopes.js";
import { providerFetch, ProviderDispatchRequestError, withProviderHttpDispatchResult, } from "./providers/provider-runtime.js";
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
    /** List every provider's single default connection (or virtual no-auth entry). */
    async listConnections(services) {
        const configuredByService = new Map((await this.store.list()).map((connection) => [connection.service, connection]));
        return this.catalog.providers.flatMap((provider) => !services || services.has(provider.service)
            ? this.summarizeProviderConnection(provider, configuredByService.get(provider.service))
            : []);
    }
    summarizeProviderConnection(provider, connection) {
        if (connection) {
            return [this.createConfiguredConnectionSummary(provider, connection.id, connection.credential, connection)];
        }
        if (this.supportsAuth(provider, "no_auth"))
            return [this.createNoAuthConnectionSummary(provider)];
        return [];
    }
    async listAuthenticatedServices(services) {
        const authenticated = new Set((await this.store.list())
            .filter((connection) => connection.credential.authType !== "no_auth")
            .map((connection) => connection.service));
        return services.filter((service) => authenticated.has(service));
    }
    async getConnectionSummary(service) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service);
        if (stored) {
            return this.createConfiguredConnectionSummary(provider, stored.id, stored.credential, stored);
        }
        return this.supportsAuth(provider, "no_auth") ? this.createNoAuthConnectionSummary(provider) : undefined;
    }
    async resolveConnection(service) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service);
        let credential = stored ? await this.credentials.resolve(stored) : undefined;
        credential ??= this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
        const summary = stored
            ? this.createConfiguredConnectionSummary(provider, stored.id, credential, stored)
            : credential
                ? this.createNoAuthConnectionSummary(provider)
                : undefined;
        return {
            source: "local",
            summary,
            credential,
        };
    }
    async getCredential(service) {
        const provider = this.getProvider(service);
        const stored = await this.selectStoredConnection(service);
        if (stored) {
            return this.credentials.resolve(stored);
        }
        return this.supportsAuth(provider, "no_auth") ? { authType: "no_auth" } : undefined;
    }
    /**
     * Return a per-request credential scope for the single default connection.
     *
     * The returned object resolves each service at most once and caches the
     * promise, so a provider that asks twice - a credential-derived base URL plus
     * an auth header, for example - costs one store read and one OAuth refresh
     * check. Caching the promise rather than its value replays a rejection
     * identically instead of retrying it.
     */
    forConnection() {
        const resolved = new Map();
        return {
            getCredential: (service) => {
                let credential = resolved.get(service);
                if (!credential) {
                    credential = this.getCredential(service);
                    resolved.set(service, credential);
                }
                return credential;
            },
        };
    }
    async connectWithoutAuth(service) {
        const provider = this.getAvailableProvider(service);
        if (!this.supportsAuth(provider, "no_auth")) {
            throw new ConnectionError("unsupported_auth_type", `${service} does not support no_auth.`);
        }
        return this.createNoAuthConnectionSummary(provider);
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
    async setOAuthCredential(service, credential, signal, retirementGeneration) {
        const generation = retirementGeneration ?? (await this.store.getRetirementGeneration(service));
        const storedCredential = await this.prepareOAuthCredential(service, credential, signal);
        const stored = await this.store.setIfCurrentGeneration(service, storedCredential, generation);
        if (!stored)
            throw new ConnectionError("connection_retired", "The connection was disconnected during authorization.");
        await this.recordHealth(stored, null);
        await this.connectionSaved(stored.id);
        return this.createStoredConnectionSummary(this.getAvailableProvider(service), stored.id, storedCredential, stored);
    }
    /** Capture the durable disconnect fence before sending the user to the provider. */
    async getRetirementGeneration(service) {
        return this.store.getRetirementGeneration(service);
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
    async selectStoredConnection(service) {
        return await this.store.get(service);
    }
    async getStoredConnection(id) {
        const connection = await this.store.getById(id);
        if (!connection)
            throw new ConnectionError("connection_not_found", "Connection not found.");
        return connection;
    }
    async saveCredential(provider, credential, input) {
        this.assertNotCancelled(input.signal);
        const stored = await this.store.set(provider.service, credential);
        await this.recordHealth(stored, null);
        await this.connectionSaved(stored.id);
        return this.createStoredConnectionSummary(provider, stored.id, credential, stored);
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
    async checkStoredConnection(service, signal) {
        const provider = this.getProvider(service);
        const initial = await this.selectStoredConnection(service);
        if (!initial || initial.credential.authType === "no_auth") {
            return {
                checked: false,
                ok: false,
                connection: initial
                    ? this.createConfiguredConnectionSummary(provider, initial.id, initial.credential, initial)
                    : this.supportsAuth(provider, "no_auth") ? this.createNoAuthConnectionSummary(provider) : undefined,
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
                connection: this.createConfiguredConnectionSummary(provider, initial.id, initial.credential, initial),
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
        const current = await this.selectStoredConnection(service);
        if (!current || current.id !== initial.id) {
            return {
                checked: false,
                ok: false,
                errorCode,
                connection: current
                    ? this.createConfiguredConnectionSummary(provider, current.id, current.credential, current)
                    : undefined,
            };
        }
        await this.recordHealth(current, errorCode ?? null);
        return {
            checked: true,
            ok: !errorCode,
            errorCode,
            connection: this.createConfiguredConnectionSummary(provider, current.id, current.credential, current),
        };
    }

    /** Notify integrations only after a local connection has been durably saved. */
    async connectionSaved(connectionId) {
        if (!this.onConnected)
            return;
        const stored = await this.getStoredConnection(connectionId);
        if (stored.credential.authType === "no_auth")
            return;
        const summary = this.createStoredConnectionSummary(this.getProvider(stored.service), stored.id, stored.credential, stored);
        await this.onConnected(summary, stored.credential);
    }
    async disconnect(service, options = {}) {
        // The credential is read before the delete and revoked after it: a delete the store
        // refuses then ends nothing at the provider, where revoking first would leave a dead
        // grant behind a row that stays.
        let stored;
        if (options.revoke === true) {
            try {
                stored = await this.store.get(service);
            }
            catch (error) {
                this.logger?.warn({ service, error: describeError(error) }, "oauth token revocation skipped");
                throw error;
            }
        }
        return this.credentials.withDisconnect(stored?.id, async () => {
            if (stored && stored.credential.authType === "oauth2") {
                const credential = stored.credential;
                const refresh = this.credentials.getPendingRefresh(stored);
                if (refresh) {
                    // A failed early refresh can leave the original access token usable for revocation.
                    const refreshed = await refresh.catch(() => credential);
                    const current = await this.store.get(service);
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
            await this.store.delete(service, stored);
            const revoked = options.revoke !== true ? "skipped" : await this.revokeDeletedCredential(service, stored);
            const provider = this.catalog.providers.find((provider) => provider.service === service);
            if (provider && this.supportsAuth(provider, "no_auth")) {
                return { ...(await this.connectWithoutAuth(service)), revoked };
            }
            return { service, configured: false, revoked };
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
    createConfiguredConnectionSummary(provider, id, credential, connection) {
        if (credential.authType === "no_auth") {
            return {
                ...this.createNoAuthConnectionSummary(provider),
                id,
                virtual: false,
            };
        }
        return this.createStoredConnectionSummary(provider, id, credential, connection);
    }
    createStoredConnectionSummary(provider, id, credential, connection) {
        const summary = {
            id,
            service: provider.service,
            authType: credential.authType,
            configured: true,
            status: credential.authType === "oauth2" &&
                (credential.metadata.oauthReauthRequired === true ||
                    (!credential.refreshToken && isOAuthCredentialExpired(credential)))
                ? "reauth_required"
                : "active",
            virtual: false,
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
    createNoAuthConnectionSummary(provider) {
        return {
            id: `${provider.service}:public`,
            service: provider.service,
            authType: "no_auth",
            configured: true,
            virtual: true,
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
