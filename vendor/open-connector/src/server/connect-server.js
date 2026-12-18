import { Hono } from "hono";
import { compress } from "hono/compress";
import { ActionPolicyService } from "../core/action-policy.js";
import { createActionSearchIndexProvider } from "../core/action-search.js";
import { optionalRecord } from "../core/cast.js";
import { ExecutionError } from "../core/execution-error.js";
import { getExecutionTimings, withExecutionTimings } from "../core/execution-timing.js";
import { withRuntimeExecution } from "../core/runtime-execution.js";
import { ProviderDispatchRequestError, toProviderExecutionError } from "../providers/provider-runtime.js";
import { createLocalAuthMiddleware } from "./api/auth.js";
import { getResponseCachePolicy } from "./api/cache-policy.js";
import { createConsoleCatalogRoutes } from "./api/console-catalog-routes.js";
import { createConsoleOAuthRoutes } from "./api/console-oauth-routes.js";
import { createCustomMcpRoutes } from "./api/custom-mcp-routes.js";
import { createDocsRoutes } from "./api/docs-routes.js";
import { HttpRequestError, internalError, jsonError, notFound } from "./api/http-utils.js";
import { createMcpRoutes } from "./api/mcp-routes.js";
import { createPolicySnapshotProvider } from "./api/policy-snapshot.js";
import { executionFailureStatus, writeRuntimeFailure, writeRuntimeSuccess } from "./api/runtime-api.js";
import { createRuntimeCatalogRoutes } from "./api/runtime-catalog-routes.js";
import { createRuntimeExecutionRoutes } from "./api/runtime-execution-routes.js";
/**
 * Local single-user HTTP server for catalog browsing, credential management,
 * action execution, OpenAPI docs, and MCP tool metadata.
 */
export class ConnectServer {
    options;
    actionSearch;
    actionPolicy;
    getPolicySnapshot;
    constructor(options) {
        this.options = options;
        this.actionSearch = options.actionSearch ?? createActionSearchIndexProvider(options.catalog.actions);
        this.actionPolicy = options.actionPolicy ?? new ActionPolicyService();
        this.getPolicySnapshot = createPolicySnapshotProvider({
            actionPolicy: this.actionPolicy,
            logger: options.logger,
        });
    }
    createApp() {
        const app = new Hono();
        const auth = this.options.auth ?? {};
        app.use("*", async (context, next) => {
            const run = () => withRuntimeExecution(this.options, { operation: "runtime" }, next);
            const logger = this.options.logger;
            if (!logger)
                return run();
            await withExecutionTimings(async () => {
                try {
                    await run();
                }
                finally {
                    logger.info({
                        method: context.req.method,
                        path: loggableRequestPath(context.req.path),
                        status: context.res.status,
                        cancelled: context.req.raw.signal.aborted,
                        timings: getExecutionTimings(),
                    }, "runtime request completed");
                }
            });
        });
        app.use("*", async (context, next) => {
            await next();
            const cachePolicy = getResponseCachePolicy(context.req.method, context.req.path, context.res.status, context.req.query("locale") !== undefined, this.options.customMcp !== undefined);
            if (cachePolicy) {
                context.header("Cache-Control", cachePolicy.cacheControl);
                if (cachePolicy.cloudflareCdnCacheControl) {
                    context.header("Cloudflare-CDN-Cache-Control", cachePolicy.cloudflareCdnCacheControl);
                }
                if (cachePolicy.vary) {
                    context.header("Vary", cachePolicy.vary);
                }
            }
        });
        app.get("/health", (context) => context.json({ ok: true }));
        if (this.options.compressApiResponses !== false) {
            // Compress dashboard JSON responses. Scoped to /api/* so the streaming
            // /mcp transport is never buffered/re-encoded.
            app.use("/api/*", compress());
        }
        app.use("*", createLocalAuthMiddleware(auth));
        const customMcp = this.options.customMcp;
        if (customMcp) {
            app.use("*", async (_context, next) => customMcp.catalog.withSnapshot(next));
            app.route("/api/custom-mcp", createCustomMcpRoutes({
                mcp: customMcp,
                connections: this.options.connections,
                publicOrigin: this.options.publicOrigin,
            }));
        }
        // Health and runtime discovery / execution endpoints
        app.get("/v1/health", (context) => writeRuntimeSuccess(context, { ok: true, runtime: "oomol-connect" }));
        app.route("/v1", createRuntimeCatalogRoutes({
            catalog: this.options.catalog,
            connections: this.options.connections,
            actionSearch: this.actionSearch,
            oauthClientConfigs: this.options.oauthClientConfigs,
        }));
        app.route("/v1", createRuntimeExecutionRoutes({
            catalog: this.options.catalog,
            actions: this.options.actions,
            getPolicySnapshot: this.getPolicySnapshot,
        }));
        // MCP transport and tool discovery
        app.route("/", createMcpRoutes({
            catalog: this.options.catalog,
            connections: this.options.connections,
            actions: this.options.actions,
            actionSearch: this.actionSearch,
            outputMode: this.options.mcpOutputMode,
            getPolicySnapshot: this.getPolicySnapshot,
        }));
        // OpenAPI document (the only documentation endpoint in the minimal runtime)
        app.route("/", createDocsRoutes({
            catalog: this.options.catalog,
        }));
        // Console API routes
        app.route("/api", createConsoleCatalogRoutes({
            catalog: this.options.catalog,
            connections: this.options.connections,
            actionSearch: this.actionSearch,
            publicOrigin: this.options.publicOrigin,
        }));
        app.route("/", createConsoleOAuthRoutes({
            connections: this.options.connections,
            oauthFlow: this.options.oauthFlow,
            oauthClientConfigs: this.options.oauthClientConfigs,
            logger: this.options.logger,
            oauthCloseDelaySeconds: this.options.oauthCloseDelaySeconds,
            oauthResultOrigins: this.options.oauthResultOrigins,
        }));
        // Without a console the API owns every unknown path; a console host layers its fallback over these 404s.
        if (this.options.registerStaticRoutes)
            this.options.registerStaticRoutes(app);
        else
            app.notFound(notFound);
        app.onError((error, context) => {
            if (error instanceof ProviderDispatchRequestError) {
                if (context.req.path.startsWith("/v1/"))
                    return writeRuntimeFailure(context, {
                        status: 429,
                        errorCode: "rate_limited",
                        message: error.message,
                        data: toProviderExecutionError(error, error.message).error?.details,
                    });
                const seconds = optionalRecord(error.details)?.retryAfterSeconds;
                if (typeof seconds === "number")
                    context.header("Retry-After", String(seconds));
                return jsonError(context, 429, "rate_limited", error.message);
            }
            if (error instanceof HttpRequestError || error instanceof ExecutionError) {
                const status = error instanceof ExecutionError ? executionFailureStatus(error.kind) : error.status;
                if (context.req.path.startsWith("/v1/")) {
                    return writeRuntimeFailure(context, {
                        status,
                        errorCode: error.code,
                        message: error.message,
                    });
                }
                return jsonError(context, status, error.code, error.message);
            }
            this.options.logger?.error({
                err: error,
                method: context.req.method,
                path: loggableRequestPath(context.req.path),
            }, "request failed");
            if (context.req.path.startsWith("/v1/")) {
                return writeRuntimeFailure(context, {
                    status: 500,
                    errorCode: "internal_error",
                    message: "Internal server error.",
                });
            }
            return internalError(context, error);
        });
        return app;
    }
}
function loggableRequestPath(path) {
    return path;
}
