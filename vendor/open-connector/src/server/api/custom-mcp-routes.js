import { Hono } from "hono";
import { HttpRequestError, readJsonBody } from "./http-utils.js";
/** Administrator-only configuration; ordinary discovery and execution use the existing runtime routes. */
export function createCustomMcpRoutes({ mcp, connections, publicOrigin }) {
    const app = new Hono();
    app.get("/", (context) => context.json(mcp.catalog.listRecords()));
    app.get("/:service", (context) => context.json(mcp.get(context.req.param("service"))));
    app.post("/", async (context) => {
        const { customMcpCreateInput } = await import("./custom-mcp-input.js");
        const parsed = customMcpCreateInput.safeParse(await readJsonBody(context, 32 * 1024));
        if (!parsed.success)
            throw new HttpRequestError("invalid_input", parsed.error.issues[0].message);
        const redirectUri = `${publicOrigin.replace(/\/$/, "")}/oauth/callback`;
        return context.json(await mcp.create(parsed.data, redirectUri, context.req.raw.signal), 201);
    });
    app.patch("/:service", async (context) => {
        const { customMcpUpdateInput } = await import("./custom-mcp-input.js");
        const parsed = customMcpUpdateInput.safeParse(await readJsonBody(context, 32 * 1024));
        if (!parsed.success)
            throw new HttpRequestError("invalid_input", parsed.error.issues[0].message);
        return context.json(await mcp.update(context.req.param("service"), parsed.data.displayName, parsed.data.enabled, parsed.data.allowLoopback));
    });
    app.post("/:service/sync", async (context) => {
        const service = context.req.param("service");
        mcp.get(service);
        const connection = await connections.resolveConnection(service);
        const result = await mcp.sync(service, connection.credential, context.req.raw.signal);
        await connections.markHealth(service, connection.summary?.connectionName ?? "default", result.syncError ? "mcp_sync_failed" : null);
        return context.json(result);
    });
    app.delete("/:service", async (context) => {
        await mcp.delete(context.req.param("service"));
        return context.json({ deleted: true });
    });
    return app;
}
