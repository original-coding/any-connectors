const ACTION_ID = /^[a-z0-9][a-z0-9_-]{0,99}\.[A-Za-z0-9_]+$/;

export class AgentService {
  constructor({ connectors, runtime, logger }) {
    this.connectors = connectors;
    this.runtime = runtime;
    this.logger = logger;
  }

  async availableMap() {
    const connectors = await this.connectors.listConnectors();
    return new Map(connectors.map((connector) => [connector.service, connector]));
  }

  async listConnectors({ query, limit } = {}) {
    const connectors = await this.connectors.listConnectors();
    const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
    const filtered = connectors.filter((connector) => !needle
      || connector.service.includes(needle)
      || connector.displayName.toLowerCase().includes(needle)
      || (connector.categories || []).some((category) => String(category).toLowerCase().includes(needle)));
    const maximum = Math.max(1, Math.min(50, Number(limit) || 50));
    return filtered.slice(0, maximum).map((connector) => ({
      id: connector.service,
      name: connector.displayName,
      status: connector.status,
      authTypes: connector.authTypes,
      actionCount: connector.actionCount,
      available: connector.status === "connected",
      ...(connector.status === "connected" ? { connection: connector.connection?.profile?.displayName } : {}),
    }));
  }

  async searchActions({ query, service, limit } = {}) {
    if (typeof query !== "string" || !query.trim()) throw this.error(400, "invalid_input", "query is required.");
    if (query.length > 256) throw this.error(400, "invalid_input", "query must be at most 256 characters.");
    const available = await this.availableMap();
    if (service && !available.has(service)) throw this.error(404, "connector_not_found", "Connector is not installed or enabled.");
    const maximum = Math.max(1, Math.min(20, Number(limit) || 5));
    const params = new URLSearchParams({ query: query.trim(), limit: String(maximum) });
    if (service) params.set("service", service);
    let response;
    try {
      response = await this.runtime.json(`/v1/actions/search?${params}`);
    } catch (error) {
      throw this.upstream(error);
    }
    const rows = Array.isArray(response?.data) ? response.data : [];
    return rows
      .filter((row) => available.has(row.service) && available.get(row.service).status !== "disabled")
      .slice(0, maximum)
      .map((row) => ({
        id: row.id,
        service: row.service,
        name: row.name,
        description: row.description,
        operationType: row.operationType,
        available: available.get(row.service).status === "connected",
      }));
  }

  async getActionGuide({ actionId } = {}) {
    if (typeof actionId !== "string" || !ACTION_ID.test(actionId)) throw this.error(400, "invalid_input", "actionId must look like service.action.");
    const available = await this.availableMap();
    const service = actionId.slice(0, actionId.indexOf("."));
    if (!available.has(service) || available.get(service).status === "disabled") {
      throw this.error(404, "unknown_action", "Action is not available.");
    }
    try {
      const [guide, detail] = await Promise.all([
        this.connectors.actionGuide(actionId),
        this.connectors.actionDetail(actionId),
      ]);
      return {
        actionId,
        guide,
        description: detail.description,
        operationType: detail.operationType,
        inputSchema: detail.inputSchema,
        outputSchema: detail.outputSchema,
      };
    } catch (error) {
      throw this.upstream(error, "unknown_action");
    }
  }

  async executeAction({ actionId, input } = {}) {
    if (typeof actionId !== "string" || !ACTION_ID.test(actionId)) throw this.error(400, "invalid_input", "actionId must look like service.action.");
    const available = await this.availableMap();
    const service = actionId.slice(0, actionId.indexOf("."));
    if (!available.has(service) || available.get(service).status === "disabled") {
      throw this.error(404, "unknown_action", "Action is not available.");
    }
    if (input !== undefined && (input === null || typeof input !== "object" || Array.isArray(input))) {
      throw this.error(400, "invalid_input", "input must be a JSON object.");
    }
    try {
      const result = await this.connectors.executeAction(actionId, input || {});
      return result.data ?? result;
    } catch (error) {
      throw this.upstream(error);
    }
  }

  error(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
  }

  upstream(error, fallbackCode = "upstream_failed") {
    const status = error.status && error.status < 600 ? error.status : 502;
    const out = new Error({
      400: "请求参数无效。",
      401: "凭据无效或已过期。",
      403: "没有权限执行该动作。",
      404: "动作或连接不存在。",
      504: "上游服务超时。",
    }[status] || "动作执行失败。");
    out.status = status;
    out.code = error.code || (status === 404 ? "unknown_action" : fallbackCode);
    return out;
  }
}

export const AGENT_TOOLS = [
  {
    name: "list_connectors",
    description: "列出本机已安装并启用的连接器及其连接状态。只返回摘要，不返回凭据。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "可选的连接器名称或分类过滤词。" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "最多返回的连接器数量。" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_actions",
    description: "按关键词搜索连接器动作，只返回摘要。schema 请用 get_action_guide 按需获取。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 256, description: "动作关键词。" },
        service: { type: "string", description: "可选，限定到某个连接器 service。" },
        limit: { type: "integer", minimum: 1, maximum: 20, description: "最多返回的摘要数量，默认 5。" },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "get_action_guide",
    description: "按需获取一个动作的输入/输出 schema 与当前连接说明。",
    inputSchema: {
      type: "object",
      properties: {
        actionId: { type: "string", description: "形如 service.action 的动作 ID。" },
      },
      required: ["actionId"],
      additionalProperties: false,
    },
  },
  {
    name: "execute_action",
    description: "执行一个已启用的连接器动作。不提供命名连接、策略或审计参数。",
    inputSchema: {
      type: "object",
      properties: {
        actionId: { type: "string", description: "形如 service.action 的动作 ID。" },
        input: { type: "object", description: "符合动作输入 schema 的 JSON 对象。", additionalProperties: true },
      },
      required: ["actionId"],
      additionalProperties: false,
    },
  },
];

export function openApiDocument(config) {
  const origin = config.publicOrigin;
  const bearer = { type: "http", scheme: "bearer" };
  const envelope = { type: "object", additionalProperties: true };
  return {
    openapi: "3.1.0",
    info: {
      title: "Any Connectors Agent API",
      version: config.version,
      description: "本地单用户连接器网关的 Agent 发现/执行接口。使用单一运行时 Token。",
    },
    servers: [{ url: origin }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: { bearerAuth: bearer },
      schemas: {
        Envelope: envelope,
        ConnectorSummary: {
          type: "object",
          properties: {
            id: { type: "string" }, name: { type: "string" }, status: { type: "string", enum: ["connected", "not_configured", "disabled"] },
            authTypes: { type: "array", items: { type: "string" } }, actionCount: { type: "integer" }, available: { type: "boolean" },
          },
          required: ["id", "name", "status", "authTypes", "actionCount", "available"],
        },
        ActionSummary: {
          type: "object",
          properties: {
            id: { type: "string" }, service: { type: "string" }, name: { type: "string" }, description: { type: "string" },
            operationType: { type: "string" }, available: { type: "boolean" },
          },
          required: ["id", "service", "name", "description", "operationType", "available"],
        },
      },
    },
    paths: {
      "/v1/health": {
        get: {
          summary: "本地健康检查（无需认证）",
          security: [],
          responses: { 200: { description: "OK" } },
        },
      },
      "/v1/connectors": {
        get: {
          summary: "列出已安装并启用的连接器",
          parameters: [{ name: "query", in: "query", schema: { type: "string" } }, { name: "limit", in: "query", schema: { type: "integer" } }],
          responses: { 200: { description: "连接器摘要", content: { "application/json": { schema: { allOf: [envelope, { properties: { data: { type: "array", items: { $ref: "#/components/schemas/ConnectorSummary" } } } }] } } } } },
        },
      },
      "/v1/actions/search": {
        get: {
          summary: "搜索动作摘要",
          parameters: [
            { name: "query", in: "query", required: true, schema: { type: "string" } },
            { name: "service", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { 200: { description: "动作摘要", content: { "application/json": { schema: { allOf: [envelope, { properties: { data: { type: "array", items: { $ref: "#/components/schemas/ActionSummary" } } } }] } } } } },
        },
      },
      "/v1/actions/{actionId}/guide": {
        get: {
          summary: "获取动作指南和 schema",
          parameters: [{ name: "actionId", in: "path", required: true, schema: { type: "string" } }],
          responses: { 200: { description: "动作指南" } },
        },
      },
      "/v1/actions/{actionId}": {
        post: {
          summary: "执行动作",
          parameters: [{ name: "actionId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { input: { type: "object", additionalProperties: true } }, additionalProperties: false } } } },
          responses: { 200: { description: "执行结果", content: { "application/json": { schema: envelope } } } },
        },
      },
      "/mcp": {
        post: {
          summary: "本地 MCP 端点（4 个元工具）",
          description: "无状态 JSON-RPC MCP endpoint；仅暴露 list_connectors、search_actions、get_action_guide、execute_action。",
          responses: { 200: { description: "JSON-RPC response" } },
        },
      },
    },
    "x-agent-tools": AGENT_TOOLS.map((tool) => tool.name),
  };
}
