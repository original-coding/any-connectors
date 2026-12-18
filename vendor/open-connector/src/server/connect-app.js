import { ConnectionService } from "../connection-service.js";
import { ActionPolicyService as ExecutionPolicyService } from "../core/action-policy.js";
import { withRuntimeExecution } from "../core/runtime-execution.js";
import { CustomMcpCatalog } from "../custom-mcp/catalog.js";
import { CustomMcpLoader } from "../custom-mcp/loader.js";
import { CustomMcpService } from "../custom-mcp/service.js";
import { MarketplaceService } from "../marketplace/marketplace-service.js";
import { readOAuthClientEnvironment } from "../oauth/oauth-client-config-environment.js";
import { OAuthClientConfigService } from "../oauth/oauth-client-config-service.js";
import { OAuthCredentialRefreshService } from "../oauth/oauth-credential-refresh-service.js";
import { OAuthFlowService } from "../oauth/oauth-flow-service.js";
import { SaasCleanupService } from "../saas/saas-cleanup-service.js";
import { SaasClient } from "../saas/saas-client.js";
import { SaasExecutionService } from "../saas/saas-execution-service.js";
import { SaasOAuthService } from "../saas/saas-oauth-service.js";
import { SaasProjectService } from "../saas/saas-project-service.js";
import { TriggerMaintenance } from "../triggers/maintenance.js";
import { TriggerRunner } from "../triggers/trigger-runner.js";
import { ActionRunner } from "./actions/action-runner.js";
import { normalizeOAuthResultOrigins } from "./api/oauth-completion-page.js";
import { ConnectServer } from "./connect-server.js";
import { assertNoCustomMcpOverlap } from "./custom-providers.js";
import { protectedResourceChallenge } from "./oauth/as-metadata.js";
import { resolveOAuthServerConfig } from "./oauth/config.js";
import { resolveOAuthAccessToken } from "./oauth/token-endpoint.js";
import { RuntimeTokenService } from "./storage/runtime-token-service.js";
export async function createConnectApp(options) {
    await assertNoCustomMcpOverlap(options.runtimeDatabase.customMcpStore, options.customProviderServices ?? []);
    const catalog = new CustomMcpCatalog(options.catalog, options.runtimeDatabase.customMcpStore);
    await catalog.refresh();
    const providerLoader = new CustomMcpLoader(options.providerLoader, catalog);
    const network = Object.freeze({
        allowPrivateNetwork: options.network?.allowPrivateNetwork ?? false,
        trustedHosts: Object.freeze([...(options.network?.trustedHosts ?? [])]),
    });
    const saasClient = new SaasClient();
    const saasProject = new SaasProjectService({
        catalog,
        store: options.runtimeDatabase.saasProjectStore,
        secretCodec: options.secretCodec,
        configuredOrigin: options.configuredOrigin,
        client: saasClient,
    });
    const saasOAuth = new SaasOAuthService({
        projects: saasProject,
        requests: options.runtimeDatabase.connectionRequestStore,
        client: saasClient,
    });
    const saas = new SaasExecutionService({ projects: saasProject, client: saasClient });
    const marketplace = new MarketplaceService({
        catalog,
        store: options.runtimeDatabase.marketplaceStore,
        secretCodec: options.secretCodec,
    });
    await withRuntimeExecution({ network, providerHttpDispatch: options.providerHttpDispatch }, { operation: "runtime" }, () => marketplace.initialize());
    const runtimeTokens = new RuntimeTokenService(options.runtimeDatabase.runtimeTokenStore, options.logger);
    const hasStoredRuntimeTokens = () => options.runtimeDatabase.runtimeTokenStore.hasAny();
    const oauthConfig = options.oauth?.enabled
        ? resolveOAuthServerConfig({
            issuer: options.oauth.issuer ?? options.publicOrigin,
            accessTokenTtlSeconds: options.oauth.accessTokenTtlSeconds,
            refreshTokenTtlSeconds: options.oauth.refreshTokenTtlSeconds,
            authorizationCodeTtlSeconds: options.oauth.authorizationCodeTtlSeconds,
            allowDynamicRegistration: options.oauth.allowDynamicRegistration,
            allowClientIdMetadataDocuments: options.oauth.allowClientIdMetadataDocuments,
            logger: options.logger,
        })
        : undefined;
    const resolveOAuthToken = oauthConfig
        ? (token) => resolveOAuthAccessToken(token, {
            config: oauthConfig,
            tokens: options.runtimeDatabase.oauthTokenStore,
            keys: options.runtimeDatabase.oauthSigningKeyStore,
            clients: options.runtimeDatabase.oauthClientStore,
            runtimeTokenStore: options.runtimeDatabase.runtimeTokenStore,
        })
        : undefined;
    const allowedCustomOAuth = new Set(options.allowedCustomOAuth);
    const isCustomClientConfigAllowed = (service) => allowedCustomOAuth.has("*") || allowedCustomOAuth.has(service) || catalog.getRecord(service) !== undefined;
    const oauthClientConfigs = new OAuthClientConfigService({
        catalog,
        origin: options.publicOrigin,
        store: options.runtimeDatabase.oauthClientConfigStore,
        isCustomClientConfigAvailable: (service) => options.secretCodec.encrypted && isCustomClientConfigAllowed(service),
        environmentClients: readOAuthClientEnvironment(options.oauthClientEnvironment ?? {}, options.catalog.providers),
    });
    const customMcp = new CustomMcpService({
        catalog,
        store: options.runtimeDatabase.customMcpStore,
        oauthClientConfigs,
        oauthClientMetadata: options.customMcpOAuthClient,
        logger: options.logger,
    });
    const connections = new ConnectionService({
        onConnected: (summary, credential) => customMcp.connectionSaved(summary, credential),
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        oauthCredentials: new OAuthCredentialRefreshService(oauthClientConfigs, providerLoader),
        providerLoader,
        store: options.runtimeDatabase.connectionStore,
        logger: options.logger,
        marketplace,
    });
    const actions = new ActionRunner({
        network,
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        providerLoader,
        connections,
        runs: options.runtimeDatabase.runLogStore,
        saas,
        transitFiles: options.transitFiles,
        logger: options.logger,
        marketplace,
    });
    const triggers = new TriggerRunner({
        network,
        oauthClientConfigs,
        providerHttpDispatch: options.providerHttpDispatch,
        catalog,
        providerLoader,
        connections,
        store: options.runtimeDatabase.triggerStore,
    });
    const triggerMaintenance = new TriggerMaintenance({
        network,
        providerHttpDispatch: options.providerHttpDispatch,
        store: options.runtimeDatabase.triggerStore,
        runner: triggers,
        connections,
        tokens: options.runtimeDatabase.runtimeTokenStore,
        runtimePolicy: options.runtimeDatabase.runtimePolicyStore,
        deploymentPolicy: options.actionPolicy ?? new ExecutionPolicyService(),
        logger: options.logger,
    });
    return {
        triggerMaintenance,
        saasCleanup: new SaasCleanupService({
            network,
            providerHttpDispatch: options.providerHttpDispatch,
            store: options.runtimeDatabase.saasProjectStore,
            requests: options.runtimeDatabase.connectionRequestStore,
            client: saasClient,
            logger: options.logger,
        }),
        app: new ConnectServer({
            customMcp,
            actionSearch: { get: () => catalog.getSearchIndex() },
            network,
            providerHttpDispatch: options.providerHttpDispatch,
            catalog,
            publicOrigin: options.publicOrigin,
            providerLoader,
            connections,
            oauthClientConfigs,
            oauthFlow: new OAuthFlowService({
                clientConfigs: oauthClientConfigs,
                connections,
                providerLoader,
                states: options.runtimeDatabase.oauthStateStore,
                requests: options.runtimeDatabase.connectionRequestStore,
                secretCodec: options.secretCodec,
                isCustomClientConfigAllowed,
                saasOAuth,
            }),
            actions,
            triggers,
            triggerMaintenance,
            idempotency: options.runtimeDatabase.idempotencyStore,
            transitFiles: options.transitFiles,
            uploadTransitFile: options.uploadTransitFile,
            runtimeTokens,
            runtimePolicyStore: options.runtimeDatabase.runtimePolicyStore,
            registerStaticRoutes: options.registerStaticRoutes,
            eventVerifyToken: options.eventVerifyToken,
            mcpOutputMode: options.mcpOutputMode,
            auth: {
                adminToken: options.adminToken,
                runtimeToken: options.runtimeToken,
                requireRuntimeAuth: options.requireRuntimeAuth,
                hasRuntimeTokens: hasStoredRuntimeTokens,
                resolveRuntimeToken: (token) => runtimeTokens.resolveToken(token),
                verifyRuntimeJwt: options.verifyRuntimeJwt,
                authMode: options.authMode,
                resolveOAuthToken,
                oauthChallenge: oauthConfig ? protectedResourceChallenge(oauthConfig) : undefined,
            },
            oauth: options.oauth,
            trustProxyHeaders: options.trustProxyHeaders,
            oauthClients: options.runtimeDatabase.oauthClientStore,
            oauthCodes: options.runtimeDatabase.oauthCodeStore,
            oauthTokens: options.runtimeDatabase.oauthTokenStore,
            oauthKeys: options.runtimeDatabase.oauthSigningKeyStore,
            runtimeTokenStore: options.runtimeDatabase.runtimeTokenStore,
            actionPolicy: options.actionPolicy,
            logger: options.logger,
            marketplace,
            saas,
            saasProject,
            saasOAuth,
            compressApiResponses: options.compressApiResponses,
            serveDocumentation: options.serveDocumentation,
            oauthCloseDelaySeconds: options.oauthCloseDelaySeconds,
            // Validated here as well as where the environment is read, so a host
            // that passes the option directly gets the same refusal of `*`.
            oauthResultOrigins: normalizeOAuthResultOrigins(options.oauthResultOrigins ?? []),
        }).createApp(),
        runtimeAuthConfigured: Boolean(options.requireRuntimeAuth) ||
            Boolean(options.runtimeToken) ||
            Boolean(options.verifyRuntimeJwt) ||
            (options.computeRuntimeAuthConfigured === false ? false : await hasStoredRuntimeTokens()),
    };
}
