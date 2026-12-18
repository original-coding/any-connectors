import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadCatalog } from "../catalog-store.js";
import { ActionPolicyService } from "../core/action-policy.js";
import { ProviderLoader } from "../providers/provider-loader.js";
import { executorModules } from "../providers/registry.generated.js";
import { DEFAULT_OAUTH_CLOSE_DELAY_SECONDS, normalizeOAuthResultOrigins } from "./api/oauth-completion-page.js";
import { createConnectApp } from "./connect-app.js";
import { getConnectorAssetDirectory } from "./connector-assets.js";
import { registerCustomProviders } from "./custom-providers.js";
import { parseMcpOutputMode } from "./mcp-settings.js";
import { releaseAfterResponse } from "./response-lifecycle.js";
import { createSecretCodec } from "./secrets/secret-codec.js";
import { createDirectoryMigrationSource } from "./storage/migration-source.js";
import { createNodeRuntimeDatabase } from "./storage/node-runtime-database.js";
export { getConnectorAssetDirectory } from "./connector-assets.js";
/** Create a headless runtime without opening a listener or installing process signal handlers. */
export async function createConnectorRuntime(options) {
    const publicUrl = new URL(options.publicOrigin);
    if (!["http:", "https:"].includes(publicUrl.protocol) ||
        publicUrl.username ||
        publicUrl.password ||
        publicUrl.search ||
        publicUrl.hash)
        throw new Error("publicOrigin must be an HTTP(S) URL without credentials, query or fragment.");
    const mountPath = publicUrl.pathname.replace(/\/+$/, "");
    const publicOrigin = `${publicUrl.origin}${mountPath}`;
    if (!options.dataDir.trim())
        throw new Error("dataDir must not be empty.");
    const dataDir = resolve(options.dataDir);
    const mcpOutputMode = parseMcpOutputMode(options.mcpOutputMode);
    // The minimal runtime has one local bearer token shared by the console API and agent endpoints.
    const localToken = options.runtimeToken?.trim() || options.adminToken?.trim();
    const oauthCloseDelaySeconds = options.oauthCloseDelaySeconds ?? DEFAULT_OAUTH_CLOSE_DELAY_SECONDS;
    if (!Number.isInteger(oauthCloseDelaySeconds) || oauthCloseDelaySeconds < 0)
        throw new Error("oauthCloseDelaySeconds must be a non-negative integer of seconds.");
    // The same rules as `OOMOL_CONNECT_OAUTH_RESULT_ORIGINS`: a host passing the option directly must not be able
    // to make the refusal page post OAuth state to `*` or to a value that is not an origin.
    const oauthResultOrigins = normalizeOAuthResultOrigins(options.oauthResultOrigins ?? []);
    const assetDirectory = getConnectorAssetDirectory();
    const assets = options.assets ?? {
        catalogDir: join(assetDirectory, "catalog/apps"),
        catalogIndexFile: join(assetDirectory, "catalog/apps-index.json"),
        migrationDirectory: join(assetDirectory, "migrations"),
    };
    // Copy the list so a later change to the host's array cannot split the registry from the catalog.
    const customProviders = [...(options.customProviders ?? [])];
    const modules = registerCustomProviders({
        bundledModules: executorModules,
        bundledServices: Object.keys(executorModules),
        customProviders,
    });
    const secretCodec = createSecretCodec(options.encryptionKey);
    const lazySchemas = options.lazySchemas ?? true;
    if (lazySchemas && !assets.catalogIndexFile) {
        options.logger?.warn({ catalogDir: assets.catalogDir }, "catalog index is missing; reading every provider file at startup. Run npm run generate:catalog to write catalog/apps-index.json");
    }
    const catalog = await loadCatalog(assets.catalogDir, {
        executableServices: Object.keys(modules),
        customProviders: customProviders.map((provider) => provider.definition),
        lazySchemas,
        lazySchemaCacheFiles: options.schemaCacheFiles,
        lazySchemaIndexFile: assets.catalogIndexFile,
    });
    options.logger?.info({
        providers: catalog.providers.length,
        actions: catalog.actions.length,
        catalogIndex: lazySchemas && assets.catalogIndexFile !== undefined,
    }, "catalog loaded");
    await mkdir(dataDir, { recursive: true });
    const database = await createNodeRuntimeDatabase(options.postgres
        ? { migrations: createDirectoryMigrationSource(assets.migrationDirectory), secretCodec, logger: options.logger, backend: "postgresql", ...options.postgres }
        : { migrations: createDirectoryMigrationSource(assets.migrationDirectory), secretCodec, logger: options.logger, backend: "sqlite", path: join(dataDir, "connect.sqlite") });
    try {
        const { app, runtimeAuthConfigured } = await createConnectApp({
            catalog,
            customProviderServices: customProviders.map((provider) => provider.definition.service),
            network: options.network,
            providerLoader: new ProviderLoader(modules),
            providerHttpDispatch: options.providerHttpDispatch,
            runtimeDatabase: database,
            publicOrigin,
            secretCodec,
            adminToken: localToken,
            runtimeToken: localToken,
            mcpOutputMode,
            actionPolicy: new ActionPolicyService(options.actionPolicy),
            allowedCustomOAuth: options.allowedCustomOAuth,
            oauthClientEnvironment: options.oauthClientEnvironment,
            logger: options.logger,
            oauthCloseDelaySeconds,
            oauthResultOrigins,
            customMcpOAuthClient: options.customMcpOAuthClient,
            registerStaticRoutes: options.registerStaticRoutes,
            compressApiResponses: options.compressApiResponses,
        });
        // Independent controllers prevent SDK abort listeners from pinning completed requests to a runtime-wide signal.
        const pending = new Set();
        const active = new Map();
        let closing;
        return {
            runtimeAuthConfigured,
            fetch(request) {
                if (closing)
                    return Promise.resolve(Response.json({ error: "runtime_closed" }, { status: 503 }));
                const url = new URL(request.url);
                if (mountPath && url.pathname !== mountPath && !url.pathname.startsWith(`${mountPath}/`))
                    return Promise.resolve(new Response("Not found", { status: 404 }));
                url.pathname = url.pathname.slice(mountPath.length) || "/";
                const controller = new AbortController();
                const caller = request.signal;
                let released = false;
                const release = () => {
                    if (released)
                        return;
                    released = true;
                    active.delete(controller);
                    caller.removeEventListener("abort", follow);
                };
                const follow = () => {
                    controller.abort(caller.reason);
                    release();
                };
                // Build the forwarded request first: the constructor throws synchronously for a request whose body was already
                // consumed, and nothing is registered yet that would need cleaning up.
                // Node forwards an abort through an intermediate Request only while that Request is reachable, so the
                // registration holds it until the request is released.
                const derived = new Request(request, { signal: controller.signal });
                const forwarded = new Request(url, derived);
                active.set(controller, { release, derived });
                if (caller.aborted)
                    follow();
                else
                    caller.addEventListener("abort", follow, { once: true });
                const response = Promise.resolve()
                    .then(() => app.fetch(forwarded))
                    .then((produced) => {
                    if (released)
                        return produced;
                    return releaseAfterResponse(produced, controller, release);
                }, (error) => {
                    release();
                    throw error;
                });
                pending.add(response);
                const settle = () => pending.delete(response);
                void response.then(settle, settle);
                return response;
            },
            close() {
                if (!closing) {
                    closing = Promise.resolve().then(async () => {
                        const reason = new Error("Open Connector runtime is closing.");
                        for (const [controller, { release }] of active) {
                            controller.abort(reason);
                            release();
                        }
                        await Promise.allSettled([...pending]);
                        await database.close();
                    });
                }
                return closing;
            },
        };
    }
    catch (error) {
        await database.close();
        throw error;
    }
}
