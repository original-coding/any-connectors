import { AGENT_TOOLS } from "./agent-service.js";

const PROTOCOL_VERSIONS = new Set(["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"]);

function result(id, value) {
  return { jsonrpc: "2.0", id, result: value };
}

function failure(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export class McpHandler {
  constructor({ agent, logger }) {
    this.agent = agent;
    this.logger = logger;
  }

  async callTool(name, args) {
    switch (name) {
      case "list_connectors": return this.agent.listConnectors(args);
      case "search_actions": return this.agent.searchActions(args);
      case "get_action_guide": return this.agent.getActionGuide(args);
      case "execute_action": return this.agent.executeAction(args);
      default: {
        const error = new Error("Unknown tool.");
        error.status = 404;
        error.code = "unknown_tool";
        throw error;
      }
    }
  }

  async handle(payload) {
    if (Array.isArray(payload)) {
      const answers = [];
      for (const item of payload) {
        const answer = await this.handle(item);
        if (answer !== undefined) answers.push(answer);
      }
      return answers;
    }
    if (!payload || payload.jsonrpc !== "2.0" || typeof payload.method !== "string") {
      return failure(payload?.id, -32600, "Invalid Request");
    }
    const { id, method, params } = payload;
    if (method === "notifications/initialized" || method.startsWith("notifications/")) return undefined;
    if (method === "initialize") {
      const requested = params?.protocolVersion;
      const protocolVersion = PROTOCOL_VERSIONS.has(requested) ? requested : "2025-03-26";
      return result(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "any-connectors", version: "0.1.0" },
        instructions: "Start with list_connectors, then search_actions; fetch a guide only when needed.",
      });
    }
    if (method === "ping") return result(id, {});
    if (method === "tools/list") return result(id, { tools: AGENT_TOOLS });
    if (method === "tools/call") {
      const name = params?.name;
      const tool = AGENT_TOOLS.find((entry) => entry.name === name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${String(name)}`);
      const args = params?.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      try {
        const value = await this.callTool(name, args);
        this.logger.info("mcp_tool_called", { tool: name });
        return result(id, {
          content: [{ type: "text", text: JSON.stringify(value ?? null) }],
          structuredContent: value ?? null,
          isError: false,
        });
      } catch (error) {
        this.logger.warn("mcp_tool_failed", { tool: name, errorCode: error.code, status: error.status });
        const payloadError = { errorCode: error.code || "tool_failed", message: error.message || "Tool failed." };
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payloadError) }],
            structuredContent: payloadError,
            isError: true,
          },
        };
      }
    }
    if (method === "resources/list") return result(id, { resources: [] });
    if (method === "prompts/list") return result(id, { prompts: [] });
    return failure(id, -32601, `Method not found: ${method}`);
  }
}
