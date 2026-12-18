import { Hono } from "hono";
import { optionalString } from "../../core/cast.js";
/** OpenAPI 3.1 document route. The interactive Scalar documentation page is not part of the minimal runtime. */
export function createDocsRoutes({ catalog }) {
    const app = new Hono();
    app.get("/openapi.json", async (context) => {
        const { createOpenApiDocument } = await import("./openapi.js");
        const actionId = optionalString(context.req.query("actionId"));
        const action = actionId ? await catalog.getAction(actionId) : undefined;
        return context.json(createOpenApiDocument({ action }));
    });
    return app;
}
