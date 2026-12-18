import { Hono } from "hono";
import { optionalString } from "../../core/cast.js";
import { PromiseCache } from "../../core/promise-cache.js";
const docsHandler = new PromiseCache();
/** The Scalar API reference is only rendered for /docs, so its package is loaded on demand. */
export function loadDocsHandler(openapiUrl = "/openapi.json") {
    return docsHandler.get(openapiUrl, async () => {
        const { Scalar } = await import("@scalar/hono-api-reference");
        return Scalar({
            pageTitle: "OOMOL Connect API Reference",
            url: openapiUrl,
            theme: "default",
            darkMode: false,
            forceDarkModeState: "light",
            customCss: `
          :root {
            --scalar-color-accent: rgb(59, 99, 251);
            --scalar-background-accent: rgba(59, 99, 251, 0.12);
          }
        `,
        });
    });
}
/** OpenAPI 3.1 schema and interactive documentation routes. */
export function createDocsRoutes({ catalog, publicOrigin, serveDocumentation }) {
    const app = new Hono();
    app.get("/openapi.json", async (context) => {
        const { createOpenApiDocument } = await import("./openapi.js");
        const actionId = optionalString(context.req.query("actionId"));
        const action = actionId ? await catalog.getAction(actionId) : undefined;
        return context.json(createOpenApiDocument({ action }));
    });
    if (serveDocumentation !== false) {
        const openapiUrl = `${new URL(publicOrigin).pathname.replace(/\/+$/, "")}/openapi.json`;
        app.get("/docs", async (context, next) => (await loadDocsHandler(openapiUrl))(context, next));
    }
    return app;
}
