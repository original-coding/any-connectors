import { ConnectionService } from "../connection-service.js";
import { CustomMcpCatalog } from "../custom-mcp/catalog.js";
import { CustomMcpLoader } from "../custom-mcp/loader.js";
import { CustomMcpService } from "../custom-mcp/service.js";
import { readOAuthClientEnvironment } from "../oauth/oauth-client-config-environment.js";
import { OAuthClientConfigService } from "../oauth/oauth-client-config-service.js";
import { OAuthCredentialRefreshService } from "../oauth/oauth-credential-refresh-service.js";
import { OAuthFlowService } from "../oauth/oauth-flow-service.js";
import { ActionRunner } from "./actions/action-runner.js";
import { normalizeOAuthResultOrigins } from "./api/oauth-completion-page.js";
import { ConnectServer } from "./connect-server.js";
import { assertNoCustomMcpOverlap } from "./custom-providers.js";
/**
 * Assemble the minimal runtime composition: provider catalog, single
 * connections, provider OAuth, custom remote MCP and action execution, with a
 * single local bearer token and no audit, trigger, marketplace or SaaS surface.
 */
export async function createConnectApp(options) {
    await assertNoCustomMcpOverlap(options.runtimeDatabase.customMcpStore, options.customProviderServices ?? []);
    const catalog = new CustomMcpCatalog(options.catalog, options.runtimeDatabase.customMcpStore);
    await catalog.refresh();
    const providerLoader = new CustomMcpLoader(options.providerLoader, catalog);
    const network = Object.freeze({
        allowPrivateNetwork: options.network?.allowPrivateNetwork ?? false,
        trustedHosts: Object.freeze([...(options.network?.trustedHosts ?? [])]),
    });
    const allowedCustomOAuth = new Set(options.allowedCustomOAuth);
    const isCustomClientConfigAllowed = (service) => allowedCustomOAuth.has("*") || allowedCustomOAuth.has(service) || catalog.getRecord(service) !== undefined;
    const oauthClientConfigs = new OAuthClientConfigService({
        catalog,
        origin: options.publicOrigin,
        store: options.runtimeDatabase.oauthClientConfigStore,
        isCustomClientConfigAvailable: (service) => options.secretCodec.encrypted && isCustomClientConfigAllowed(service),
        environmentClients: readOAuthClientEnvironment(options.oauthClientEnvironment ?? {}, options.catalog.providers),
    });
    let connections;
    const customMcp = new CustomMcpService({
        catalog,
        store: options.runtimeDatabase.customMcpStore,
        oauthClientConfigs,
        oauthClientMetadata: options.customMcpOAuthClient,
        logger: options.logger,
        markConnectionHealth: (service, connectionName, errorCode) => connections?.markHealth(service, connectionName, errorCode) ?? Promise.resolve(false),
    });
    connections = new ConnectionService({
        onConnected: (summary, credential) => customMcp.connectionSaved(summary, credential),
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        oauthCredentials: new OAuthCredentialRefreshService(oauthClientConfigs, providerLoader),
        providerLoader,
        store: options.runtimeDatabase.connectionStore,
        logger: options.logger,
    });
    const actions = new ActionRunner({
        network,
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        providerLoader,
        connections,
        logger: options.logger,
    });
    const oauthFlow = new OAuthFlowService({
        clientConfigs: oauthClientConfigs,
        connections,
        providerLoader,
        states: options.runtimeDatabase.oauthStateStore,
        secretCodec: options.secretCodec,
        isCustomClientConfigAllowed,
    });
    const app = new ConnectServer({
        customMcp,
        actionSearch: { get: () => catalog.getSearchIndex() },
        network,
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        publicOrigin: options.publicOrigin,
        providerLoader,
        connections,
        oauthClientConfigs,
        oauthFlow,
        actions,
        registerStaticRoutes: options.registerStaticRoutes,
        mcpOutputMode: options.mcpOutputMode,
        mcpServerVersion: options.mcpServerVersion,
        auth: {
            adminToken: options.adminToken,
            runtimeToken: options.runtimeToken,
        },
        logger: options.logger,
        compressApiResponses: options.compressApiResponses,
        oauthCloseDelaySeconds: options.oauthCloseDelaySeconds,
        // Validated here as well as where the environment is read, so a host
        // that passes the option directly gets the same refusal of `*`.
        oauthResultOrigins: normalizeOAuthResultOrigins(options.oauthResultOrigins ?? []),
    }).createApp();
    return {
        app,
        runtimeAuthConfigured: Boolean(options.adminToken || options.runtimeToken),
    };
}
