import { isProviderId } from "../core/provider-id.js";
import { OAuthClientConfigError } from "../oauth/oauth-client-config-service.js";
import { HttpRequestError } from "../server/api/http-utils.js";
import { customMcpNameKey, DEFAULT_MCP_OAUTH_CLIENT_NAME, suggestMcpService } from "./definition.js";
import { prepareMcpRegistration } from "./registration.js";
/** Owns registration and publication of complete MCP tool snapshots. */
export class CustomMcpService {
    catalog;
    store;
    oauthClientConfigs;
    oauthClientMetadata;
    logger;
    markConnectionHealth;
    syncs = new Map();
    constructor(options) {
        this.catalog = options.catalog;
        this.store = options.store;
        this.oauthClientConfigs = options.oauthClientConfigs;
        this.oauthClientMetadata = options.oauthClientMetadata ?? { clientName: DEFAULT_MCP_OAUTH_CLIENT_NAME };
        this.logger = options.logger;
        this.markConnectionHealth = options.markConnectionHealth;
    }
    get(service) {
        const record = this.catalog.getRecord(service);
        if (!record)
            throw new HttpRequestError("unknown_service", "Unknown custom MCP service.", 404);
        return record;
    }
    async create(input, redirectUri, signal) {
        const service = input.service ?? suggestMcpService(input.displayName);
        this.assertServiceAvailable(service);
        this.assertNameAvailable(input.displayName);
        const { config, oauthClient } = await prepareMcpRegistration(input, service, redirectUri, this.oauthClientMetadata, signal);
        const record = { ...config, revision: crypto.randomUUID(), actions: [] };
        let client;
        try {
            if (oauthClient && config.auth.type === "oauth2") {
                client = this.oauthClientConfigs.normalizeConfig(service, oauthClient, config.auth.definition);
            }
        }
        catch (error) {
            if (error instanceof OAuthClientConfigError)
                throw new HttpRequestError(error.code, error.message);
            throw error;
        }
        await this.store.create(record, client);
        return this.catalog.withSnapshot(async () => {
            if (record.auth.type === "none")
                return this.sync(service, undefined, signal);
            return record;
        });
    }
    assertServiceAvailable(service) {
        if (!isProviderId(service) || service.length > 100)
            throw new HttpRequestError("invalid_input", "Service must contain 1–100 lowercase letters, digits, underscores or hyphens.");
        if (this.catalog.providers.some((provider) => provider.service === service))
            throw new HttpRequestError("provider_service_exists", "A provider with this service identifier already exists.", 409);
    }
    async update(service, displayName, enabled, allowLoopback) {
        this.assertNameAvailable(displayName, service);
        const previous = this.get(service);
        const nextAllowLoopback = allowLoopback === undefined ? previous.allowLoopback : allowLoopback;
        if (nextAllowLoopback === true && previous.auth.type === "oauth2") {
            throw new HttpRequestError("invalid_input", "OAuth2 MCP services cannot use loopback access. Choose no-auth or headers, or keep loopback disabled.");
        }
        const record = { ...previous, displayName, enabled, allowLoopback: nextAllowLoopback, revision: crypto.randomUUID() };
        await this.store.updateSettings(record, previous.revision);
        await this.catalog.refresh();
        return record;
    }
    assertNameAvailable(name, service) {
        const key = customMcpNameKey(name);
        if (this.catalog.providers.some((provider) => provider.service !== service && customMcpNameKey(provider.displayName) === key)) {
            throw new HttpRequestError("provider_name_exists", "A provider with this name already exists.", 409);
        }
    }
    async delete(service) {
        if (!this.catalog.getRecord(service))
            return this.deleteHidden(service);
        const record = this.get(service);
        await this.store.delete(service, record.revision);
        if (record.auth.type === "oauth2")
            await this.oauthClientConfigs.deleteConfig(service);
        await this.catalog.refresh();
    }
    /**
     * Remove a stored record that a provider of the base catalog hides because it uses the same service id. That
     * provider now owns the service's connections and OAuth client, so only the record is removed. A record missing from
     * the request's snapshot for any other reason, such as one created after it, is unknown to this request.
     */
    async deleteHidden(service) {
        if (!this.catalog.providers.some((provider) => provider.service === service))
            throw new HttpRequestError("unknown_service", "Unknown custom MCP service.", 404);
        const record = (await this.store.list()).find((stored) => stored.service === service);
        if (!record)
            throw new HttpRequestError("unknown_service", "Unknown custom MCP service.", 404);
        await this.store.delete(service, record.revision, { keepConnections: true });
        await this.catalog.refresh();
    }
    async sync(service, credential, signal) {
        const previousSync = this.syncs.get(service) ?? Promise.resolve();
        const nextSync = previousSync.catch(() => { }).then(() => this.syncOnce(service, credential, signal));
        this.syncs.set(service, nextSync);
        try {
            return await nextSync;
        }
        finally {
            if (this.syncs.get(service) === nextSync) {
                this.syncs.delete(service);
            }
        }
    }
    async syncOnce(service, credential, signal) {
        return this.catalog.withSnapshot(async () => {
            const previous = this.get(service);
            let actions;
            try {
                const { discoverMcpActions } = await import("./runtime.js");
                actions = await discoverMcpActions(previous, credential, signal);
            }
            catch {
                // Upstream errors can contain credential headers; persist only a local diagnostic.
                await this.store.recordSyncFailure({
                    service,
                    revision: crypto.randomUUID(),
                    syncError: "Tool discovery failed. Check the connection and MCP endpoint, then retry.",
                }, previous.revision);
                return this.catalog.withSnapshot(async () => this.get(service));
            }
            await this.store.publishTools({
                service,
                actions,
                syncedAt: new Date().toISOString(),
                revision: crypto.randomUUID(),
            }, previous.revision);
            return this.catalog.withSnapshot(async () => this.get(service));
        });
    }
    async connectionSaved(summary, credential) {
        const record = this.catalog.getRecord(summary.service);
        if (!record || record.syncedAt || !record.enabled)
            return;
        // Consent and credentials have already been saved; synchronization failures must not undo them.
        try {
            const result = await this.sync(record.service, credential);
            try { await this.markConnectionHealth?.(record.service, summary.connectionName, result.syncError ? "mcp_sync_failed" : null); }
            catch { /* health persistence is best effort here */ }
        }
        catch {
            try { await this.markConnectionHealth?.(record.service, summary.connectionName, "mcp_sync_failed"); }
            catch { /* health persistence is best effort here */ }
            this.logger?.warn({ service: record.service }, "MCP tool synchronization failed after saving the connection; retry from the service settings.");
        }
    }
}
