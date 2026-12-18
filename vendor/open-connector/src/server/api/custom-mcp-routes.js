import { Hono } from "hono";
import { ConnectionError } from "../../connection-error.js";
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
        return context.json(await mcp.update(context.req.param("service"), parsed.data.displayName, parsed.data.enabled));
    });
    app.post("/:service/sync", async (context) => {
        const service = context.req.param("service");
        const { customMcpSyncInput } = await import("./custom-mcp-input.js");
        const parsed = customMcpSyncInput.safeParse(await readJsonBody(context, 32 * 1024));
        if (!parsed.success)
            throw new HttpRequestError("invalid_input", parsed.error.issues[0].message);
        const record = mcp.get(service);
        const id = parsed.data.connectionId ?? record.syncConnectionId;
        let connection;
        try {
            connection = await connections.resolveConnection(service, undefined, id);
        }
        catch (error) {
            if (!(error instanceof ConnectionError))
                throw error;
            // Single-connection runtimes only have local connections; a missing or
            // foreign connection id is a client error, never an internal failure.
            if (error.code === "connection_not_found" || error.code === "unknown_service") {
                throw new HttpRequestError("connection_not_found", "MCP connection not found.", 404);
            }
            throw new HttpRequestError("invalid_input", "The selected MCP connection is not available.", 400);
        }
        if (connection.source !== "local")
            throw new HttpRequestError("invalid_input", "Select a local MCP connection.");
        return context.json(await mcp.sync(service, connection.credential, connection.summary?.id, context.req.raw.signal));
    });
    app.delete("/:service", async (context) => {
        await mcp.delete(context.req.param("service"));
        return context.json({ deleted: true });
    });
    return app;
}
