import { Hono } from "hono";
import { PromiseCache } from "../../core/promise-cache.js";
import { readRuntimeGrant } from "./auth.js";
const mcpModule = new PromiseCache();
export function loadMcpModule() {
    return mcpModule.get("", () => import("../../mcp.js"));
}
function rejectMcpMethod(context) {
    return context.json({
        jsonrpc: "2.0",
        error: {
            code: -32000,
            message: "Method not allowed.",
        },
        id: null,
    }, 405);
}
/** MCP transport and tool discovery routes. */
export function createMcpRoutes({ catalog, customMcp, connections, actions, actionSearch, outputMode, getPolicySnapshot, }) {
    const app = new Hono();
    app.post("/mcp", async (context) => {
        const { handleMcpRequest } = await loadMcpModule();
        return await handleMcpRequest(context.req.raw, {
            catalog,
            connections,
            actions,
            actionSearch,
            outputMode,
            getPolicySnapshot: () => getPolicySnapshot(context),
            customMcpRecords: customMcp ? () => customMcp.catalog.listRecords() : undefined,
            runtimeGrant: readRuntimeGrant(context),
            signal: context.req.raw.signal,
        });
    });
    app.get("/mcp", (context) => rejectMcpMethod(context));
    app.delete("/mcp", (context) => rejectMcpMethod(context));
    app.get("/mcp/tools", async (context) => context.json({ tools: (await loadMcpModule()).listMcpToolSummaries() }));
    return app;
}
