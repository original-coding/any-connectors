import type { ConnectionService } from "../../connection-service.ts";
import type { CustomMcpService } from "../../custom-mcp/service.ts";
import { Hono } from "hono";
interface CustomMcpRoutesOptions {
    mcp: CustomMcpService;
    connections: ConnectionService;
    publicOrigin: string;
}
/** Administrator-only configuration; ordinary discovery and execution use the existing runtime routes. */
export declare function createCustomMcpRoutes({ mcp, connections, publicOrigin }: CustomMcpRoutesOptions): Hono;
export {};
